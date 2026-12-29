// Reine Rechenlogik ohne DOM und Speicher. XP werden immer aus den Einträgen abgeleitet, nie gespeichert.

export const LEVELS = [
  { name: 'Lappen', xp: 0, line: 'Hier fängt jeder an.' },
  { name: 'Frischling', xp: 500, line: 'Die Matte kennt deinen Namen.' },
  { name: 'Dranbleiber', xp: 1500, line: 'Ausreden sind ausverkauft.' },
  { name: 'Stammgast', xp: 3500, line: 'Am Empfang nickt man dir zu.' },
  { name: 'Sparringspartner', xp: 6000, line: 'Der Sandsack hat Respekt.' },
  { name: 'Kante', xp: 9000, line: 'T-Shirts sitzen plötzlich anders.' },
  { name: 'Maschine', xp: 12500, line: 'Läuft auch bei Regen.' },
  { name: 'Tier', xp: 17000, line: 'Andere fragen dich nach Tipps.' },
  { name: 'Champion', xp: 22000, line: 'Gürtel verdient.' },
  { name: 'Legende', xp: 28000, line: 'Der Lappen ist Geschichte.' },
];

export const XP = { kraft: 100, boxen: 60, woche3: 100, woche4: 100, rekord: 20, foto: 50, gewicht: 10, ziel: 100, form: 250 };
export const WEEK_GOAL = 3;
export const WEEK_TOP = 4;
/** Unterhalb dieser relativen Änderung ist ein Unterschied zwischen zwei Fotos Messrauschen. */
export const FORM_NOISE = 0.03;

const pad = (n) => String(n).padStart(2, '0');
export const toDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (day, n) => {
  const d = new Date(`${day}T12:00`);
  d.setDate(d.getDate() + n);
  return toDay(d);
};
export const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 864e5);
/** Montag der Woche, in der `day` liegt. */
export const weekOf = (day) => addDays(day, -((new Date(`${day}T12:00`).getDay() + 6) % 7));

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
const key = (name) => name.trim().toLowerCase();
/** Satzstärke zum Vergleichen: geschätztes Maximum, ohne Gewicht zählen nur die Wiederholungen. */
const strength = (s) => (s.kg > 0 ? s.kg * (1 + s.reps / 30) : s.reps / 1000);

export function levelFor(xp) {
  let i = LEVELS.length - 1;
  while (LEVELS[i].xp > xp) i--;
  const next = LEVELS[i + 1] ?? null;
  return {
    index: i,
    ...LEVELS[i],
    next,
    missing: next ? next.xp - xp : 0,
    progress: next ? (xp - LEVELS[i].xp) / (next.xp - LEVELS[i].xp) : 1,
  };
}

/** Namen der Übungen je Einheit (id), in denen der bisherige Bestwert übertroffen wurde. */
export function records(sessions) {
  const best = new Map();
  const out = new Map();
  for (const s of [...sessions].sort(byDate)) {
    if (s.type !== 'kraft') continue;
    const hits = [];
    for (const ex of s.exercises) {
      const top = Math.max(0, ...ex.sets.map(strength));
      const old = best.get(key(ex.name));
      if (old !== undefined && top > old + 1e-9) hits.push(ex.name);
      if (old === undefined || top > old) best.set(key(ex.name), top);
    }
    if (hits.length) out.set(s.id, hits);
  }
  return out;
}

/** Bestätigte Form-Stufen: ein Gewinn zählt erst, wenn zwei Fotos in Folge ihn zeigen. */
export function formSteps(photos) {
  const v = [...photos].sort(byDate).filter((p) => p.metrics).map((p) => p.metrics.v);
  let confirmed = 0;
  for (let i = 1; i + 1 < v.length; i++) confirmed = Math.max(confirmed, Math.min(v[i], v[i + 1]));
  return confirmed ? Math.max(0, Math.floor((confirmed / v[0] - 1) / FORM_NOISE + 1e-9)) : 0;
}

