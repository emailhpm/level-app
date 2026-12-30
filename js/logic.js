// Reine Rechenlogik ohne DOM und Speicher. Stände werden immer aus den Einträgen abgeleitet, nie gespeichert.

/** Die Ziele für 2027: 3 Mal pro Woche, davon einmal Boxen. Von 156 möglichen Besuchen sind 20 Ausfälle eingeplant. */
export const GOAL = { from: '2027-01-01', until: '2027-12-31', week: 3, pauses: 20, visits: 52 * 3 - 20, boxMinutes: 30 };

/** Kraftziele. `each`: Wiederholungen in jedem Satz, `total`: Summe über alle Sätze, `start`: Stand beim Festlegen. */
export const CHALLENGES = {
  klimmzug: { name: 'Klimmzüge', title: '4 × 15 Klimmzüge', sets: 4, each: 15, start: 0 },
  situp: { name: 'Sit-ups', title: '200 Sit-ups', sets: 5, total: 200, start: 100 },
};

/** Level nach Gym-Besuchen, die Lager am Berg. Das letzte ist der Gipfel. */
export const LEVELS = [
  { name: 'Lappen', visits: 0, line: 'Hier fängt jeder an.' },
  { name: 'Frischling', visits: 3, line: 'Die Matte kennt deinen Namen.' },
  { name: 'Dranbleiber', visits: 10, line: 'Ausreden sind ausverkauft.' },
  { name: 'Stammgast', visits: 20, line: 'Am Empfang nickt man dir zu.' },
  { name: 'Sparringspartner', visits: 34, line: 'Der Sandsack hat Respekt.' },
  { name: 'Kante', visits: 50, line: 'T-Shirts sitzen plötzlich anders.' },
  { name: 'Maschine', visits: 66, line: 'Läuft auch bei Regen.' },
  { name: 'Tier', visits: 84, line: 'Andere fragen dich nach Tipps.' },
  { name: 'Champion', visits: 100, line: 'Gürtel verdient.' },
  { name: 'Legende', visits: GOAL.visits, line: 'Der Lappen ist Geschichte.' },
];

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
/** Trainings und Boxen sind Gym-Besuche, Versuche für Kraftziele nicht. */
export const isVisit = (s) => s.type === 'kraft' || s.type === 'boxen';
const isFullBox = (s) => s.type === 'boxen' && s.minutes >= GOAL.boxMinutes;

/** Gym-Besuche bis zum Zieldatum. Training und Boxen am selben Tag sind ein Besuch. */
export const visits = (sessions) => new Set(sessions.filter((s) => isVisit(s) && s.date <= GOAL.until).map((s) => s.date)).size;

export function levelFor(n) {
  const i = LEVELS.findLastIndex((l) => l.visits <= n);
  const next = LEVELS[i + 1] ?? null;
  return { index: i, ...LEVELS[i], next, missing: next ? next.visits - n : 0 };
}

/** Vorsprung in Besuchen gegenüber einem gleichmäßigen Tempo übers Jahr, negativ heißt Rückstand. */
export function lead(sessions, today) {
  const share = daysBetween(GOAL.from, today) / (daysBetween(GOAL.from, GOAL.until) + 1);
  return visits(sessions) - Math.round(GOAL.visits * Math.min(1, Math.max(0, share)));
}

/** Tage mit eingetragenem Ausfall, an denen nicht doch trainiert wurde. */
export function pauses(sessions) {
  const active = new Set(sessions.filter(isVisit).map((s) => s.date));
  return sessions.filter((s) => s.type === 'pause' && !active.has(s.date));
}

/** Wochenstand. Jeder Ausfalltag senkt das Wochenziel um einen Besuch und erlässt das Boxen. */
export function weekStats(sessions, day) {
  const start = weekOf(day);
  const end = addDays(start, 6);
  const own = sessions.filter((s) => s.date >= start && s.date <= end);
  const count = new Set(own.filter(isVisit).map((s) => s.date)).size;
  const off = pauses(own).length;
  const boxed = own.some(isFullBox);
  const target = Math.max(0, GOAL.week - off);
  return { visits: count, target, off, boxed, done: count >= target && (boxed || off > 0) };
}

/** Wochen in Folge, die `ok` erfüllen. Die laufende Woche zählt mit, bricht die Serie aber nicht. */
export function streak(sessions, today, ok = (w) => w.done) {
  let start = weekOf(today);
  let n = ok(weekStats(sessions, start)) ? 1 : 0;
  for (start = addDays(start, -7); ok(weekStats(sessions, start)); start = addDays(start, -7)) n++;
  return n;
}

export function boxStats(sessions, today) {
  const own = sessions.filter((s) => s.type === 'boxen');
  const start = weekOf(today);
  return {
    count: own.length,
    minutes: own.reduce((n, s) => n + s.minutes, 0),
    streak: streak(sessions, today, (w) => w.boxed),
    weeks: Array.from({ length: 8 }, (_, i) => {
      const week = addDays(start, (i - 7) * 7);
      return { week, minutes: own.filter((s) => weekOf(s.date) === week).reduce((n, s) => n + s.minutes, 0) };
    }),
  };
}

/** Versuche für ein Kraftziel der Reihe nach, mit Anteil am Ziel. Bei `each` gleicht ein starker Satz schwächere nicht aus. */
export function attempts(sessions, type) {
  const c = CHALLENGES[type];
  const sum = (sets) => sets.reduce((n, r) => n + r, 0);
  return sessions
    .filter((s) => s.type === type)
    .sort(byDate)
    .map((s) => {
      const share = c.each ? sum(s.sets.slice(0, c.sets).map((r) => Math.min(r, c.each))) / (c.sets * c.each) : Math.min(1, sum(s.sets) / c.total);
      return { ...s, share, total: sum(s.sets), done: share === 1 };
    });
}

/** Erinnerungen: Wochentag (0 = Sonntag) mit geplanter Einheit, Uhrzeit in Berlin. */
export const REMIND = { days: { 2: 'kraft', 4: 'kraft', 6: 'boxen' }, hour: 17 };

/** Derselbe Tag drei Monate später, am Monatsende der letzte Tag. */
export function nextReview(since) {
  const month = addMonths(since.slice(0, 7), 3);
  const last = daysBetween(`${month}-01`, `${addMonths(month, 1)}-01`);
  return `${month}-${pad(Math.min(+since.slice(8), last))}`;
}

export const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  return toDay(new Date(y, m - 1 + n, 1, 12)).slice(0, 7);
};
/** Tage eines Monats ('2027-01') mit führenden null bis zum ersten Wochentag, Montag zuerst. */
export function monthGrid(month) {
  const first = `${month}-01`;
  const days = daysBetween(first, `${addMonths(month, 1)}-01`);
  return [...Array(daysBetween(weekOf(first), first)).fill(null), ...Array.from({ length: days }, (_, i) => addDays(first, i))];
}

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

/** Nächstes Training in der Rotation nach der letzten Krafteinheit, die im Plan steht. */
export function nextDay(plan, sessions) {
  const last = [...sessions].sort(byDate).filter((s) => s.type === 'kraft' && plan.some((d) => d.name === s.name)).at(-1);
  return last ? (plan.findIndex((d) => d.name === last.name) + 1) % plan.length : 0;
}

export function compareForm(base, cur) {
  const rel = (k) => cur[k] / base[k] - 1;
  return { schulter: rel('schulter'), taille: rel('taille'), v: rel('v') };
}
