// Trainingsplan mit Claude anpassen.
import { claude } from './ai.js';
import { poseFor, isCompound } from './figure.js';
import { CHALLENGES, GOAL, formatPlan } from './logic.js';

/** Trainingszeit in Minuten samt Aufwärmen, [ab, höchstens]. */
export const TIME = [50, 60];
/** Pausen in Sekunden, [ab, bis]. */
const REST = { compound: [75, 90], isolation: [45, 60] };
const WARMUP = '5 Minuten joggen, dann mobilisieren';

/** Alles, was die KI vorschlagen darf. Zu jedem Namen gibt es eine Figur. */
export const CATALOG = [
  'Bankdrücken', 'Schrägbankdrücken', 'Liegestütze', 'Dips', 'Butterfly',
  'Schulterdrücken', 'Seitheben', 'Frontheben', 'Reverse Flys', 'Face Pulls', 'Shrugs',
  'Latzug', 'Klimmzüge', 'Rudern Maschine', 'Kabelrudern', 'Langhantelrudern', 'Rückenstrecker',
  'Kurzhantelcurls', 'SZ-Curls', 'Hammercurls', 'Trizepsdrücken', 'Trizepsdrücken über Kopf',
  'Kniebeugen', 'Beinpresse', 'Beinstrecker', 'Beinbeuger', 'Ausfallschritte', 'Hip Thrust', 'Rumänisches Kreuzheben', 'Kreuzheben', 'Wadenheben', 'Abduktoren',
  'Sit-ups', 'Kabel-Crunches', 'Beinheben', 'Plank',
];

/** Name samt Zusatz: „Rudern (Maschine)“ sieht anders aus als „Rudern“. */
export const fullName = (e) => (e.note ? `${e.name} ${e.note}` : e.name);
export const restFor = (e) => REST[isCompound(poseFor(fullName(e))) ? 'compound' : 'isolation'];

/** Geschätzte Dauer in Minuten: Aufwärmen, Sätze mit 4 Sekunden je Wiederholung, Pausen und 45 Sekunden Wechsel je Übung. */
export function duration(day) {
  let sec = 300;
  for (const e of day.exercises) {
    const mid = e.reps ? ((e.repsMin ?? e.reps) + e.reps) / 2 : 0;
    const work = !e.reps ? 45 : e.unit ? mid : mid * 4;
    const [from, to] = restFor(e);
    sec += e.sets * (work + (from + to) / 2) + 45;
  }
  return Math.round(sec / 60);
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'changes', 'days'],
  properties: {
    summary: { type: 'string', description: 'Zwei Sätze per Du: worauf der neue Plan zielt.' },
    changes: { type: 'array', items: { type: 'string' }, description: 'Drei bis fünf kurze Gründe für die wichtigsten Änderungen.' },
    days: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'focus', 'exercises'],
        properties: {
          name: { type: 'string', description: 'Kurzer Name mit höchstens 12 Zeichen, zum Beispiel Push.' },
          focus: { type: 'string', description: 'Trainierte Bereiche, mit Komma getrennt.' },
          exercises: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'note', 'sets', 'reps_min', 'reps_max', 'seconds'],
              properties: {
                name: { type: 'string', enum: CATALOG },
                note: { type: 'string', description: 'Gerät oder Ausführung in ein bis drei Wörtern, sonst leer.' },
                sets: { type: 'integer' },
                reps_min: { type: ['integer', 'null'], description: 'Untere Grenze. null, wenn bis zum Maximum trainiert wird.' },
                reps_max: { type: ['integer', 'null'], description: 'Obere Grenze. null, wenn bis zum Maximum trainiert wird.' },
                seconds: { type: 'boolean', description: 'true, wenn Sekunden statt Wiederholungen gemeint sind.' },
              },
            },
          },
        },
      },
    },
  },
};

