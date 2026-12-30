import { afterEach, expect, test } from 'bun:test';
import * as P from '../js/planner.js';
import { nextReview, parsePlan, formatPlan } from '../js/logic.js';
import { poseFor } from '../js/figure.js';

const ex = (name, sets = 3, min = 8, max = 12, extra = {}) => ({ name, note: '', sets, reps_min: min, reps_max: max, seconds: false, ...extra });
const good = () => ({
  summary: 's', changes: ['c'],
  days: [
    { name: 'Push', focus: 'Brust', exercises: [ex('Bankdrücken', 4, 6, 10), ex('Schulterdrücken'), ex('Beinpresse'), ex('Butterfly'), ex('Seitheben', 4), ex('Trizepsdrücken'), ex('Plank', 3, 30, 60, { seconds: true })] },
    { name: 'Pull', focus: 'Rücken', exercises: [ex('Klimmzüge', 4, null, null), ex('Kabelrudern'), ex('Rudern Maschine', 3, 8, 12, { note: '(eng)' }), ex('Beinbeuger'), ex('SZ-Curls'), ex('Hammercurls'), ex('Sit-ups', 4, 25, 30)] },
  ],
});
const facts = { profile: { alter: 30, cm: 181 }, plan: parsePlan('Push:\nBankdrücken 4x6-10'), stats: { visits: 30, boxing: 10, pauses: 2, startKg: 74, days: 120 }, survey: { kg: 76, feel: 'Passt', time: '50 bis 60 Minuten', focus: ['Brust'], pain: '', wish: '', pullups: 8, situps: 110, swap: ['Crunches'] } };

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const reply = (...bodies) => {
  const calls = [];
  globalThis.fetch = async (_, init) => {
    calls.push(JSON.parse(init.body));
    const b = bodies[Math.min(calls.length, bodies.length) - 1];
    return b.status ? Response.json(b.json, { status: b.status }) : Response.json({ stop_reason: b.stop ?? 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(b) }] });
  };
  return calls;
};

test('Jede Übung im Katalog hat ihre eigene Figur', () => {
  const poses = P.CATALOG.map(poseFor);
  expect(poses).not.toContain('pose');
  expect(P.CATALOG.filter((n, i) => poses.indexOf(poses[i]) !== i)).toEqual([]);
});

test('Der aktuelle Push/Pull-Plan passt in 50 bis 60 Minuten', async () => {
  const src = await Bun.file(new URL('../js/app.js', import.meta.url)).text();
  const plan = parsePlan(/const PLAN = `([^`]+)`/.exec(src)[1]);
  expect(plan).toHaveLength(2);
  expect(P.problems(plan)).toEqual([]);
});

test('Antwort wird zum Plan, der den Texteditor unverändert übersteht', () => {
  const days = P.toDays(good());
  expect(days[0].exercises[0]).toEqual({ name: 'Bankdrücken', sets: 4, repsMin: 6, reps: 10, unit: '', kg: null });
  expect(days[1].exercises[0]).toMatchObject({ name: 'Klimmzüge', reps: null });
  expect(days[1].exercises[2].note).toBe('eng');
  expect(parsePlan(formatPlan(days))).toEqual(days);
});

test('Zu lange Tage werden auf 60 Minuten gekürzt, Isolation vor Grundübungen', () => {
  const long = P.toDays({ days: [{ name: 'A', focus: '', exercises: [ex('Bankdrücken', 5), ex('Latzug', 5), ex('Beinpresse', 5), ex('Seitheben', 5), ex('Hammercurls', 5), ex('Trizepsdrücken', 5), ex('Butterfly', 5)] }] })[0];
  expect(P.duration(long)).toBeGreaterThan(60);
  const cut = P.trim(long);
  expect(P.duration(cut)).toBeLessThanOrEqual(60);
  expect(cut.exercises[0].sets).toBe(5);
  expect(cut.exercises.at(-1).sets).toBeLessThan(5);
});

test('Guter Vorschlag braucht einen Aufruf und enthält den Schlüssel nicht im Text', async () => {
  const calls = reply(good());
  const p = await P.createPlan('sk-geheim', facts, { preferred: ['Latzug'] });
  expect(calls).toHaveLength(1);
  expect(JSON.stringify(calls[0])).not.toContain('sk-geheim');
  expect(calls[0].messages[0].content).toContain('Austauschen: Crunches.');
  expect(p.days.map(P.duration).every((m) => m >= 50 && m <= 60)).toBe(true);
});

test('Ohne drei Monate Daten gilt die fehlende Historie nicht als Trainingspause', () => {
  expect(P.briefing(facts)).toContain('Letzte drei Monate: 30 Besuche');
  const fresh = P.briefing({ ...facts, stats: { ...facts.stats, visits: 0, days: 1 } });
  expect(fresh).toContain('frühere Trainings sind nicht erfasst');
  expect(fresh).not.toContain('Letzte drei Monate');
});

test('Verstoß gegen die Vorgaben geht mit Begründung zurück an das Modell', async () => {
  const bad = good();
  bad.days.push({ name: 'Dritter', focus: '', exercises: [ex('Kniebeugen')] });
  const calls = reply(bad, good());
  const p = await P.createPlan('k', facts);
  expect(calls).toHaveLength(2);
  expect(calls[1].messages.at(-1).content).toContain('genau 2');
  expect(p.days).toHaveLength(2);
  reply(bad, bad);
  await expect(P.createPlan('k', facts)).rejects.toThrow('passt nicht zu deinen Vorgaben');
});

test('Fehler von Claude kommen verständlich an', async () => {
  const fails = async (body, text) => {
    reply(body);
    await expect(P.createPlan('k', facts)).rejects.toThrow(text);
  };
  await fails({ status: 401, json: { error: { type: 'authentication_error', message: 'invalid x-api-key' } } }, 'akzeptiert den Schlüssel nicht');
  await fails({ status: 401, json: { error: { type: 'authentication_error', message: 'CORS requests are not allowed for this Organization because of its settings' } } }, 'keine Anfragen direkt aus Apps');
  await fails({ status: 400, json: { error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } } }, 'Guthaben ist leer');
  await fails({ status: 402, json: { error: { type: 'billing_error', message: 'x' } } }, 'Guthaben ist leer');
  await fails({ status: 529, json: { error: { type: 'overloaded_error', message: 'Overloaded' } } }, 'ausgelastet');
  await fails({ ...good(), stop: 'max_tokens' }, 'keine vollständige Antwort');
  globalThis.fetch = async () => { throw new TypeError('Load failed'); };
  await expect(P.createPlan('k', facts)).rejects.toThrow('nicht erreichbar');
});

test('Nächste Anpassung nach drei Monaten, auch am Monatsende', () => {
  expect(nextReview('2026-12-30')).toBe('2027-03-30');
  expect(nextReview('2026-11-30')).toBe('2027-02-28');
  expect(nextReview('2027-10-31')).toBe('2028-01-31');
});
