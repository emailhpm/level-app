import { expect, test } from 'bun:test';
import * as L from '../js/logic.js';

const gym = (date, name = 'Push') => ({ id: date + name, type: 'kraft', name, date });
const boxing = (date, minutes = 30) => ({ id: 'b' + date, type: 'boxen', name: 'Boxen', date, minutes });
const off = (date) => ({ id: 'p' + date, type: 'pause', name: 'Ausfall', date });
const pull = (date, ...sets) => ({ id: 'k' + date, type: 'klimmzug', name: 'Klimmzüge', date, sets });

test('Besuche: ein Tag zählt einmal, Klimmzug-Versuche und Tage nach dem Zieldatum nicht', () => {
  expect(L.visits([])).toBe(0);
  expect(L.visits([gym('2027-01-04'), boxing('2027-01-04'), gym('2027-01-05'), pull('2027-01-06', 5, 5, 5)])).toBe(2);
  expect(L.visits([gym('2027-12-31'), gym('2028-01-01')])).toBe(1);
});

test('Level schalten genau am Schwellenwert um, der Gipfel liegt bei 3 pro Woche minus 20 Ausfälle', () => {
  expect(L.GOAL.visits).toBe(136);
  expect(L.levelFor(0)).toMatchObject({ index: 0, name: 'Lappen', missing: 3 });
  expect(L.levelFor(2).name).toBe('Lappen');
  expect(L.levelFor(3).name).toBe('Frischling');
  expect(L.levelFor(100).name).toBe('Champion');
  expect(L.levelFor(135).name).toBe('Champion');
  expect(L.levelFor(136)).toMatchObject({ name: 'Legende', next: null, missing: 0 });
});

test('Vorsprung: vor 2027 zählt jeder Besuch als Plus, danach läuft der Plan mit', () => {
  const two = [gym('2026-12-29'), gym('2026-12-30')];
  expect(L.lead(two, '2026-12-30')).toBe(2);
  expect(L.lead(two, '2027-01-01')).toBe(2);
  expect(L.lead([], '2027-07-02')).toBe(-68);
  expect(L.lead([], '2028-02-01')).toBe(-136);
});

test('Ein Jahr mit 3 pro Woche und 20 Ausfällen erreicht genau den Gipfel', () => {
  const all = Array.from({ length: 52 }, (_, w) => [0, 2, 4].map((d) => L.addDays('2027-01-04', w * 7 + d))).flat();
  const year = all.map((d, i) => (i < 20 ? off(d) : gym(d))).filter((s) => s.date <= '2027-12-31');
  expect(L.visits(year)).toBe(136);
  expect(L.pauses(year)).toHaveLength(20);
});

test('Wochen laufen von Montag bis Sonntag, auch über Jahreswechsel und Zeitumstellung', () => {
  expect(L.weekOf('2026-12-29')).toBe('2026-12-28');
  expect(L.weekOf('2027-01-03')).toBe('2026-12-28');
  expect(L.weekOf('2027-01-04')).toBe('2027-01-04');
  expect(L.addDays('2027-03-27', 2)).toBe('2027-03-29');
  expect(L.daysBetween('2027-03-27', '2027-03-29')).toBe(2);
});

test('Wochenziel braucht 3 Besuche und 30 Minuten Boxen', () => {
  const done = (...s) => L.weekStats(s, '2027-01-07').done;
  expect(done(gym('2027-01-04'), gym('2027-01-05'), gym('2027-01-06'))).toBe(false);
  expect(done(gym('2027-01-04'), boxing('2027-01-06'))).toBe(false);
  expect(done(gym('2027-01-04'), gym('2027-01-05'), boxing('2027-01-06', 29))).toBe(false);
  expect(done(gym('2027-01-04'), gym('2027-01-05'), boxing('2027-01-10'))).toBe(true);
  expect(done(gym('2027-01-04'), gym('2027-01-05'), boxing('2027-01-11'))).toBe(false);
});

test('Ausfalltage senken das Wochenziel, zählen aber nicht, wenn doch trainiert wurde', () => {
  const w = (...s) => L.weekStats(s, '2027-01-07');
  expect(w(off('2027-01-04'), gym('2027-01-06'))).toMatchObject({ target: 2, visits: 1, done: false });
  expect(w(off('2027-01-04'), gym('2027-01-06'), gym('2027-01-07'))).toMatchObject({ target: 2, done: true });
  expect(w(off('2027-01-04'), off('2027-01-05'), off('2027-01-06'), off('2027-01-07'))).toMatchObject({ target: 0, done: true });
  expect(w(off('2027-01-04'), gym('2027-01-04'))).toMatchObject({ target: 3, off: 0 });
});

test('Serie: laufende Woche bricht nicht, verpasste Woche schon', () => {
  const full = (mon) => [gym(mon), gym(L.addDays(mon, 1)), boxing(L.addDays(mon, 2))];
  const s = [...full('2027-01-04'), ...full('2027-01-11')];
  expect(L.streak(s, '2027-01-19')).toBe(2);
  expect(L.streak(s, '2027-01-26')).toBe(0);
  expect(L.streak([...s, ...full('2027-01-18')], '2027-01-24')).toBe(3);
  const ill = [0, 1, 2].map((n) => off(L.addDays('2027-01-18', n)));
  expect(L.streak([...s, ...ill], '2027-01-26')).toBe(3);
});

