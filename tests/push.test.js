import { afterEach, expect, test } from 'bun:test';
import { message } from '../push/message.js';
import { b64, encrypt, unb64 } from '../push/webpush.js';
import worker, { remind } from '../push/worker.js';

const kraft = (date) => ({ date, type: 'kraft' });
const box = (date, minutes = 30) => ({ date, type: 'boxen', minutes });
const pause = (date) => ({ date, type: 'pause' });
const state = (...sessions) => ({ next: 'Pull', photo: '2027-12-01', plan: '2027-12-01', last: sessions.findLast((s) => s.type !== 'pause')?.date ?? null, sessions });
// Woche: Mo 4. bis So 10. Januar 2027
const [MO, DI, MI, DO, FR, SA, SO] = [4, 5, 6, 7, 8, 9, 10].map((d) => `2027-01-${String(d).padStart(2, '0')}`);
const before = [kraft('2026-12-31'), box('2027-01-02')];

test('Dienstag und Donnerstag Kraft, Samstag Boxen, sonst Ruhe', () => {
  expect(message(state(...before), DI).title).toContain('Pull');
  expect(message(state(...before, kraft(DI)), DO).title).toContain('Pull');
  expect(message(state(...before, kraft(DI), kraft(DO)), SA).body).toMatch(/30 Minuten/);
  for (const day of [MO, MI, SO]) expect(message(state(...before, kraft(MO)), day)).toBeNull();
});

test('Keine Trainingserinnerung nach dem Abhaken, bei geschafftem Wochenziel und an Ausfalltagen', () => {
  expect(message(state(...before, kraft(DI)), DI)).toBeNull();
  expect(message(state(...before, kraft(MO), kraft(MI), box(DI)), DO)).toBeNull();
  expect(message({ ...state(...before, pause(DI)), plan: DI }, DI)).toBeNull();
  expect(message({ ...state(...before, pause(DI)), plan: DI }, MI).title).toBe('Zeit für einen neuen Plan');
});

test('Fehlt nur noch Boxen, geht es auch donnerstags ums Boxen, und samstags um Kraft, wenn schon geboxt wurde', () => {
  expect(message(state(...before, kraft(MO), kraft(DI)), DO).body).toMatch(/30 Minuten/);
  expect(message(state(...before, box(MO), kraft(DI)), SA).title).toContain('Pull');
  // 10 Minuten am Sandsack erfüllen das Boxziel nicht.
  expect(message(state(...before, kraft(MO), kraft(DI), box(DO, 10)), SA).body).toMatch(/30 Minuten/);
});

test('Freitag warnt erst ab zwei fehlenden Einheiten', () => {
  expect(message(state(...before, kraft(DI)), FR)).toMatchObject({ title: 'Noch 2 Mal bis Sonntag', body: 'Boxen fehlt auch. Die Woche ist noch zu retten.' });
  expect(message(state(...before, kraft(DI), kraft(DO)), FR)).toBeNull();
  expect(message(state(...before, kraft(DI), pause(MI)), FR)).toBeNull();
});

test('Nach sieben Tagen kommt genau ein Weckruf, bei Krankheit keiner', () => {
  const s = state(kraft('2026-12-31'));
  const first = message(s, DO);
  expect(first.title).toBe('7 Tage Pause');
  expect(message(s, FR, first.sent).title).toBe('Noch 3 Mal bis Sonntag');
  expect(message(s, '2027-01-11', first.sent)).toBeNull();
  expect(message(state(kraft('2026-12-30'), pause(MO), pause(DI)), MI)).toBeNull();
});

test('Nach dem Training erinnert Level ans Foto, wenn es fehlt, sonst nicht', () => {
  expect(message({ ...state(...before, kraft(MO)), photo: '2027-01-02' }, MO).title).toBe('Dein Foto fehlt noch');
  expect(message({ ...state(...before, box(MO)), photo: '' }, MO).title).toBe('Dein Foto fehlt noch');
  expect(message({ ...state(...before, kraft(MO)), photo: MO }, MO)).toBeNull();
  expect(message({ ...state(...before, kraft(MO)), photo: '2027-01-02' }, MI)).toBeNull();
});

test('Höchstens eine Mitteilung am Tag: Plan und Foto hängen sich an, der Plan ruht danach eine Woche', () => {
  const s = { ...state(kraft(DO), box(SA)), plan: '2027-01-12' };
  const m = message(s, '2027-01-12');
  expect(m.title).toContain('Pull');
  expect(m.body).toEndWith('Und dein neuer Trainingsplan ist fällig.');
  expect(message({ ...s, ...state(kraft('2027-01-12')), plan: '2027-01-12', photo: '' }, '2027-01-12').body).toEndWith('Und dein Foto von heute fehlt noch.');
  expect(message(s, '2027-01-12', m.sent)).toBeNull();
  expect(message(s, '2027-01-13', m.sent)).toBeNull();
  expect(message({ ...state(kraft('2027-01-18')), plan: '2027-01-12' }, '2027-01-20', m.sent).title).toBe('Zeit für einen neuen Plan');
});