const RULES = `Du bist ein erfahrener Krafttrainer und passt alle drei Monate den Plan eines Freizeitsportlers an. Er trainiert in einem McFit-Studio.

Feste Vorgaben, die immer gelten:
- Genau 3 Einheiten pro Woche. Eine davon ist ${GOAL.boxMinutes} Minuten Boxen am Sandsack und steht nicht im Plan. Du planst deshalb genau 2 Krafttage, die sich abwechseln.
- Jeder Krafttag dauert ${TIME[0]} bis ${TIME[1]} Minuten, samt 5 Minuten Aufwärmen. Mehr Zeit hat er nicht. Rechne je Satz mit 4 Sekunden pro Wiederholung, dazu 80 Sekunden Pause bei Grundübungen und 50 Sekunden bei Isolationsübungen, und 45 Sekunden Wechsel je Übung. Damit passen pro Tag 7 oder 8 Übungen mit zusammen 21 bis 24 Sätzen, nie mehr als 24. Zähl die Sätze am Ende nach.
- Nur Übungen aus der vorgegebenen Liste, keine doppelt am selben Tag.

So planst du:
- Geh von seinen Antworten aus. Was er austauschen will, fliegt raus. Tausche insgesamt etwa ein Drittel der Übungen für neue Reize.
- Grundübungen zuerst, Isolation danach, Bauch am Schluss.
- Leg den Schwerpunkt auf seine Fokusbereiche, aber lass keine große Muskelgruppe ganz weg, auch die Beine nicht: über beide Tage mindestens eine Übung für die Oberschenkel-Vorderseite und eine für die Rückseite.
- Plane Übungen ein, die ihn seinen Kraftzielen näherbringen.
- Gewichte nennst du nirgends, die wählt er selbst. War der Plan zu leicht, nimm schwerere Varianten oder weniger Wiederholungen mit mehr Gewicht, war er zu schwer, umgekehrt.
- Nennt er Schmerzen oder Verletzungen, meide belastende Übungen und rate in der Zusammenfassung, das ärztlich abklären zu lassen.
- Zusammenfassung und Gründe: jeder Grund höchstens 20 Wörter, ohne Rechnungen und Zeitangaben. Beim Fokus eines Tages höchstens fünf Begriffe.
- Schreib Deutsch, per Du, klar und ohne Floskeln.`;

/** Antworten und Trainingsstand als Text für das Modell. Ohne Namen und ohne Fotos. */
export function briefing({ profile, survey, plan, stats }) {
  const lines = [
    `Person: ${profile.alter} Jahre, ${profile.cm} cm, ${survey.kg} kg${stats.startKg && stats.startKg !== survey.kg ? ` (Start: ${stats.startKg} kg)` : ''}. Ziel: Muskelaufbau.`,
    `${stats.days < 91 ? `Er nutzt die App erst seit ${stats.days} Tagen, frühere Trainings sind nicht erfasst. Zieh daraus keine Schlüsse über eine Pause. Seitdem` : 'Letzte drei Monate'}: ${stats.visits} Besuche im Studio, davon ${stats.boxing} Mal Boxen, ${stats.pauses} Ausfalltage.`,
    `Kraftziele: ${Object.values(CHALLENGES).map((c) => c.title).join(', ')}. Stand: ${survey.pullups ?? 'unbekannt'} Klimmzüge am Stück, ${survey.situps ?? 'unbekannt'} Sit-ups in ${CHALLENGES.situp.sets} Sätzen.`,
    `Gefühl beim aktuellen Plan: ${survey.feel}. Dauer pro Training: ${survey.time}.`,
    `Fokus: ${survey.focus.join(', ') || 'kein besonderer'}.`,
    `Schmerzen oder Verletzungen: ${survey.pain || 'keine'}.`,
    `Austauschen: ${survey.swap.join(', ') || 'nichts Bestimmtes'}.`,
    survey.wish && `Eigener Wunsch: ${survey.wish}`,
    '',
    'Aktueller Plan:',
    formatPlan(plan),
  ];
  return lines.filter((l) => l !== undefined && l !== false && l !== '').join('\n');
}