export function score({ sessions, weights, photos, goal }) {
  const days = { kraft: new Set(), boxen: new Set() };
  for (const s of sessions) days[s.type].add(s.date);
  const perWeek = new Map();
  for (const d of days.kraft) perWeek.set(weekOf(d), (perWeek.get(weekOf(d)) ?? 0) + 1);
  let wochen = 0;
  for (const n of perWeek.values()) wochen += (n >= WEEK_GOAL ? XP.woche3 : 0) + (n >= WEEK_TOP ? XP.woche4 : 0);
  const weeks = (list) => new Set(list.map((x) => weekOf(x.date))).size;
  const parts = {
    kraft: days.kraft.size * XP.kraft,
    boxen: days.boxen.size * XP.boxen,
    wochen,
    rekorde: records(sessions).size * XP.rekord,
    fotos: weeks(photos) * XP.foto,
    form: formSteps(photos) * XP.form,
    gewicht: weeks(weights) * XP.gewicht,
    ziel: goal ? XP.ziel : 0,
  };
  return { total: Object.values(parts).reduce((a, b) => a + b, 0), parts };
}

export function weekStats(sessions, today) {
  const start = weekOf(today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const on = sessions.filter((s) => s.date === date);
    return { date, kraft: on.some((s) => s.type === 'kraft'), boxen: on.some((s) => s.type === 'boxen') };
  });
  return { days, kraft: days.filter((d) => d.kraft).length, boxen: days.filter((d) => d.boxen).length };
}

/** Wochen in Folge mit erreichtem Ziel. Die laufende Woche zählt mit, bricht die Serie aber nicht. */
export function streak(sessions, today) {
  let start = weekOf(today);
  let n = 0;
  if (weekStats(sessions, start).kraft >= WEEK_GOAL) n++;
  for (start = addDays(start, -7); weekStats(sessions, start).kraft >= WEEK_GOAL; start = addDays(start, -7)) n++;
  return n;
}

export const volume = (s) => s.exercises.reduce((a, ex) => a + ex.sets.reduce((b, x) => b + (ex.unit ? 0 : x.kg * x.reps), 0), 0);
export const reps = (s) => s.exercises.reduce((a, ex) => a + ex.sets.reduce((b, x) => b + (ex.unit ? 0 : x.reps), 0), 0);

/* Trainingsplan als Text: „Name (Zusatz):“ beginnt ein Training, „Aufwärmen: …“ gehört dazu, jede weitere Zeile ist
   eine Übung wie „Bankdrücken (Maschine) 4x6-10 60“. Sätze und Wiederholungen dürfen Bereiche sein, „max“ heißt bis zum Maximum. */
const EXERCISE = /^(.+?)[\s:,–-]*\b(?:(\d{1,2})\s*[-–]\s*)?(\d{1,2})\s*(?:x|×|\*|sätze(?:\s*(?:à|a|x|mit))?)\s*(?:max\w*|(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?)\s*(s|sek|sekunden)?(?![a-zäöü])(?:\D*?(\d{1,3}(?:[.,]\d+)?))?/i;
const WARMUP = /^(?:warm-?\s?up|aufwärmen)\s*:\s*(.+)$/i;

function label(text) {
  const m = /^(.+?)\s*\(([^)]+)\)$/.exec(text.trim());
  return m ? { name: m[1], note: m[2].trim() } : { name: text.trim() };
}

