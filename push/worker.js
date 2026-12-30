// Verschickt die Erinnerungen. Speichert je Gerät nur Push-Adresse, Trainings- und Ausfalltage, nächstes Training und Termine.
// Einrichten: siehe wrangler.toml.
import { REMIND } from '../js/logic.js';
import { message } from './message.js';
import { send } from './webpush.js';

const SITE = 'https://emailhpm.github.io';
const APP = `${SITE}/level-app/`;
/** Nur echte Push-Dienste, sonst ließe sich der Dienst als Absender für beliebige Adressen missbrauchen. */
const HOSTS = /^https:\/\/([\w-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com)\//;
const TEST = { title: 'Mitteilungen sind an', body: `Ab jetzt meldet sich Level um ${REMIND.hour} Uhr, wenn etwas ansteht.` };

const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
/** Vergleicht Prüfsummen vollständig, damit die Antwortzeit nichts über den Code verrät. */
async function same(a, b) {
  const [x, y] = await Promise.all([sha(a), sha(b)]);
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}
const options = (env) => ({ jwk: JSON.parse(env.VAPID), app: APP });
const gone = (res) => res.status === 404 || res.status === 410;

async function handle(req, env) {
  if (req.method === 'OPTIONS') return reply({});
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  const text = await req.text();
  if (text.length > 20000) return reply({ error: 'size' }, 413);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply({ error: 'json' }, 400);
  }
  if (!(await same(String(body.code), env.CODE))) return reply({ error: 'code' }, 401);
  const { sub, state } = body;
  if (!HOSTS.test(sub?.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return reply({ error: 'sub' }, 400);
  const key = `d:${hex(await sha(sub.endpoint))}`;
  if (body.do === 'off') {
    await env.DEVICES.delete(key);
    return reply({ ok: true });
  }
  if (!Array.isArray(state?.sessions)) return reply({ error: 'state' }, 400);
  if (body.do === 'test') {
    const res = await send(sub, TEST, options(env));
    if (!res.ok) {
      const detail = `${res.status} ${(await res.text()).slice(0, 200)}`;
      console.error('Test fehlgeschlagen', detail);
      return reply({ error: 'push', detail }, 502);
    }
  }
  const old = await env.DEVICES.get(key, 'json');
  await env.DEVICES.put(key, JSON.stringify({ sub, state, sent: old?.sent ?? {} }));
  return reply({ ok: true });
}

/** Läuft mehrmals rund um die Uhrzeit, damit Sommerzeit und ein ausgefallener Versuch abgedeckt sind. */
export async function remind(env, now) {
  const [today, hour] = new Date(now).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).split(/[ :]/);
  if (+hour !== REMIND.hour) return;
  const { keys } = await env.DEVICES.list({ prefix: 'd:' });
  for (const { name } of keys) {
    const device = await env.DEVICES.get(name, 'json');
    const msg = device && message(device.state, today, device.sent);
    if (!msg) continue;
    const res = await send(device.sub, msg, options(env));
    if (gone(res)) await env.DEVICES.delete(name);
    else if (res.ok) await env.DEVICES.put(name, JSON.stringify({ ...device, sent: msg.sent }));
    else console.error('Push fehlgeschlagen', res.status, (await res.text()).slice(0, 200));
  }
}

export default {
  fetch: handle,
  scheduled: (event, env) => remind(env, event.scheduledTime),
};
