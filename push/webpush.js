// Web Push ohne Bibliothek: Verschlüsselung nach RFC 8291, Absendernachweis (VAPID) nach RFC 8292.

const bytes = (s) => new TextEncoder().encode(s);
const join = (...parts) => new Uint8Array(parts.flatMap((p) => [...p]));
export const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const EC = { name: 'ECDH', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', namedCurve: 'P-256' };

async function hkdf(salt, secret, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** `salt` und `own` sind nur für den Abgleich mit dem Beispiel aus dem RFC von außen setzbar. */
export async function encrypt(text, { p256dh, auth }, salt = crypto.getRandomValues(new Uint8Array(16)), own = null) {
  own ??= await crypto.subtle.generateKey(EC, true, ['deriveBits']);
  const theirs = unb64(p256dh);
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC, false, []) }, own.privateKey, 256);
  const secret = await hkdf(unb64(auth), shared, join(bytes('WebPush: info\0'), theirs, mine), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, bytes('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, secret, bytes('Content-Encoding: nonce\0'), 12);
  // Kopf: Salz, Blockgröße 4096, Schlüssellänge 65, eigener Schlüssel. Die 2 am Ende markiert den letzten Block.
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(bytes(text), [2])));
  return join(salt, [0, 0, 16, 0, 65], mine, body);
}

async function vapid(endpoint, jwk, contact) {
  const part = (o) => b64(bytes(JSON.stringify(o)));
  const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact })}`;
  const key = await crypto.subtle.importKey('jwk', jwk, SIGN, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(head));
  return `vapid t=${head}.${b64(sig)}, k=${b64(join([4], unb64(jwk.x), unb64(jwk.y)))}`;
}

/** Schickt eine deklarative Mitteilung. Safari zeigt sie ohne eigenen Code an, andere Browser über sw.js. */
export async function send(sub, { title, body }, { jwk, app }) {
  const text = JSON.stringify({ web_push: 8030, notification: { title, body, navigate: app, lang: 'de', tag: 'level' } });
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      authorization: await vapid(sub.endpoint, jwk, app),
      'content-type': 'application/notification+json',
      'content-encoding': 'aes128gcm',
      // Nach vier Stunden ist eine Erinnerung an heute nichts mehr wert.
      ttl: '14400',
      urgency: 'normal',
      // Apple liest das als Base64: Eine Länge, die durch 4 geteilt den Rest 1 lässt, lehnt es ab.
      topic: 'levelapp',
    },
    body: await encrypt(text, sub.keys),
  });
}