/** Übersetzt die Antwort des Modells in das Planformat der App. */
export const toDays = (answer) =>
  answer.days.map((d) => ({
    name: d.name.trim(),
    note: d.focus.trim(),
    warmup: WARMUP,
    exercises: d.exercises.map((e) => {
      // Runde Klammern trennen im Planeditor den Zusatz ab, im Zusatz selbst würden sie stören.
      const note = e.note.replace(/[()]/g, '').trim();
      const max = e.reps_max ?? e.reps_min;
      return { name: e.name, ...(note && { note }), sets: e.sets, ...(e.reps_min && e.reps_min < max && { repsMin: e.reps_min }), reps: max, unit: e.seconds && max ? 's' : '', kg: null };
    }),
  }));

/** Verstöße gegen die festen Vorgaben, als Rückmeldung an das Modell. */
export function problems(days) {
  const out = [];
  if (days.length !== 2) out.push(`Der Plan hat ${days.length} Krafttage, es müssen genau 2 sein.`);
  if (new Set(days.map((d) => d.name)).size !== days.length) out.push('Die Krafttage brauchen verschiedene Namen.');
  for (const d of days) {
    const min = duration(d);
    if (min < TIME[0] || min > TIME[1]) out.push(`${d.name} dauert etwa ${min} Minuten, erlaubt sind ${TIME[0]} bis ${TIME[1]}.`);
    const names = d.exercises.map((e) => e.name);
    for (const n of new Set(names.filter((x, i) => names.indexOf(x) !== i))) out.push(`${n} steht am Tag ${d.name} doppelt.`);
    for (const e of d.exercises) if (e.sets < 1 || e.sets > 6 || (e.reps !== null && (e.reps < 1 || e.reps > (e.unit ? 180 : 50)))) out.push(`${e.name}: Sätze oder Wiederholungen sind unrealistisch.`);
  }
  return out;
}

/** Kürzt einen zu langen Tag satzweise von hinten, bis er in die Zeit passt. Isolationsübungen zuerst. */
export function trim(day) {
  const exercises = day.exercises.map((e) => ({ ...e }));
  const next = (ok) => exercises.findLast((e) => e.sets > 2 && ok(e));
  while (duration({ exercises }) > TIME[1]) {
    const e = next((x) => !isCompound(poseFor(fullName(x)))) ?? next(() => true);
    if (e) e.sets--;
    else exercises.pop();
  }
  return { ...day, exercises };
}

const ask = (apiKey, messages) =>
  claude(apiKey, { model: 'claude-opus-5-6', max_tokens: 24000, system: RULES, messages, output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } } });

/** Erstellt einen Planvorschlag. Verletzt er die Vorgaben, bekommt das Modell eine zweite Chance, danach wird gekürzt. */
export async function createPlan(apiKey, facts, { preferred = [], previous = null, wish = '' } = {}) {
  const messages = [{ role: 'user', content: `${briefing(facts)}${preferred.length ? `\n\nPassen zwei Übungen gleich gut, nimm eine von diesen: ${preferred.join(', ')}.` : ''}` }];
  if (previous) messages.push({ role: 'assistant', content: JSON.stringify(previous) }, { role: 'user', content: `Pass den Vorschlag an: ${wish}` });
  let text = await ask(apiKey, messages);
  let answer = JSON.parse(text);
  const wrong = problems(toDays(answer));
  if (wrong.length) {
    messages.push({ role: 'assistant', content: text }, { role: 'user', content: `Das verletzt die Vorgaben:\n- ${wrong.join('\n- ')}\nKorrigier den Plan.` });
    text = await ask(apiKey, messages);
    answer = JSON.parse(text);
  }
  const days = toDays(answer).map(trim);
  const left = problems(days).filter((p) => !/dauert etwa/.test(p));
  if (left.length) throw new Error('Der Vorschlag passt nicht zu deinen Vorgaben. Versuch es noch einmal.');
  return { answer, days, summary: answer.summary, changes: answer.changes };
}
