import { expect, test } from 'bun:test';
import * as L from '../js/logic.js';

const lift = (date, kg = 60, reps = 8, name = 'A') => ({ id: date + name + kg, type: 'kraft', name, date, minutes: 60, exercises: [{ name: 'Bankdrücken', unit: '', sets: [{ kg, reps }] }] });
const boxing = (date) => ({ id: 'b' + date, type: 'boxen', name: 'Sandsack', date, rounds: 6, minutes: 18 });
const none = { sessions: [], weights: [], photos: [], goal: null };
const shot = (date, v) => ({ id: date, date, metrics: { v, schulter: 1, taille: 1 } });

test('Start ist Lappen, Grenzwerte schalten genau um', () => {
  expect(L.levelFor(L.score(none).total).name).toBe('Lappen');
  expect(L.levelFor(499).name).toBe('Lappen');
  expect(L.levelFor(500).name).toBe('Frischling');
  expect(L.levelFor(1e6)).toMatchObject({ name: 'Legende', next: null, progress: 1 });
});

test('Wochen laufen von Montag bis Sonntag, auch über Jahreswechsel und Zeitumstellung', () => {
  expect(L.weekOf('2026-12-29')).toBe('2026-12-28');
  expect(L.weekOf('2027-01-03')).toBe('2026-12-28');
  expect(L.weekOf('2027-01-04')).toBe('2027-01-04');
  expect(L.addDays('2027-03-27', 2)).toBe('2027-03-29');
  expect(L.daysBetween('2027-03-27', '2027-03-29')).toBe(2);
});

test('Zwei Trainings am selben Tag zählen einmal, Boxen extra', () => {
  const { parts } = L.score({ ...none, sessions: [lift('2027-01-04'), lift('2027-01-04', 60, 8, 'B'), boxing('2027-01-04')] });
  expect(parts).toMatchObject({ kraft: 100, boxen: 60, wochen: 0 });
});

test('Wochenbonus bei 3 und 4 Trainings, Boxen zählt nicht als Training', () => {
  const week = ['2027-01-04', '2027-01-05', '2027-01-07', '2027-01-09'].map((d) => lift(d));
  expect(L.score({ ...none, sessions: [...week.slice(0, 2), boxing('2027-01-06')] }).parts.wochen).toBe(0);
  expect(L.score({ ...none, sessions: week.slice(0, 3) }).parts.wochen).toBe(100);
  expect(L.score({ ...none, sessions: week }).parts.wochen).toBe(200);
});

test('Ein Jahr mit 3 Trainings pro Woche reicht bis Legende, mit 2 nicht', () => {
  const year = (perWeek) => {
    const sessions = [];
    const photos = [];
    const weights = [];
    for (let w = 0; w < 52; w++) {
      const mon = L.addDays('2027-01-04', w * 7);
      for (let i = 0; i < perWeek; i++) sessions.push(lift(L.addDays(mon, i * 2), 60 + w));
      sessions.push(boxing(L.addDays(mon, 6)));
      photos.push({ id: mon, date: mon });
      weights.push({ date: mon, kg: 80 });
    }
    return L.levelFor(L.score({ sessions, photos, weights, goal: { text: 'x' } }).total).name;
  };
  expect(year(3)).toBe('Legende');
  expect(year(2)).not.toBe('Legende');
});

test('Bestwert erst ab der zweiten Einheit und nur bei echter Steigerung, egal in welcher Reihenfolge eingetragen', () => {
  const r = L.records([lift('2027-01-08', 62.5), lift('2027-01-04', 60), lift('2027-01-06', 60)]);
  expect([...r.keys()]).toEqual(['2027-01-08A62.5']);
});

test('Form-Bonus erst, wenn zwei Fotos in Folge den Gewinn zeigen', () => {
  expect(L.formSteps([shot('1', 1.6)])).toBe(0);
  expect(L.formSteps([shot('1', 1.6), shot('2', 1.8)])).toBe(0);
  expect(L.formSteps([shot('1', 1.6), shot('2', 1.8), shot('3', 1.6)])).toBe(0);
  expect(L.formSteps([shot('1', 1.6), shot('2', 1.7), shot('3', 1.69)])).toBe(1);
  expect(L.formSteps([shot('1', 1.6), shot('2', 1.5), shot('3', 1.5)])).toBe(0);
});

test('Serie: laufende Woche bricht nicht, verpasste Woche schon', () => {
  const full = (mon) => [0, 2, 4].map((n) => lift(L.addDays(mon, n)));
  const s = [...full('2027-01-04'), ...full('2027-01-11')];
  expect(L.streak(s, '2027-01-19')).toBe(2);
  expect(L.streak(s, '2027-01-26')).toBe(0);
  expect(L.streak([...s, ...full('2027-01-18')], '2027-01-24')).toBe(3);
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

test('Mehr Gewicht erst, wenn alle geplanten Sätze oben im Bereich waren', () => {
  const e = { sets: 3, repsMin: 8, reps: 12 };
  const sets = (...r) => r.map((reps) => ({ kg: 40, reps }));
  expect(L.canAddWeight(e, sets(12, 12, 12))).toBe(true);
  expect(L.canAddWeight(e, sets(12, 12, 11))).toBe(false);
  expect(L.canAddWeight(e, sets(12, 12))).toBe(false);
  expect(L.canAddWeight(e, null)).toBe(false);
  expect(L.canAddWeight({ sets: 3, reps: null }, sets(30, 30, 30))).toBe(false);
  expect(L.canAddWeight(e, [{ kg: 0, reps: 12 }, { kg: 0, reps: 12 }, { kg: 0, reps: 12 }])).toBe(false);
});

test('Rotation: nach A kommt B, unbekannte Einheiten zählen nicht', () => {
  const days = [{ name: 'A' }, { name: 'B' }];
  expect(L.nextDay(days, [])).toBe(0);
  expect(L.nextDay(days, [lift('2027-01-04')])).toBe(1);
  expect(L.nextDay(days, [lift('2027-01-04'), lift('2027-01-05', 60, 8, 'Alt')])).toBe(1);
  expect(L.nextDay(days, [lift('2027-01-04'), lift('2027-01-06', 60, 8, 'B')])).toBe(0);
});

test('Bester Satz: schwerer geschätzter Maximalwert gewinnt, Schreibweise egal', () => {
  const s = [lift('2027-01-04', 60, 8), lift('2027-01-06', 70, 3), lift('2027-01-08', 62.5, 8)];
  expect(L.bestSet(s, 'bankdrücken ')).toEqual({ kg: 62.5, reps: 8 });
  expect(L.bestSet(s, 'Rudern')).toBeNull();
});

test('Rundenuhr: Vorlauf, Wechsel und keine Pause nach der letzten Runde', () => {
  const cfg = { rounds: 2, work: 180, rest: 60 };
  expect(L.boxPhase(cfg, -3)).toEqual({ phase: 'bereit', round: 1, left: 3 });
  expect(L.boxPhase(cfg, 0)).toEqual({ phase: 'runde', round: 1, left: 180 });
  expect(L.boxPhase(cfg, 180)).toEqual({ phase: 'pause', round: 1, left: 60 });
  expect(L.boxPhase(cfg, 240)).toEqual({ phase: 'runde', round: 2, left: 180 });
  expect(L.boxPhase(cfg, 420).phase).toBe('ende');
  expect([-1, 10, 200, 250, 420].map((t) => L.boxDone(L.boxPhase(cfg, t)))).toEqual([0, 0, 1, 1, 2]);
});