test('Verschlüsselung entspricht dem Beispiel aus RFC 8291', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const raw = unb64(pub);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)) };
  const alg = { name: 'ECDH', namedCurve: 'P-256' };
  const own = {
    publicKey: await crypto.subtle.importKey('jwk', jwk, alg, true, []),
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, alg, false, ['deriveBits']),
  };
  const keys = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  const out = await encrypt('When I grow up, I want to be a watermelon', keys, unb64('DGv6ra1nlYgDCS1FRnbzlw'), own);
  expect(b64(out)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

/* Dienst mit nachgebautem Speicher und Push-Dienst */
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const sub = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } };
async function setup(status = 201) {
  const store = new Map();
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const env = {
    CODE: 'geheim',
    VAPID: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)),
    DEVICES: { get: async (k) => JSON.parse(store.get(k) ?? 'null'), put: async (k, v) => void store.set(k, v), delete: async (k) => void store.delete(k), list: async () => ({ keys: [...store.keys()].map((name) => ({ name })) }) },
  };
  const pushes = [];
  const set = { status };
  globalThis.fetch = async (url, init) => { pushes.push({ url, ...init }); return new Response('', { status: set.status }); };
  const post = async (body) => (await worker.fetch(new Request('https://x/', { method: 'POST', body: JSON.stringify(body) }), env)).status;
  return { store, env, pushes, post, set };
}

test('Dienst nimmt nur Geräte mit Code und echter Push-Adresse an', async () => {
  const { store, post, pushes } = await setup();
  const s = state(...before);
  expect(await post({ do: 'sync', code: 'falsch', sub, state: s })).toBe(401);
  expect(await post({ do: 'sync', sub, state: s })).toBe(401);
  for (const endpoint of ['https://evil.example/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com.evil.example/x']) expect(await post({ do: 'test', code: 'geheim', sub: { ...sub, endpoint }, state: s })).toBe(400);
  expect([store.size, pushes.length]).toEqual([0, 0]);
  expect(await post({ do: 'test', code: 'geheim', sub, state: s })).toBe(200);
  expect([store.size, pushes.length]).toEqual([1, 1]);
  // Apple verlangt gültiges Base64 ohne Füllzeichen, sonst kommt BadWebPushTopic.
  const { topic } = pushes[0].headers;
  expect(topic).toMatch(/^[\w-]{1,32}$/);
  expect(topic.length % 4).not.toBe(1);
  expect(await post({ do: 'off', code: 'geheim', sub })).toBe(200);
  expect(store.size).toBe(0);
});

test('Erinnert um 17 Uhr in Berlin, im Winter wie im Sommer, und nur einmal', async () => {
  const { env, pushes, post } = await setup();
  await post({ do: 'sync', code: 'geheim', sub, state: state(...before) });
  await remind(env, Date.parse(`${DI}T15:00Z`));
  expect(pushes).toHaveLength(0);
  await remind(env, Date.parse(`${DI}T16:00Z`));
  await remind(env, Date.parse(`${DI}T16:10Z`));
  expect(pushes).toHaveLength(1);
  // Neuer Stand aus der App darf die Merkliste nicht löschen.
  await post({ do: 'sync', code: 'geheim', sub, state: state(...before) });
  await remind(env, Date.parse(`${DI}T16:20Z`));
  expect(pushes).toHaveLength(1);
  await post({ do: 'sync', code: 'geheim', sub, state: state(kraft('2027-07-04')) });
  await remind(env, Date.parse('2027-07-06T16:00Z'));
  expect(pushes).toHaveLength(1);
  await remind(env, Date.parse('2027-07-06T15:00Z'));
  expect(pushes).toHaveLength(2);
});

test('Fehlversuch wird nachgeholt, abgemeldete Geräte fliegen raus', async () => {
  const { env, pushes, post, set, store } = await setup();
  await post({ do: 'sync', code: 'geheim', sub, state: state(...before) });
  set.status = 503;
  await remind(env, Date.parse(`${DI}T16:00Z`));
  set.status = 201;
  await remind(env, Date.parse(`${DI}T16:10Z`));
  await remind(env, Date.parse(`${DI}T16:20Z`));
  expect(pushes).toHaveLength(2);
  set.status = 410;
  await remind(env, Date.parse(`${DO}T16:00Z`));
  expect(store.size).toBe(0);
});