test('Boxstatistik summiert Minuten je Woche und zählt kurze Einheiten nicht als Serie', () => {
  const b = L.boxStats([boxing('2027-01-05'), boxing('2027-01-12', 12), boxing('2027-01-14', 10), gym('2027-01-13')], '2027-01-15');
  expect(b).toMatchObject({ count: 3, minutes: 52, streak: 1 });
  expect(b.weeks.at(-1)).toEqual({ week: '2027-01-11', minutes: 22 });
  expect(b.weeks.at(-2)).toEqual({ week: '2027-01-04', minutes: 30 });
});

test('Sit-ups zählen in Summe, die Verteilung auf die Sätze ist egal', () => {
  const sit = (date, ...sets) => ({ id: date, type: 'situp', date, sets });
  const [a, b] = L.attempts([sit('2027-02-01', 60, 50, 40, 30, 20), sit('2027-01-01', 20, 20, 20, 20, 20), pull('2027-01-02', 9, 9, 9)], 'situp');
  expect(a).toMatchObject({ total: 100, done: false });
  expect(a.share).toBeCloseTo(1 / 2);
  expect(b).toMatchObject({ total: 200, done: true });
});

test('Klimmzüge: erst vier Sätze mit je 15 sind geschafft', () => {
  const [a, b, c, d] = L.attempts([pull('2027-03-01', 15, 15, 15, 15), pull('2027-01-01', 8, 6, 4, 3), pull('2027-02-01', 30, 15, 15, 0), pull('2027-02-02', 15, 15, 15)], 'klimmzug');
  expect(a.share).toBeCloseTo(0.35);
  expect([a, b, c, d].map((x) => x.done)).toEqual([false, false, false, true]);
  expect(b.share).toBeCloseTo(3 / 4);
});

test('Monatsraster beginnt montags und kennt Schaltjahre', () => {
  const jan = L.monthGrid('2027-01');
  expect(jan.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
  expect(jan.at(-1)).toBe('2027-01-31');
  expect(L.monthGrid('2027-02')[0]).toBe('2027-02-01');
  expect(L.monthGrid('2028-02').at(-1)).toBe('2028-02-29');
  expect(L.monthGrid('2027-03').filter(Boolean)).toHaveLength(31);
  expect([L.addMonths('2027-01', -1), L.addMonths('2027-12', 1)]).toEqual(['2026-12', '2028-01']);
});

test('Planimport versteht übliche Schreibweisen', () => {
  const plan = L.parsePlan('Push:\n- Bankdrücken 3x8-10 @ 62,5 kg\n• Schulterdrücken: 4 Sätze à 12\nDips\n\nTag 2\nKniebeugen 5 × 5 100kg\nPlank 3x45s\nCurls 21er 3x7');
  expect(plan).toEqual([
    { name: 'Push', exercises: [{ name: 'Bankdrücken', sets: 3, repsMin: 8, reps: 10, unit: '', kg: 62.5 }, { name: 'Schulterdrücken', sets: 4, reps: 12, unit: '', kg: null }, { name: 'Dips', sets: 3, reps: 10, unit: '', kg: null }] },
    { name: 'Tag 2', exercises: [{ name: 'Kniebeugen', sets: 5, reps: 5, unit: '', kg: 100 }, { name: 'Plank', sets: 3, reps: 45, unit: 's', kg: null }, { name: 'Curls 21er', sets: 3, reps: 7, unit: '', kg: null }] },
  ]);
  expect(L.parsePlan(L.formatPlan(plan))).toEqual(plan);
  expect(L.parsePlan('  \n')).toEqual([]);
});

test('Bereiche, Maximum, Zusätze und Aufwärmen aus einem kopierten Plan', () => {
  const plan = L.parsePlan('Warm-up: 5 Minuten Joggen\n## PUSH – Brust\n- Bankdrücken (Maschine oder LH): 4×6–10\n- Liegestütze: 3×max\n- Plank: 2–3×30–60 Sek\n## PULL\n- Beinbeuger (sitzend oder liegend): 3×10–12');
  expect(plan).toEqual([
    { name: 'PUSH – Brust', warmup: '5 Minuten Joggen', exercises: [{ name: 'Bankdrücken', note: 'Maschine oder LH', sets: 4, repsMin: 6, reps: 10, unit: '', kg: null }, { name: 'Liegestütze', sets: 3, reps: null, unit: '', kg: null }, { name: 'Plank', setsMin: 2, sets: 3, repsMin: 30, reps: 60, unit: 's', kg: null }] },
    { name: 'PULL', warmup: '5 Minuten Joggen', exercises: [{ name: 'Beinbeuger', note: 'sitzend oder liegend', sets: 3, repsMin: 10, reps: 12, unit: '', kg: null }] },
  ]);
  expect(L.parsePlan(L.formatPlan(plan))).toEqual(plan);
});

test('Rotation: nach Push kommt Pull, unbekannte Einheiten und Boxen zählen nicht', () => {
  const days = [{ name: 'Push' }, { name: 'Pull' }];
  expect(L.nextDay(days, [])).toBe(0);
  expect(L.nextDay(days, [gym('2027-01-04'), boxing('2027-01-05')])).toBe(1);
  expect(L.nextDay(days, [gym('2027-01-04'), gym('2027-01-05', 'Alt')])).toBe(1);
  expect(L.nextDay(days, [gym('2027-01-04'), gym('2027-01-06', 'Pull')])).toBe(0);
});