export function parsePlan(text) {
  const plan = [];
  let warmup;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^[\s•*\-–#]+/, '').trim();
    if (!line) continue;
    const warm = WARMUP.exec(line)?.[1];
    if (warm) {
      // Vor dem ersten Training notiert, gilt es für alle.
      if (plan.length) plan.at(-1).warmup = warm;
      else warmup = warm;
      continue;
    }
    const m = EXERCISE.exec(line);
    if (!m && (/:$/.test(line) || /^\s*#/.test(raw) || /^(tag|day)\s*\d/i.test(line))) {
      plan.push({ ...label(line.replace(/:$/, '')), ...(warmup && { warmup }), exercises: [] });
      continue;
    }
    if (!plan.length) plan.push({ name: 'Training', ...(warmup && { warmup }), exercises: [] });
    if (!m) {
      plan.at(-1).exercises.push({ ...label(line), sets: 3, reps: 10, unit: '', kg: null });
      continue;
    }
    const [, name, setsMin, sets, from, to, unit, kg] = m;
    plan.at(-1).exercises.push({
      ...label(name),
      ...(setsMin && { setsMin: +setsMin }),
      sets: +sets,
      ...(to && { repsMin: +from }),
      reps: from ? +(to ?? from) : null,
      unit: unit ? 's' : '',
      kg: kg ? +kg.replace(',', '.') : null,
    });
  }
  return plan.filter((d) => d.exercises.length);
}

export function formatPlan(plan) {
  const named = (x) => (x.note ? `${x.name} (${x.note})` : x.name);
  const range = (min, max) => (min ? `${min}-${max}` : max);
  const row = (e) => `${named(e)} ${range(e.setsMin, e.sets)}x${e.reps ? range(e.repsMin, e.reps) : 'max'}${e.unit}${e.kg ? ` ${String(e.kg).replace('.', ',')} kg` : ''}`;
  return plan.map((d) => [`${named(d)}:`, ...(d.warmup ? [`Aufwärmen: ${d.warmup}`] : []), ...d.exercises.map(row)].join('\n')).join('\n\n');
}

/** Steigerungsregel: Waren zuletzt alle geplanten Sätze am oberen Ende des Bereichs, ist mehr Gewicht dran. */
export const canAddWeight = (e, last) => !!(e.reps && last && last.length >= (e.setsMin ?? e.sets) && last.every((s) => s.kg > 0 && s.reps >= e.reps));

/** Nächstes Training in der Rotation nach der letzten Krafteinheit, die im Plan steht. */
export function nextDay(plan, sessions) {
  const last = [...sessions].sort(byDate).filter((s) => s.type === 'kraft' && plan.some((d) => d.name === s.name)).at(-1);
  return last ? (plan.findIndex((d) => d.name === last.name) + 1) % plan.length : 0;
}

/** Stärkster je geschaffter Satz dieser Übung. */
export const bestSet = (sessions, name) =>
  sessions
    .filter((s) => s.type === 'kraft')
    .flatMap((s) => s.exercises.filter((e) => key(e.name) === key(name)).flatMap((e) => e.sets))
    .reduce((best, s) => (!best || strength(s) > strength(best) ? s : best), null);

/** Sätze der letzten Einheit mit dieser Übung, als Vorbelegung. */
export function lastSets(sessions, name) {
  for (const s of [...sessions].sort(byDate).reverse()) {
    const ex = s.type === 'kraft' && s.exercises.find((e) => key(e.name) === key(name));
    if (ex) return ex.sets;
  }
  return null;
}

export function compareForm(base, cur) {
  const rel = (k) => cur[k] / base[k] - 1;
  return { schulter: rel('schulter'), taille: rel('taille'), v: rel('v') };
}

/** Stand der Rundenuhr nach `t` Sekunden. Negative Zeit ist der Vorlauf, nach der letzten Runde gibt es keine Pause. */
export function boxPhase({ rounds, work, rest }, t) {
  if (t < 0) return { phase: 'bereit', round: 1, left: -t };
  const cycle = work + rest;
  if (t >= rounds * cycle - rest) return { phase: 'ende', round: rounds, left: 0 };
  const i = Math.floor(t / cycle);
  const into = t - i * cycle;
  return into < work ? { phase: 'runde', round: i + 1, left: work - into } : { phase: 'pause', round: i + 1, left: cycle - into };
}

/** Voll geboxte Runden in diesem Stand. */
export const boxDone = (st) => (st.phase === 'bereit' ? 0 : st.phase === 'runde' ? st.round - 1 : st.round);
