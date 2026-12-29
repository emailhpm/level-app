// Trainingsplan per OpenAI anpassen. Läuft nur auf Knopfdruck und nur mit eigenem API-Schlüssel.
import { poseFor, isCompound } from './figure.js';
import { CHALLENGES, GOAL, formatPlan } from './logic.js';

const MODEL = 'gpt-6.2-sol';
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
              required: ['name', 'note', 'sets', 'reps_min', 'reps_max', 'seconds', 'weight_kg'],
              properties: {
                name: { type: 'string', enum: CATALOG },
                note: { type: 'string', description: 'Gerät oder Ausführung in ein bis drei Wörtern, sonst leer.' },
                sets: { type: 'integer' },
                reps_min: { type: ['integer', 'null'], description: 'Untere Grenze. null, wenn bis zum Maximum trainiert wird.' },
                reps_max: { type: ['integer', 'null'], description: 'Obere Grenze. null, wenn bis zum Maximum trainiert wird.' },
                seconds: { type: 'boolean', description: 'true, wenn Sekunden statt Wiederholungen gemeint sind.' },
                weight_kg: { type: ['number', 'null'], description: 'Startgewicht. null, wenn unbekannt oder ohne Gewicht.' },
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
- Geh von seinen Antworten aus. Was gut läuft, bleibt und wird gesteigert. Was er loswerden will, fliegt raus. Tausche insgesamt etwa ein Drittel der Übungen für neue Reize.
- Grundübungen zuerst, Isolation danach, Bauch am Schluss.
- Leg den Schwerpunkt auf seine Fokusbereiche, aber lass keine große Muskelgruppe ganz weg, auch die Beine nicht: über beide Tage mindestens eine Übung für die Oberschenkel-Vorderseite und eine für die Rückseite.
- Plane Übungen ein, die ihn seinen Kraftzielen näherbringen.
- Startgewichte leitest du nur aus seinen Angaben ab: „Zu leicht“ heißt etwa 5 Prozent mehr, „Zu schwer“ etwa 10 Prozent weniger, auf 2,5 kg gerundet. Fehlt eine Angabe, lass das Gewicht leer und erfinde nichts.
- Nennt er Schmerzen oder Verletzungen, meide belastende Übungen und rate in der Zusammenfassung, das ärztlich abklären zu lassen.
- Zusammenfassung und Gründe: jeder Grund höchstens 20 Wörter, ohne Rechnungen und Zeitangaben. Beim Fokus eines Tages höchstens fünf Begriffe.
- Schreib Deutsch, per Du, klar und ohne Floskeln.`;

/** Antworten und Trainingsstand als Text für das Modell. Ohne Namen und ohne Fotos. */
export function briefing({ profile, survey, plan, stats }) {
  const lines = [
    `Person: ${profile.alter} Jahre, ${profile.cm} cm, ${survey.kg} kg${stats.startKg && stats.startKg !== survey.kg ? ` (Start: ${stats.startKg} kg)` : ''}. Ziel: Muskelaufbau.`,
    `Letzte drei Monate: ${stats.visits} Besuche im Studio, davon ${stats.boxing} Mal Boxen, ${stats.pauses} Ausfalltage.`,
    `Kraftziele: ${Object.values(CHALLENGES).map((c) => c.title).join(', ')}. Stand: ${survey.pullups ?? 'unbekannt'} Klimmzüge am Stück, ${survey.situps ?? 'unbekannt'} Sit-ups in 4 Sätzen.`,
    `Gefühl beim aktuellen Plan: ${survey.feel}. Dauer pro Training: ${survey.time}.`,
    `Fokus: ${survey.focus.join(', ') || 'kein besonderer'}.`,
    `Schmerzen oder Verletzungen: ${survey.pain || 'keine'}.`,
    survey.wish && `Eigener Wunsch: ${survey.wish}`,
    '',
    'Aktueller Plan:',
    formatPlan(plan),
    '',
    'Seine Rückmeldung je Übung:',
    ...survey.exercises.map((e) => `- ${e.name}: ${e.state}${e.kg ? `, aktuell ${String(e.kg).replace('.', ',')} kg` : ''}`),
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
      return { name: e.name, ...(note && { note }), sets: e.sets, ...(e.reps_min && e.reps_min < max && { repsMin: e.reps_min }), reps: max, unit: e.seconds && max ? 's' : '', kg: e.weight_kg || null };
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

async function ask(apiKey, input) {
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(180e3),
    body: JSON.stringify({ model: MODEL, instructions: RULES, input, store: false, max_output_tokens: 16000, reasoning: { effort: 'medium' }, text: { format: { type: 'json_schema', name: 'trainingsplan', strict: true, schema: SCHEMA } } }),
  }).catch((e) => {
    // Bei falschem Schlüssel verweigert OpenAI dem Browser die Antwort, das sieht aus wie eine tote Leitung.
    throw new Error(e.name === 'TimeoutError' ? 'OpenAI hat zu lange gebraucht. Versuch es noch einmal.' : 'OpenAI ist nicht erreichbar. Prüf dein Internet und den Schlüssel unter „Ich“.');
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 429 && /quota|credit|billing/.test(`${data.error?.code} ${data.error?.message}`)) throw new Error('Dein OpenAI-Guthaben ist leer. Lad es auf platform.openai.com auf, deine Antworten bleiben gespeichert.');
  if (!res.ok) throw new Error(`OpenAI antwortet nicht: ${data.error?.message ?? res.status}`);
  const text = data.output?.flatMap((o) => o.content ?? []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
  if (data.status !== 'completed' || !text) throw new Error('OpenAI hat keinen vollständigen Plan geliefert. Versuch es noch einmal.');
  return text;
}

/** Erstellt einen Planvorschlag. Verletzt er die Vorgaben, bekommt das Modell eine zweite Chance, danach wird gekürzt. */
export async function createPlan(apiKey, facts, { preferred = [], previous = null, wish = '' } = {}) {
  const input = [{ role: 'user', content: `${briefing(facts)}${preferred.length ? `\n\nPassen zwei Übungen gleich gut, nimm eine von diesen: ${preferred.join(', ')}.` : ''}` }];
  if (previous) input.push({ role: 'assistant', content: JSON.stringify(previous) }, { role: 'user', content: `Pass den Vorschlag an: ${wish}` });
  let text = await ask(apiKey, input);
  let answer = JSON.parse(text);
  const wrong = problems(toDays(answer));
  if (wrong.length) {
    input.push({ role: 'assistant', content: text }, { role: 'user', content: `Das verletzt die Vorgaben:\n- ${wrong.join('\n- ')}\nKorrigier den Plan.` });
    text = await ask(apiKey, input);
    answer = JSON.parse(text);
  }
  const days = toDays(answer).map(trim);
  const left = problems(days).filter((p) => !/dauert etwa/.test(p));
  if (left.length) throw new Error('Der Vorschlag passt nicht zu deinen Vorgaben. Versuch es noch einmal.');
  return { answer, days, summary: answer.summary, changes: answer.changes };
}
