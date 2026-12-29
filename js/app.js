import * as L from './logic.js';
import * as db from './db.js';
import { POSES, poseFor, isCompound, draw, animate } from './figure.js';

const PLAN = `Push (Brust, Schultern, Trizeps, Bauch):
Aufwärmen: 5 Minuten joggen, dann mobilisieren
Bankdrücken (Maschine oder Langhantel) 4x6-10
Schrägbankdrücken (Kurzhanteln) 3x8-12
Liegestütze 3xmax
Schulterdrücken (Maschine oder Kurzhanteln) 3x8-12
Seitheben 4x12-15
Trizepsdrücken (Kabel) 3x10-12
Crunches (Maschine oder Kabel) 3x12-15
Plank 2-3x30-60s

Pull (Rücken, hintere Schulter, Bizeps, Beine):
Aufwärmen: 5 Minuten joggen, dann mobilisieren
Latzug 4x8-12
Rudern (Maschine) 3x8-12
Kabelrudern (sitzend) 3x10-12
Reverse Flys (Maschine) 3x12-15
Bizepscurls (Kurzhanteln oder SZ-Stange) 3x8-12
Hammercurls (Kurzhanteln) 3x10-12
Beinbeuger (sitzend oder liegend) 3x10-12`;
/** Pausen aus dem Plan in Sekunden, [ab, bis]. */
const REST = { compound: [75, 90], isolation: [45, 60] };
const PHOTO_EVERY = 14;

const ICONS = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  dumbbell: '<path d="M2.5 12H4M20 12h1.5M8 12h8"/><rect x="4" y="7.5" width="4" height="9" rx="1.2"/><rect x="16" y="7.5" width="4" height="9" rx="1.2"/>',
  chart: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1-4 4-6 7.5-6s6.5 2 7.5 6"/>',
  camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  scale: '<rect x="3.5" y="4" width="17" height="16" rx="4"/><path d="M7.5 12a4.6 4.6 0 0 1 9 0zM12 12l1.6-2.6"/>',
  bolt: '<path d="M13 3 5 13.5h6L10.5 21 19 10.5h-6z"/>',
  bars: '<path d="M4 4h16M8 4v5a4 4 0 0 0 8 0V4"/>',
  left: '<path d="m14.5 6-6 6 6 6"/>',
  right: '<path d="m9.5 6 6 6-6 6"/>',
  shape: '<path d="M5 5h14l-4 7 2 8H7l2-8z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevrons: '<path d="m4 7 5 5-5 5M10 7l5 5-5 5M16 7l5 5-5 5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  flip: '<path d="M4 10a8 8 0 0 1 14-3l2 2M20 14a8 8 0 0 1-14 3l-2-2M20 4v5h-5M4 20v-5h5"/>',
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n, d = 0) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const parseNum = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const date = (day, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(`${day}T12:00`).toLocaleDateString('de-DE', opts);
const shortDate = (day) => date(day, { day: 'numeric', month: 'short' });
const today = () => L.toDay();
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pct = (x) => `${Math.abs(x) < 0.0005 ? '±' : x > 0 ? '+' : '−'}${num(Math.abs(x * 100), 1)} %`;

const S = { tab: 'heute', month: null, entry: null, profile: null, plan: null, key: null, boxRun: null, backup: null, face: null, sessions: [], weights: [], photos: [] };
// `at` ordnet mehrere Einträge vom selben Tag, sonst wäre unklar, welches Foto das Startfoto ist.
const byTime = (a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1);
const KV = ['profile', 'plan', 'key', 'boxRun', 'backup', 'face'];

async function loadState() {
  for (const k of KV) S[k] = await db.get(k);
  for (const n of ['sessions', 'weights', 'photos']) S[n] = (await db.all(n)).sort(byTime);
  S.plan ??= { days: L.parsePlan(PLAN) };
}
const setKv = (k, v) => {
  S[k] = v;
  return db.set(k, v);
};
async function save(list, row) {
  await db.put(list, row);
  S[list] = (await db.all(list)).sort(byTime);
}

const urls = new Map();
function url(photo, kind = 'blob') {
  const k = photo.id + kind;
  if (!urls.has(k)) urls.set(k, URL.createObjectURL(photo[kind]));
  return urls.get(k);
}
const me = () => S.photos.findLast((p) => p.cutout);
const meImg = (cls = 'me') => (me() ? `<img class="${cls}" src="${url(me(), 'cutout')}" alt="">` : '');
/* ---------- Übungsfiguren ---------- */

/** Kopf und Hautton der Figuren. Ohne Gesicht zeichnet figure.js einen Platzhalter. */
let look = {};
async function loadLook() {
  look = { skin: S.face?.skin };
  if (!S.face?.src) return;
  const img = new Image();
  img.src = S.face.src;
  await img.decode();
  look.head = img;
}

/** Schneidet das Gesicht einmalig aus dem neuesten Foto mit erkannter Person aus, solange noch keins da ist. */
async function ensureFace() {
  const photo = me();
  if (S.face?.src || !photo || S.face?.photo === photo.id) return;
  const { cutFaces } = await import('./body.js');
  const [cut] = await cutFaces(await toCanvas(photo.blob, 1600), 1);
  await setKv('face', { ...cut, photo: photo.id });
  await loadLook();
  if (S.profile && !$('#sheet').open) render();
}

/** Name samt Zusatz: „Rudern (Maschine)“ sieht anders aus als „Rudern“. */
const full = (e) => (e.note ? `${e.name} ${e.note}` : e.name);
const restFor = (e) => REST[isCompound(poseFor(full(e))) ? 'compound' : 'isolation'];
const fig = (name, i, cls = 'thumb', live = false) => `<canvas class="${cls} c${i % 5}" data-fig="${poseFor(name)}"${live ? ' data-live' : ''} aria-hidden="true"></canvas>`;
const running = new WeakMap();
function paintOne(c) {
  running.get(c)?.();
  const px = Math.min(3, devicePixelRatio || 1);
  c.width = c.clientWidth * px;
  c.height = c.clientHeight * px;
  const key = c.dataset.fig;
  if ('live' in c.dataset) running.set(c, animate(c, key, look));
  else draw(c, key, POSES[key].still, look, c.classList.contains('thumb') ? 1.5 : 1);
}
const paint = (root) => root.querySelectorAll('canvas[data-fig]').forEach(paintOne);
const level = () => L.levelFor(L.visits(S.sessions));

/** Speichert einen Gym-Besuch und feiert, wenn damit ein neues Level erreicht ist. */
async function log(session, text) {
  const before = level().index;
  await save('sessions', { id: crypto.randomUUID(), at: Date.now(), ...session });
  const now = level();
  if (now.index > before) levelUp(now);
  else if (text) toast(`${text} ${L.visits(S.sessions)} von ${L.GOAL.visits}.`);
}

/** Entfernt einen Eintrag. Ältere Einheiten mit aufgeschriebenen Sätzen nur nach Rückfrage. */
async function unlog(s) {
  if (s.exercises?.length && !confirm('In dieser Einheit stehen aufgeschriebene Gewichte. Trotzdem löschen?')) return;
  await db.del('sessions', s.id);
  S.sessions = S.sessions.filter((x) => x.id !== s.id);
}
const on = (day, type) => S.sessions.find((s) => s.date === day && s.type === type);

let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  if (t.matches(':popover-open')) t.hidePopover();
  t.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidePopover(), 3200);
}
const fail = (e) => {
  console.error(e);
  toast(e.message || 'Das hat nicht geklappt.');
};
/* ---------- Blätter ---------- */

let cleanup = null;
function sheet(html, kind = 'half', onClose = null) {
  const d = $('#sheet');
  cleanup?.();
  cleanup = onClose;
  d.className = { half: 'half', full: 'full', light: 'full light' }[kind];
  d.innerHTML = kind === 'half' ? html : `<div class="in">${html}</div>`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  paint(d);
}
function closeSheet() {
  cleanup?.();
  cleanup = null;
  $('#sheet').close();
  $('#sheet').innerHTML = '';
  render();
}
const head = (title, sub = '', x = 'close') =>
  `<div class="head"><div><h2 tabindex="-1" autofocus>${title}</h2>${sub}</div><button class="round" data-do="${x}" aria-label="Schließen">${icon('x')}</button></div>`;

function pickFile(sel) {
  return new Promise((ok) => {
    const i = $(sel);
    i.value = '';
    i.onchange = () => i.files[0] && ok(i.files[0]);
    i.click();
  });
}

/* ---------- Ansichten ---------- */

const GOAL = L.GOAL;

function moodLine() {
  const now = today();
  const own = S.sessions.filter(L.isVisit);
  const week = L.weekStats(S.sessions, now);
  if (!own.length) return 'Erste Einheit, erster Schritt.';
  if (own.at(-1).date === now) return week.done ? 'Wochenziel geschafft. Stark.' : 'Heute erledigt. Stark.';
  if (week.done) return 'Wochenziel steht. Alles extra zählt.';
  const away = L.daysBetween(own.at(-1).date, now);
  if (away > 7) return `${away} Tage Pause. Heute zählt.`;
  return week.visits >= GOAL.week ? 'Diese Woche fehlt noch Boxen.' : `Noch ${GOAL.week - week.visits} Mal bis zum Wochenziel.`;
}

const range = (min, max) => (min ? `${min}–${max}` : max);
const target = (e) => `${e.setsMin ? `${e.setsMin}–` : ''}${plural(e.sets, 'Satz', 'Sätze')} × ${e.reps ? range(e.repsMin, e.reps) : 'Maximum'}${e.unit ? ' Sekunden' : ''}`;
const faceImg = () => (S.face?.src ? `<img src="${S.face.src}" alt="">` : esc(S.profile.name[0] ?? ''));
const hours = (min) => (min < 60 ? `${num(min)} min` : `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')} h`);
const nextName = () => S.plan.days[L.nextDay(S.plan.days, S.sessions)].name;

function heroCard() {
  const n = L.visits(S.sessions);
  const lv = L.levelFor(n);
  const { missing, perWeek } = L.pace(S.sessions, today());
  return `<button class="hero" data-do="tab" data-arg="ich"><span class="lv">Level ${lv.index + 1}</span><span class="name">${lv.name}</span>
    <span class="count"><b>${n}</b> von ${GOAL.visits} Mal im Gym</span><span class="bar"><i style="width:${Math.min(100, (n / GOAL.visits) * 100)}%"></i></span>
    <span class="lv">${lv.next ? `Noch ${lv.missing} bis ${lv.next.name}. ${num(perWeek, 1)} pro Woche reichen für ${GOAL.visits}.` : missing ? '' : 'Jahresziel geschafft.'}</span>${meImg()}</button>`;
}

/** Die vier Dinge, für die man die App öffnet. */
function actions() {
  const done = on(today(), 'kraft');
  const boxed = L.weekStats(S.sessions, today()).boxed;
  return `<div class="acts">
    <button class="act ${done ? 'done' : 'lime'}" data-do="check" aria-pressed="${!!done}"><i>${icon('check')}</i><span><b>${done ? 'Abgehakt' : 'Training abhaken'}</b><small>${done ? `${esc(done.name)}, heute` : `Heute: ${esc(nextName())}`}</small></span></button>
    <button class="act c0" data-do="tab" data-arg="training"><canvas data-fig="bank" aria-hidden="true"></canvas><span><b>Training einsehen</b><small>${S.plan.days.map((d) => esc(d.name)).join(' und ')}</small></span></button>
    <button class="act c4" data-do="box"><canvas data-fig="sandsack" aria-hidden="true"></canvas><span><b>Boxen starten</b><small>${GOAL.boxMinutes} Minuten mit Gong</small></span></button>
    <button class="act c3" data-do="tab" data-arg="boxen"><i>${icon('chart')}</i><span><b>Boxstatistik</b><small>${boxed ? 'Diese Woche geschafft' : 'Diese Woche noch offen'}</small></span></button></div>`;
}

function weekGoals() {
  const w = L.weekStats(S.sessions, today());
  const run = L.streak(S.sessions, today());
  const row = (ok, label, value) => `<li class="${ok ? 'ok' : ''}"><i>${ok ? icon('check') : ''}</i>${label}<span>${value}</span></li>`;
  return `<section class="section"><header><h2>Diese Woche</h2>${run > 1 ? `<span class="sub">${run} Wochen in Folge</span>` : ''}</header><ul class="goals">
    ${row(w.visits >= GOAL.week, `${GOAL.week} Mal im Gym`, `${w.visits} von ${GOAL.week}`)}
    ${row(w.boxed, `${GOAL.boxMinutes} Minuten Boxen`, `${w.boxed ? 1 : 0} von 1`)}</ul></section>`;
}

const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
function calendar() {
  const now = today();
  const month = S.month ?? now.slice(0, 7);
  const cells = L.monthGrid(month).map((day) => {
    if (!day) return '<span></span>';
    const kraft = on(day, 'kraft');
    const box = on(day, 'boxen');
    const what = [kraft?.name, box && 'Boxen'].filter(Boolean).join(' und ');
    return `<button data-do="entry" data-arg="${day}" class="${[kraft && 'kraft', box && 'boxen', day === now && 'today'].filter(Boolean).join(' ')}"${day > now ? ' disabled' : ''} aria-label="${date(day, { weekday: 'long', day: 'numeric', month: 'long' })}${what ? `: ${esc(what)}` : ''}">${+day.slice(8)}</button>`;
  });
  const count = L.visits(S.sessions.filter((s) => s.date.startsWith(month)));
  return `<section class="section"><header><h2>${date(`${month}-01`, { month: 'long', year: 'numeric' })}</h2><div class="nav"><button class="round" data-do="month" data-arg="-1" aria-label="Voriger Monat">${icon('left')}</button><button class="round" data-do="month" data-arg="1" aria-label="Nächster Monat"${month >= now.slice(0, 7) ? ' disabled' : ''}>${icon('right')}</button></div></header>
    <div class="cal"><div class="grid names">${DAYS.map((d) => `<span>${d}</span>`).join('')}</div><div class="grid">${cells.join('')}</div>
    <p class="legend"><span class="kraft">Training</span><span class="boxen">Boxen</span><span class="kraft boxen">Beides</span><b>${count} Mal im Gym</b></p></div>
    <p class="sub note">Tipp auf einen Tag, um etwas nachzutragen oder zu ändern.</p></section>`;
}

const strongest = (type) => L.attempts(S.sessions, type).reduce((x, t) => (!x || t.share >= x.share ? t : x), null);
/** Karte für ein Kraftziel: je Satz ein Balken oder einer für die Summe. */
function challenge(type) {
  const c = L.CHALLENGES[type];
  const best = strongest(type);
  const bar = (label, n, goal) => `<li><span>${label}</span><span class="bar"><i style="width:${Math.min(1, n / goal) * 100}%"></i></span><b>${n} / ${goal}</b></li>`;
  const bars = c.each ? Array.from({ length: c.sets }, (_, i) => bar(`Satz ${i + 1}`, best?.sets[i] ?? 0, c.each)).join('') : bar('Gesamt', best?.total ?? c.start, c.total);
  const text = best ? `Bester Versuch vom ${date(best.date, { day: 'numeric', month: 'long' })}: ${best.sets.join(', ')}` : c.start ? `Dein Startwert, verteilt auf ${c.sets} Sätze.` : `Noch kein Versuch. Mach ${c.sets} Sätze hintereinander und trag sie ein.`;
  return `<div class="card pull">${fig(c.name, c.each ? 1 : 4)}<h2>${c.title}</h2>${best?.done ? `<mark>Geschafft am ${shortDate(best.date)}</mark>` : ''}<ul>${bars}</ul><p class="sub">${text}</p><button class="pill" data-do="attempt" data-arg="${type}">Versuch eintragen</button></div>`;
}

const VIEWS = {
  heute() {
    const photoDue = !S.photos.length || L.daysBetween(S.photos.at(-1).date, today()) >= PHOTO_EVERY;
    return `<header class="hello"><div><p class="sub">Hallo ${esc(S.profile.name)}</p><h1>${moodLine()}</h1></div><button class="avatar" data-do="tab" data-arg="ich" aria-label="Dein Profil">${faceImg()}</button></header>
      ${heroCard()}
      ${actions()}
      ${S.face?.selfie ? '' : '<article class="card"><h2>Neues Gesicht für deine Figuren</h2><p>Sie nutzen noch dein Spiegelfoto. Wähl ein Foto, auf dem dein Gesicht frei ist.</p><div class="pills"><button class="pill" data-do="face">Foto auswählen</button></div></article>'}
      ${weekGoals()}
      ${calendar()}
      <section class="section"><header><h2>Kraftziele</h2></header>${Object.keys(L.CHALLENGES).map(challenge).join('')}</section>
      ${photoDue ? '<article class="card"><h2>Zeit für ein Foto</h2><p>Alle zwei Wochen reicht. Gleicher Spiegel, gleiches Licht, gleiche Pose.</p><div class="pills"><button class="pill" data-do="photo">Foto aufnehmen</button></div></article>' : ''}`;
  },

  training() {
    const next = nextName();
    const done = on(today(), 'kraft')?.name;
    return `<header class="hello"><h1>Training</h1><button class="link" data-do="plan">Plan bearbeiten</button></header>
      ${S.plan.days
        .map(
          (d, i) => `<section class="day"><header><div><h2>${esc(d.name)}${!done && d.name === next ? ' <mark>Als Nächstes</mark>' : ''}</h2>${d.note ? `<p class="sub">${esc(d.note)}</p>` : ''}</div><button class="cta${done === d.name ? ' on' : ''}" data-do="check" data-arg="${esc(d.name)}" aria-pressed="${done === d.name}">${done === d.name ? 'Abgehakt' : 'Abhaken'}</button></header>
          <ul class="plan">${d.warmup ? `<li class="warm">${fig('Laufen', 3)}<span><b>Aufwärmen</b><small>${esc(d.warmup)}</small></span></li>` : ''}${d.exercises.map((e, k) => `<li><button data-do="exercise" data-arg="${esc(e.name)}">${fig(full(e), k + i)}<span><b>${esc(e.name)}</b>${e.note ? `<small>${esc(e.note)}</small>` : ''}<span>${target(e)}</span></span></button></li>`).join('')}</ul></section>`,
        )
        .join('')}`;
  },

  boxen() {
    const b = L.boxStats(S.sessions, today());
    const own = S.sessions.filter((s) => s.type === 'boxen').reverse();
    const top = Math.max(GOAL.boxMinutes * 1.5, ...b.weeks.map((w) => w.minutes));
    const tile = (color, label, value, sub) => `<div class="stat flat ${color}"><span>${label}</span><b>${value}</b><small>${sub}</small></div>`;
    const week = b.weeks.at(-1).minutes;
    return `<header class="hello"><h1>Boxen</h1><button class="link" data-do="testBell">Ton testen</button></header>
      <article class="boxcard"><h2>${GOAL.boxMinutes} Minuten</h2><p>Am Ende kommt der Gong.</p><button class="cta" data-do="box">Boxen starten</button><canvas data-fig="sandsack" aria-hidden="true"></canvas></article>
      <div class="stats">
        ${tile('c2', 'Diese Woche', L.weekStats(S.sessions, today()).boxed ? 'Geschafft' : 'Offen', week ? hours(week) : `Ziel: 1 Mal ${GOAL.boxMinutes} Minuten`)}
        ${tile('c1', 'Wochen in Folge', num(b.streak), 'mit 30 Minuten')}
        ${tile('c3', 'Einheiten', num(b.count), 'insgesamt')}
        ${tile('c4', 'Am Sandsack', hours(b.minutes), 'insgesamt')}
      </div>
      <section class="section"><header><h2>Minuten pro Woche</h2></header><div class="card weeks" style="--goal:${(GOAL.boxMinutes / top) * 100}%"><div class="plot">${b.weeks.map((w) => `<i class="${w.minutes >= GOAL.boxMinutes ? 'ok' : ''}" style="height:${(w.minutes / top) * 100}%"></i>`).join('')}</div><div class="axis">${b.weeks.map((w) => `<span>${date(w.week, { day: 'numeric', month: 'numeric' })}</span>`).join('')}</div></div></section>
      <section class="section"><header><h2>Letzte Einheiten</h2></header>${own.length ? `<div class="card"><ul class="list">${own.slice(0, 20).map((s) => `<li><button data-do="entry" data-arg="${s.date}"><span>${date(s.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span><span>${num(s.minutes)} min</span></button></li>`).join('')}</ul></div>` : '<p class="sub">Noch nicht geboxt. Deine erste Einheit taucht hier auf.</p>'}</section>`;
  },

  erfolge() {
    const first = S.photos[0];
    const last = S.photos.at(-1);
    return `<header class="hello"><h1>Erfolge</h1></header>
      ${
        !first
          ? '<p class="sub">Noch kein Foto. Mit dem ersten legst du den Startpunkt fest.</p>'
          : `<div class="compare"><div class="shot">${aligned(first)}</div>${
              last === first
                ? `<span class="tag l">Start, ${shortDate(first.date)}</span>`
                : `<div class="shot now">${aligned(last)}</div><div class="cutline"></div><span class="tag l">${shortDate(first.date)}</span><span class="tag r">${shortDate(last.date)}</span><input type="range" min="0" max="100" value="50" aria-label="Startfoto und aktuelles Foto vergleichen" data-compare>`
            }</div>`
      }
      ${stats()}
      <div class="pills"><button class="pill lime" data-do="photo">${icon('camera')}Foto aufnehmen</button>${last ? `<button class="pill ghost" data-do="judge" data-arg="${last.id}">Claude um Einschätzung bitten</button>` : ''}</div>
      ${last?.ai ? `<article class="card"><h2>Claude zum Foto vom ${shortDate(last.date)}</h2><p style="white-space:pre-line">${esc(last.ai)}</p></article>` : ''}
      ${S.photos.length ? `<section class="section"><header><h2>Alle Fotos</h2></header><div class="strip">${[...S.photos].reverse().map((x) => `<button data-do="shot" data-arg="${x.id}"><img decoding="sync" src="${url(x)}" alt="Foto vom ${date(x.date)}">${shortDate(x.date)}</button>`).join('')}</div></section>` : ''}`;
  },

  ich() {
    const n = L.visits(S.sessions);
    const lv = L.levelFor(n);
    const x = S.profile;
    const goal = (ok, label, value) => `<li class="${ok ? 'ok' : ''}"><i>${ok ? icon('check') : ''}</i>${label}<span>${value}</span></li>`;
    return `<header class="hello"><div><h1>${esc(x.name)}</h1><p class="sub">${num(x.alter)} Jahre, ${num(x.cm / 100, 2)} m, ${S.weights.length ? `${num(S.weights.at(-1).kg, 1)} kg` : 'noch kein Gewicht'}</p></div><button class="avatar" data-do="face" aria-label="Gesicht für die Übungen ändern">${faceImg()}</button></header>
      <h2 style="margin-bottom:12px">Ziele für 2027</h2><ul class="goals">
        ${goal(n >= GOAL.visits, `${GOAL.visits} Mal ins Gym`, n)}
        ${goal(false, `Jede Woche ${GOAL.boxMinutes} Minuten Boxen`, plural(L.boxStats(S.sessions, today()).streak, 'Woche', 'Wochen'))}
        ${Object.keys(L.CHALLENGES).map((t) => goal(strongest(t)?.done, L.CHALLENGES[t].title, strongest(t)?.done ? 'Geschafft' : 'Offen')).join('')}</ul>
      <section class="section"><header><h2>Deine Level</h2></header><ol class="ladder">${L.LEVELS.map((l, i) =>
        i === lv.index
          ? `<li class="cur" aria-current="step"><div><span>Level ${i + 1}</span><b>${l.name}</b><p>${l.line}</p></div>${meImg('')}</li>`
          : `<li class="${i < lv.index ? 'past' : ''}"><span>${i + 1}</span><b>${l.name}</b><span>${i < lv.index ? icon('check') : `ab ${l.visits} Mal`}</span></li>`,
      ).join('')}</ol></section>
      <section class="section"><header><h2>Einstellungen</h2></header><div class="card"><ul class="list">
        <li><button data-do="profile"><span>Profil<small>Name, Alter, Größe</small></span></button></li>
        <li><button data-do="face"><span>Gesicht für die Übungen<small>${S.face?.selfie ? 'Aus deinem Selfie' : S.face?.src ? 'Aus deinem Spiegelfoto' : 'Noch keins'}</small></span></button></li>
        <li><button data-do="key"><span>Claude-Einschätzung<small>${S.key ? 'Eingerichtet' : 'Noch nicht eingerichtet'}</small></span></button></li>
        <li><button data-do="backup"><span>Sicherung erstellen<small>${S.backup ? `Zuletzt am ${date(S.backup)}` : 'Noch keine. Deine Daten liegen nur auf diesem Gerät.'}</small></span></button></li>
        <li><button data-do="restore"><span>Sicherung einspielen<small>Ersetzt den aktuellen Stand</small></span></button></li>
      </ul></div></section>`;
  },
};

/** Legt Schulterlinie und Oberkörperlänge jedes Fotos auf dieselbe Stelle, damit der Vergleich passt. */
function aligned(p) {
  const alt = `Foto vom ${date(p.date)}`;
  if (!p.anchor) return `<img class="cover" decoding="sync" src="${url(p)}" alt="${alt}">`;
  const H = 4 / 3;
  const k = (0.34 * H) / (p.anchor.torso * p.h);
  return `<img decoding="sync" src="${url(p)}" alt="${alt}" style="width:${p.w * k * 100}%;left:${(0.5 - p.anchor.x * p.w * k) * 100}%;top:${((0.3 * H - p.anchor.y * p.h * k) / H) * 100}%">`;
}

function formText(base, cur) {
  if (base === cur) return 'Das ist dein Startwert. Jedes weitere Foto wird damit verglichen.';
  const { v } = L.compareForm(base.metrics, cur.metrics);
  if (Math.abs(v) < L.FORM_NOISE) return 'Noch kein sicherer Unterschied zum Start. Kleine Abweichungen kommen von Pose und Abstand.';
  return v > 0
    ? 'Deine Schultern sind im Verhältnis zur Taille breiter als am Start. Bleibt es beim nächsten Foto dabei, ist das echter Fortschritt.'
    : 'Weniger V-Form als am Start gemessen. Prüf zuerst Pose und Abstand, bevor du daraus etwas ableitest.';
}
/* Vier Kacheln mit Werten der letzten acht Wochen */
const spark = (vals, color, area) => {
  if (vals.length < 2) return '';
  const lo = Math.min(...vals);
  const span = Math.max(...vals) - lo || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * 100},${36 - ((v - lo) / span) * 32}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">${area ? `<polygon points="0,40 ${pts} 100,40" fill="${color}" opacity=".22"/>` : ''}<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
};
function stats() {
  const shots = S.photos.filter((x) => x.metrics);
  const [base, cur] = [shots[0], shots.at(-1)];
  const kg = S.weights.at(-1)?.kg;
  const diff = kg - S.weights[0]?.kg;
  const v = base && L.compareForm(base.metrics, cur.metrics).v;
  const tile = (color, ic, label, value, sub, chart, action) => `<${action ? `button data-do="${action}"` : 'div'} class="stat ${color}"><span><i>${icon(ic)}</i>${label}</span><b>${value}</b><small>${sub}</small>${chart}</${action ? 'button' : 'div'}>`;
  const power = (type, color, ic, stroke) => {
    const c = L.CHALLENGES[type];
    const list = L.attempts(S.sessions, type);
    const last = list.at(-1);
    return tile(color, ic, c.name, last ? (c.each ? last.sets.join(', ') : num(last.total)) : c.start || 'Offen', last ? `am ${shortDate(last.date)}, Ziel ${c.each ? `${c.sets} × ${c.each}` : c.total}` : `Ziel ${c.each ? `${c.sets} × ${c.each}` : c.total}`, spark(list.map((t) => t.share), stroke, true), `attempt" data-arg="${type}`);
  };
  return `<div class="stats">
    ${tile('c2', 'scale', 'Gewicht', kg ? `${num(kg, 1)} kg` : 'Offen', kg ? (diff ? `${diff > 0 ? '+' : '−'}${num(Math.abs(diff), 1)} kg seit Start` : 'Startgewicht') : 'Jetzt eintragen', spark(S.weights.map((x) => x.kg), '#E23D2A'), 'weight')}
    ${tile('c4', 'shape', 'V-Form', cur ? num(cur.metrics.v, 2) : 'Offen', !cur ? 'Braucht ein Foto' : base === cur ? 'Startwert' : Math.abs(v) < L.FORM_NOISE ? 'Wie am Start' : `${pct(v)} seit Start`, spark(shots.map((x) => x.metrics.v), '#EE8A2B', true))}
    ${power('klimmzug', 'c1', 'bars', '#4FBE78')}
    ${power('situp', 'c3', 'bolt', '#2F86EB')}
  </div>${base ? `<p class="note sub">${formText(base, cur)}</p>` : ''}`;
}

function weightChart() {
  const pts = S.weights;
  if (!pts.length) return '';
  const [W, H, pad] = [320, 120, 14];
  const ys = pts.map((p) => p.kg);
  const lo = Math.min(...ys) - 1;
  const hi = Math.max(...ys) + 1;
  const span = Math.max(1, L.daysBetween(pts[0].date, pts.at(-1).date));
  const x = (p) => (pts.length === 1 ? pad : pad + (L.daysBetween(pts[0].date, p.date) / span) * (W - 2 * pad));
  const y = (kg) => 24 + ((hi - kg) / (hi - lo)) * (H - 48);
  const last = pts.at(-1);
  const diff = last.kg - pts[0].kg;
  return `<p class="sub">${pts.length === 1 ? `Start am ${date(last.date)}` : `${diff === 0 ? 'Wie am Start' : `${diff > 0 ? '+' : '−'}${num(Math.abs(diff), 1)} kg seit dem Start`}`}</p>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewichtsverlauf">
    <polyline points="${pts.map((p) => `${x(p)},${y(p.kg)}`).join(' ')}" fill="none" stroke="#E23D2A" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.map((p) => `<circle cx="${x(p)}" cy="${y(p.kg)}" r="${p === last ? 6 : 3}" fill="#E23D2A"/>`).join('')}
    <text x="${pad - 6}" y="${H - 2}">${shortDate(pts[0].date)}</text>${pts.length > 1 ? `<text x="${W - pad + 6}" y="${H - 2}" text-anchor="end">${shortDate(last.date)}</text>` : ''}</svg>`;
}

function render() {
  const v = $('#view');
  const tabs = $('#tabs');
  const install = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone;
  tabs.hidden = install || !S.profile;
  document.body.classList.toggle('dark', tabs.hidden);
  if (install) {
    v.innerHTML = `<h1>Erst auf den Home-Bildschirm.</h1><p class="lead">Dann läuft Level wie eine normale App.</p><ol class="steps"><li>Öffne diesen Link in Safari.</li><li>Tippe auf Teilen. In neueren iOS-Versionen liegt das hinter den drei Punkten.</li><li>Wähle „Zum Home-Bildschirm“ und bestätige.</li><li>Starte Level über das neue Symbol.</li></ol><p class="note">Safari und die installierte App speichern getrennt. So bleiben deine Fotos und Trainings an einem Ort.</p>`;
    return;
  }
  if (!S.profile) return renderStart();
  v.innerHTML = VIEWS[S.tab]();
  const tab = (id, ic, label) => `<button data-do="tab" data-arg="${id}"${S.tab === id ? ' aria-current="page"' : ''}>${icon(ic)}${label}</button>`;
  const done = !!on(today(), 'kraft');
  tabs.innerHTML = `${tab('heute', 'home', 'Heute')}${tab('training', 'dumbbell', 'Training')}<button class="main" data-do="check" aria-pressed="${done}" aria-label="Training heute abhaken">${icon('check')}</button>${tab('boxen', 'bolt', 'Boxen')}${tab('erfolge', 'chart', 'Erfolge')}`;
  paint(v);
}

/* ---------- Start ---------- */

let startShot = null;
function renderStart() {
  const q = new URLSearchParams(location.hash.slice(1));
  const val = (k) => esc(q.get(k) ?? '');
  $('#view').innerHTML = `<h1>2027 fängt heute an.</h1><p class="lead">Hallo ${val('n') || 'du'}. Du startest als Lappen, der Rest liegt an dir.</p>
    <form data-form="start"><label class="field">Name<input name="name" required value="${val('n')}" autocomplete="given-name"></label>
    <div class="fields"><label class="field">Gewicht in kg<input name="kg" required inputmode="decimal" value="${val('kg')}"></label><label class="field">Größe in cm<input name="cm" required inputmode="numeric" value="${val('cm')}"></label><label class="field">Alter<input name="alter" required inputmode="numeric" value="${val('alter')}"></label></div>
    <button type="button" class="photo-pick" data-do="startShot"><i>${icon('camera')}</i><span>Startfoto auswählen</span></button>
    <button class="slide"><i>${icon('arrow')}</i>Als Lappen starten${icon('chevrons')}</button></form>
    <p class="note">Alles bleibt auf diesem Gerät. Es gibt kein Konto und keinen Server.</p>`;
}

/* ---------- Fotos ---------- */

async function toCanvas(src, max, crop) {
  const bmp = src instanceof Blob ? await createImageBitmap(src) : src;
  const [sw, sh] = [bmp.videoWidth ?? bmp.width, bmp.videoHeight ?? bmp.height];
  // Kamera: auf 3:4 beschneiden, damit das Foto dem Sucher entspricht.
  const [cw, ch] = crop ? (sw / sh > 0.75 ? [sh * 0.75, sh] : [sw, sw / 0.75]) : [sw, sh];
  const k = Math.min(1, max / Math.max(cw, ch));
  const c = document.createElement('canvas');
  c.width = Math.round(cw * k);
  c.height = Math.round(ch * k);
  c.getContext('2d').drawImage(bmp, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}

async function measure(photo) {
  const { analyse } = await import('./body.js');
  return analyse(photo instanceof Blob ? await toCanvas(photo, 1600) : photo);
}

async function savePhoto(canvas, day) {
  sheet('<div class="busy" role="status">Messe Schultern und Taille</div>');
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.88));
  let res = null;
  let problem = 'Kein Oberkörper erkannt. Das Foto ist gespeichert, fließt aber nicht in die Messung ein.';
  try {
    res = await measure(canvas);
  } catch (e) {
    console.error(e);
    problem = 'Die Messung hat nicht geklappt. Das Foto ist gespeichert, du kannst es später unter „Alle Fotos“ messen.';
  }
  const photo = { id: crypto.randomUUID(), at: Date.now(), date: day, w: canvas.width, h: canvas.height, blob, cutout: res?.cutout ?? null, metrics: res?.metrics ?? null, anchor: res?.anchor ?? null };
  await save('photos', photo);
  await ensureFace().catch(console.error);
  return { photo, problem: res ? null : problem };
}

function photoDone({ photo, problem }) {
  const base = S.photos.find((p) => p.metrics);
  sheet(`${head('Foto gespeichert')}
    <p style="margin-top:14px">${problem ?? formText(base, photo)}</p>
    <div class="pills"><button class="pill" data-do="tab" data-arg="erfolge">Vergleich ansehen</button></div>`);
}

let shot = null;
function previewShot(canvas, day = today()) {
  shot = canvas;
  sheet(`${head('Foto speichern')}<form data-form="photo"><img src="${canvas.toDataURL('image/jpeg', 0.8)}" alt="Neues Foto" style="display:block;max-height:46dvh;max-width:100%;margin:16px auto 0;border-radius:22px">
    <label class="field">Datum<input type="date" name="date" value="${day}" max="${today()}" required></label>
    <div class="pills two"><button type="button" class="pill ghost" data-do="photo">Neu aufnehmen</button><button class="pill">Speichern</button></div></form>`);
}

async function camera(facing = 'environment') {
  const stream = await navigator.mediaDevices
    .getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } } })
    .catch(() => {
      throw new Error('Kein Zugriff auf die Kamera. Erlaub ihn in den Einstellungen oder wähl ein Foto aus.');
    });
  const ghost = S.photos.at(-1);
  sheet(
    `${head('Foto aufnehmen', ghost ? `<p>Stell dich so hin wie am ${date(ghost.date, { day: 'numeric', month: 'long' })}.</p>` : '')}
    <div class="cam"><video autoplay playsinline muted class="${facing === 'user' ? 'front' : ''}"></video>${ghost ? `<img src="${url(ghost)}" alt="">` : ''}<div class="count" aria-live="assertive"></div></div>
    <div class="cam-row"><button class="round" data-do="camera" data-arg="${facing === 'user' ? 'environment' : 'user'}" aria-label="Kamera wechseln">${icon('flip')}</button><button class="shutter" data-do="shoot" data-arg="0" aria-label="Auslösen"></button><button class="round" data-do="shoot" data-arg="5" aria-label="Mit 5 Sekunden Verzögerung auslösen">${icon('clock')}</button></div>`,
    'full',
    () => stream.getTracks().forEach((t) => t.stop()),
  );
  $('#sheet video').srcObject = stream;
}

/* ---------- Geschafft ---------- */

const doneSheet = (title, text, action = 'close', onClose = null) =>
  sheet(`<div class="done">${meImg('shape')}<div class="content"><h1>${title}</h1><p>${text}</p><div class="pills"><button class="pill lime" data-do="${action}">Fertig</button></div></div></div>`, 'full', onClose);
const levelUp = (lv, onClose = null) => doneSheet(`<small>Level ${lv.index + 1}</small><b>${lv.name}</b>`, `${lv.line} ${L.visits(S.sessions)} von ${GOAL.visits} Besuchen.`, 'close', onClose);

/* ---------- Boxtimer ---------- */

let audio = null;
/** Muss aus einem Tippen heraus laufen, sonst gibt Safari keinen Ton frei. */
function openAudio() {
  // „ambient“ läuft neben der eigenen Musik her, statt sie zu stoppen.
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  audio ??= new AudioContext();
  audio.resume();
}
function closeAudio() {
  audio?.close();
  audio = null;
  if (navigator.audioSession) navigator.audioSession.type = 'auto';
}
function bell(strikes, delay = 0) {
  for (let n = 0; n < strikes; n++)
    for (const [f, vol, len] of [[830, 0.5, 1.8], [1245, 0.3, 1.2], [2090, 0.16, 0.5]]) {
      const at = audio.currentTime + delay + n * 0.34;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(vol, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g).connect(audio.destination);
      o.start(at);
      o.stop(at + len);
    }
}
/** Schlussgong: „playback“ übergeht den Stummschalter und hält dafür kurz die Musik an. */
function finalBell(rounds) {
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  audio.resume();
  for (let i = 0; i < rounds; i++) bell(3, i * 3.5);
}

const BOX_MS = GOAL.boxMinutes * 60e3;
/** boxRun: { ran: Millisekunden bis zum letzten Halt, since: Startzeit oder null, day }. Übersteht einen Neustart der App. */
const boxElapsed = () => S.boxRun.ran + (S.boxRun.since ? Date.now() - S.boxRun.since : 0);

function boxTimer() {
  let wake = null;
  let open = true;
  const lock = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then((w) => (open ? (wake = w) : w.release()), () => {});
  const round = 2 * Math.PI * 46;
  const tick = () => {
    const left = BOX_MS - boxElapsed();
    if (left <= 0) return void boxDone(GOAL.boxMinutes).catch(fail);
    $('#sheet .clock b').innerHTML = [...mmss(Math.ceil(left / 1000))].map((c) => `<i>${c}</i>`).join('');
    $('#sheet .clock circle + circle').style.strokeDashoffset = round * (1 - left / BOX_MS);
    $('#sheet .hint').textContent = audio?.state === 'running' ? 'Der Bildschirm bleibt an. Nicht sperren, sonst kommt der Gong erst beim Entsperren.' : 'Tipp einmal auf den Bildschirm, damit der Gong klingt.';
  };
  sheet(
    `<div class="clock"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="46" stroke-dasharray="${round}"/></svg><div><canvas data-fig="sandsack" data-live aria-hidden="true"></canvas><b role="timer"></b></div></div>
    <p class="hint"></p><div class="pills two"><button class="pill ghost" data-do="boxToggle">${S.boxRun.since ? 'Anhalten' : 'Weiter'}</button><button class="pill lime" data-do="boxStop">Beenden</button></div>`,
    'full',
    () => {
      open = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wakeUp);
      wake?.release();
    },
  );
  const timer = setInterval(tick, 250);
  const wakeUp = () => {
    lock();
    if (document.visibilityState === 'visible') tick();
  };
  document.addEventListener('visibilitychange', wakeUp);
  lock();
  tick();
}

async function boxDone(minutes) {
  const { day } = S.boxRun;
  const full = minutes >= GOAL.boxMinutes;
  // Erst den Stand löschen, damit der nächste Takt nicht noch einmal speichert.
  S.boxRun = null;
  cleanup?.();
  cleanup = null;
  if (audio && full) finalBell(4);
  const before = level().index;
  const old = on(day, 'boxen');
  await save('sessions', { id: old?.id ?? crypto.randomUUID(), at: old?.at ?? Date.now(), type: 'boxen', name: 'Boxen', date: day, minutes: minutes + (old?.minutes ?? 0) });
  await db.set('boxRun', null);
  const now = level();
  if (now.index > before) return levelUp(now, closeAudio);
  doneSheet(full ? `${minutes} Minuten geschafft.` : `${plural(minutes, 'Minute', 'Minuten')} geboxt.`, full ? `Boxen steht für diese Woche. ${L.visits(S.sessions)} von ${GOAL.visits} Besuchen.` : `Fürs Wochenziel zählen ${GOAL.boxMinutes} Minuten an einem Tag.`, 'close', closeAudio);
}

/* ---------- Aktionen ---------- */

/** Ausgeschnittene Gesichter aus dem zuletzt gewählten Foto */
let faces = [];

const A = {
  tab(id) {
    S.tab = id;
    if ($('#sheet').open) closeSheet();
    else render();
    scrollTo(0, 0);
  },
  close: closeSheet,
  /** Hakt das Training für heute ab, ein zweiter Tipp nimmt es zurück. Ohne Namen das nächste im Plan. */
  async check(name) {
    const done = on(today(), 'kraft');
    if (done && (!name || done.name === name)) {
      await unlog(done);
      render();
      return toast('Haken entfernt.');
    }
    if (done) await save('sessions', { ...done, name });
    else await log({ type: 'kraft', name: name ?? nextName(), date: today() }, `${name ?? nextName()} abgehakt.`);
    render();
  },
  month(n) {
    S.month = L.addMonths(S.month ?? today().slice(0, 7), +n);
    render();
  },
  entry(day) {
    S.entry = day;
    const kraft = on(day, 'kraft');
    const box = on(day, 'boxen');
    const names = [...new Set([...S.plan.days.map((d) => d.name), kraft?.name].filter(Boolean))];
    const row = (label, active, arg) => `<li><button data-do="mark" data-arg="${esc(arg)}" aria-pressed="${!!active}">${esc(label)}<i>${active ? icon('check') : ''}</i></button></li>`;
    sheet(`${head(date(day, { weekday: 'long', day: 'numeric', month: 'long' }))}<ul class="marks">${names.map((n) => row(n, kraft?.name === n, n)).join('')}${row(box ? `Boxen, ${plural(box.minutes, 'Minute', 'Minuten')}` : `Boxen, ${GOAL.boxMinutes} Minuten`, box, '')}</ul>`);
  },
  /** Kalendertag umschalten. Leerer Name steht für Boxen. */
  async mark(name) {
    const day = S.entry;
    const old = on(day, name ? 'kraft' : 'boxen');
    const before = level().index;
    if (old && (!name || old.name === name)) await unlog(old);
    else if (old) await save('sessions', { ...old, name });
    else await log(name ? { type: 'kraft', name, date: day } : { type: 'boxen', name: 'Boxen', date: day, minutes: GOAL.boxMinutes });
    if (level().index <= before) A.entry(day);
  },
  exercise(name) {
    const e = S.plan.days.flatMap((d) => d.exercises).find((x) => x.name === name);
    sheet(`${head(esc(name), e.note ? `<p class="sub">${esc(e.note)}</p>` : '')}${fig(full(e), name.length, 'stage', true)}
      <ul class="list" style="margin-top:12px"><li class="line"><span>Ziel</span><span>${target(e)}</span></li><li class="line"><span>Pause</span><span>${restFor(e).join('–')} Sekunden</span></li></ul>${e.repsMin && !e.unit ? `<p class="sub">Schaffst du in allen Sätzen ${e.reps}, nimm beim nächsten Mal mehr Gewicht.</p>` : ''}`);
  },
  attempt(type) {
    const c = L.CHALLENGES[type];
    const last = L.attempts(S.sessions, type).at(-1);
    sheet(`${head(c.name)}<p>${c.each ? `${c.sets} Sätze hintereinander, Ziel sind ${c.each} pro Satz.` : `Verteilt auf ${c.sets} Sätze, Ziel sind zusammen ${c.total}.`}</p><form data-form="attempt" data-type="${type}"><div class="fields sets">${Array.from({ length: c.sets }, (_, i) => `<label class="field">Satz ${i + 1}<input name="s${i}" inputmode="numeric" required value="${last?.sets[i] ?? ''}"></label>`).join('')}</div><label class="field">Datum<input type="date" name="date" value="${today()}" max="${today()}" required></label><div class="pills"><button class="pill">Versuch speichern</button></div></form>`);
  },
  async face() {
    const file = await pickFile('#pick');
    const canvas = await toCanvas(file, 1600);
    sheet('<div class="busy" role="status">Suche Gesichter</div>');
    try {
      const { cutFaces } = await import('./body.js');
      faces = await cutFaces(canvas);
    } catch (e) {
      closeSheet();
      throw e;
    }
    if (faces.length === 1) return A.pickFace(0);
    if (faces.length) return sheet(`${head('Wer bist du?')}<div class="faces">${faces.map((f, i) => `<button data-do="pickFace" data-arg="${i}" aria-label="Person ${i + 1} von links"><img src="${f.src}" alt=""></button>`).join('')}</div>`);
    closeSheet();
    toast('Kein Gesicht erkannt. Nimm ein Foto von vorn, mit Schultern im Bild.');
  },
  async pickFace(i) {
    await setKv('face', { ...faces[i], selfie: true });
    await loadLook();
    sheet(`${head('So siehst du jetzt aus')}${fig('', 0, 'stage', true)}<div class="pills two"><button class="pill ghost" data-do="face">Anderes Foto</button><button class="pill" data-do="close">Passt</button></div>`);
  },
  plan() {
    sheet(`${head('Trainingsplan')}<p>Eine Zeile pro Übung, zum Beispiel „Bankdrücken 4x6-10“. Ein Name mit Doppelpunkt beginnt ein neues Training.</p>
      <form data-form="plan"><label class="field">Dein Plan<textarea name="text" required spellcheck="false">${esc(L.formatPlan(S.plan.days))}</textarea></label><p id="plan-info" class="note" aria-live="polite"></p>
      <div class="pills"><button class="pill">Plan speichern</button></div></form>`);
  },

  async box() {
    openAudio();
    if (!S.boxRun) {
      bell(1);
      S.boxRun = { ran: 0, since: Date.now(), day: today() };
    }
    boxTimer();
    await db.set('boxRun', S.boxRun);
  },
  async boxToggle(_, btn) {
    const r = S.boxRun;
    S.boxRun = { ...r, ran: boxElapsed(), since: r.since ? null : Date.now() };
    btn.textContent = S.boxRun.since ? 'Anhalten' : 'Weiter';
    await db.set('boxRun', S.boxRun);
  },
  async boxStop() {
    const minutes = Math.floor(boxElapsed() / 60e3);
    if (minutes) return boxDone(minutes);
    await setKv('boxRun', null);
    closeSheet();
    closeAudio();
    toast('Unter einer Minute, nichts eingetragen.');
  },
  /** Timer lief ab, während die App geschlossen war. */
  boxLate: () => boxDone(GOAL.boxMinutes),
  async boxDrop() {
    await setKv('boxRun', null);
    closeSheet();
  },
  testBell() {
    openAudio();
    finalBell(1);
    setTimeout(() => S.boxRun || closeAudio(), 3500);
  },

  weight() {
    const last = S.weights.at(-1);
    sheet(`${head('Gewicht')}${weightChart()}<form data-form="weight"><div class="fields"><label class="field">Gewicht in kg<input name="kg" inputmode="decimal" required value="${last ? num(last.kg, 1) : ''}"></label><label class="field">Datum<input type="date" name="date" value="${today()}" max="${today()}" required></label></div><div class="pills"><button class="pill">Speichern</button></div></form>`);
  },

  profile() {
    const p = S.profile;
    sheet(`${head('Profil')}<form data-form="profile"><label class="field">Name<input name="name" required value="${esc(p.name)}"></label><div class="fields"><label class="field">Größe in cm<input name="cm" inputmode="numeric" required value="${p.cm}"></label><label class="field">Alter<input name="alter" inputmode="numeric" required value="${p.alter}"></label></div><div class="pills"><button class="pill">Speichern</button></div></form>`);
  },

  async startShot(_, btn) {
    const file = await pickFile('#pick');
    startShot = await toCanvas(file, 1600);
    btn.innerHTML = `<img src="${startShot.toDataURL('image/jpeg', 0.7)}" alt=""><span>Startfoto ausgewählt. Tippen zum Ändern.</span>`;
  },
  photo() {
    sheet(`${head('Neues Foto')}<p>Gleicher Ort, gleiches Licht, gleicher Abstand. Arme locker, Schultern und Hüfte im Bild. So misst die App am genauesten.${S.photos.length ? ' Dein letztes Foto liegt in der Kamera als Vorlage über dem Bild.' : ''}</p>
      <div class="pills"><button class="pill" data-do="camera">${icon('camera')}Kamera öffnen</button><button class="pill ghost" data-do="library">Aus Fotos auswählen</button></div>`);
  },
  camera,
  async library() {
    const file = await pickFile('#pick');
    previewShot(await toCanvas(file, 1600));
  },
  async shoot(delay) {
    const video = $('#sheet video');
    for (let n = +delay; n > 0; n--) {
      $('#sheet .count').textContent = n;
      await new Promise((ok) => setTimeout(ok, 1000));
      if (!video.isConnected) return;
    }
    if (!video.videoWidth) return toast('Die Kamera startet noch.');
    previewShot(await toCanvas(video, 1600, true));
  },
  shot(id) {
    const p = S.photos.find((x) => x.id === id);
    sheet(`${head(date(p.date))}<img src="${url(p)}" alt="Foto vom ${date(p.date)}" style="display:block;max-height:58dvh;max-width:100%;margin:16px auto 0;border-radius:22px">
      ${p.ai ? `<p style="margin-top:14px;white-space:pre-line">${esc(p.ai)}</p>` : ''}
      <div class="pills">${p.metrics ? '' : `<button class="pill" data-do="remeasure" data-arg="${id}">Foto messen</button>`}<button class="pill ghost" data-do="judge" data-arg="${id}">Claude um Einschätzung bitten</button><button class="pill ghost" data-do="delPhoto" data-arg="${id}">Foto löschen</button></div>`);
  },
  async remeasure(id) {
    const p = S.photos.find((x) => x.id === id);
    sheet('<div class="busy" role="status">Messe Schultern und Taille</div>');
    try {
      const res = await measure(p.blob);
      if (!res) throw new Error('Kein Oberkörper erkannt. Nimm ein Foto, auf dem Schultern und Hüfte zu sehen sind.');
      await save('photos', { ...p, ...res });
      closeSheet();
      toast('Foto gemessen.');
    } catch (e) {
      closeSheet();
      throw e;
    }
  },
  async delPhoto(id) {
    if (!confirm('Foto endgültig löschen?')) return;
    await db.del('photos', id);
    S.photos = S.photos.filter((p) => p.id !== id);
    for (const k of ['blob', 'cutout']) {
      URL.revokeObjectURL(urls.get(id + k));
      urls.delete(id + k);
    }
    closeSheet();
  },

  async judge(id) {
    if (!S.key) return A.key();
    const i = S.photos.findIndex((p) => p.id === id);
    const p = S.photos[i];
    const from = L.addDays(p.date, -28);
    const count = (t) => S.sessions.filter((s) => s.type === t && s.date > from && s.date <= p.date).length;
    const shots = [...new Set([S.photos[0], S.photos[Math.max(0, i - 1)], p])].map((x, n) => ({ label: `${x === p ? 'Aktuelles Foto' : n === 0 ? 'Startfoto' : 'Vorheriges Foto'} vom ${date(x.date)}`, blob: x.blob }));
    const facts = [
      shots.length === 1 ? 'Es gibt bisher nur dieses Foto. Beschreib den Ausgangspunkt.' : 'Vergleiche die Fotos.',
      `${S.profile.alter} Jahre, ${S.profile.cm} cm.`,
      S.weights.length ? `Gewicht: Start ${S.weights[0].kg} kg, zuletzt ${S.weights.at(-1).kg} kg.` : '',
      `In den 4 Wochen vor dem Foto: ${count('kraft')} Krafttrainings, ${count('boxen')} Boxeinheiten am Sandsack.`,
      `Ziele für 2027: Muskelaufbau mit Fokus Brust und Schultern, ${GOAL.visits} Mal ins Gym, ${Object.values(L.CHALLENGES).map((c) => c.title).join(', ')}.`,
    ].join(' ');
    sheet('<div class="busy" role="status">Claude schaut sich deine Fotos an</div>');
    try {
      const { judge } = await import('./ai.js');
      await save('photos', { ...p, ai: await judge(S.key, shots, facts) });
      A.shot(id);
    } catch (e) {
      closeSheet();
      throw e;
    }
  },
  key() {
    sheet(`${head('Claude-Einschätzung')}<p>Die App misst Schultern und Taille selbst, direkt auf dem Handy. Claude beurteilt zusätzlich, was sich sichtbar verändert hat.</p><p style="margin-top:10px">Dafür brauchst du einen API-Schlüssel von platform.claude.com. Beim Tippen auf „Einschätzung“ gehen dein Startfoto, das vorherige und das aktuelle Foto an Anthropic.</p>
      <form data-form="key"><label class="field">API-Schlüssel<input name="key" type="password" autocomplete="off" placeholder="sk-ant-…" ${S.key ? '' : 'required'}></label><div class="pills${S.key ? ' two' : ''}">${S.key ? '<button type="button" class="pill ghost" data-do="delKey">Entfernen</button>' : ''}<button class="pill">Speichern</button></div></form>`);
  },
  async delKey() {
    await setKv('key', null);
    closeSheet();
  },

  async backup() {
    sheet('<div class="busy" role="status">Sicherung wird erstellt</div>');
    const file = new File([await db.exportAll()], `level-sicherung-${today()}.json`, { type: 'application/json' });
    A.shareBackup = async () => {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
      }
      await setKv('backup', today());
      closeSheet();
      toast('Sicherung erstellt.');
    };
    sheet(`${head('Sicherung ist fertig')}<p>${num(file.size / 1e6, 1)} MB mit allen Fotos, Trainings und Werten. Leg sie am besten in iCloud Drive ab.</p><div class="pills"><button class="pill" data-do="shareBackup">Sicherung speichern</button></div>`);
  },
  async restore() {
    const file = await pickFile('#restore');
    if (!confirm('Aktuellen Stand durch die Sicherung ersetzen?')) return;
    await db.importAll(file);
    await loadState();
    await loadLook();
    render();
    toast('Sicherung eingespielt.');
  },
};

const need = (v, what) => {
  const n = parseNum(v);
  if (!n) throw new Error(`${what} stimmt so nicht. Bitte eine Zahl eintragen.`);
  return n;
};

const FORMS = {
  async start(f) {
    const profile = { name: f.name.trim(), cm: need(f.cm, 'Die Größe'), alter: need(f.alter, 'Das Alter') };
    const kg = need(f.kg, 'Das Gewicht');
    if (!startShot && !confirm('Ohne Startfoto loslegen? Du kannst es später nachholen.')) return;
    await save('weights', { date: today(), kg });
    const photo = startShot && (await savePhoto(startShot, today()));
    await setKv('profile', profile);
    startShot = null;
    navigator.storage?.persist?.();
    if ($('#sheet').open) closeSheet();
    else render();
    scrollTo(0, 0);
    toast(photo?.problem ?? 'Willkommen, Lappen. Ab hier gehts nur nach oben.');
  },
  async plan(f) {
    const days = L.parsePlan(f.text);
    if (!days.length) throw new Error('Keine Übung erkannt. Schreib eine pro Zeile, zum Beispiel „Kniebeuge 3x8“.');
    await setKv('plan', { days });
    closeSheet();
    toast('Plan gespeichert.');
  },
  async weight(f) {
    const kg = need(f.kg, 'Das Gewicht');
    await save('weights', { date: f.date, kg });
    closeSheet();
    toast('Gewicht gespeichert.');
  },
  async attempt(f, form) {
    const { type } = form.dataset;
    const c = L.CHALLENGES[type];
    const sets = Array.from({ length: c.sets }, (_, i) => Math.round(parseNum(f[`s${i}`]) ?? NaN));
    if (sets.some(Number.isNaN)) throw new Error('Trag für jeden Satz eine Zahl ein, auch 0 geht.');
    const old = on(f.date, type);
    const row = { id: old?.id ?? crypto.randomUUID(), at: old?.at ?? Date.now(), type, name: c.name, date: f.date, sets };
    await save('sessions', row);
    if (L.attempts([row], type)[0].done) return doneSheet(`${c.title}.`, 'Ziel für 2027 geschafft.');
    closeSheet();
    toast('Versuch gespeichert.');
  },
  async profile(f) {
    await setKv('profile', { name: f.name.trim(), cm: need(f.cm, 'Die Größe'), alter: need(f.alter, 'Das Alter') });
    closeSheet();
  },
  async photo(f) {
    photoDone(await savePhoto(shot, f.date));
    shot = null;
  },
  async key(f) {
    if (f.key) await setKv('key', f.key.trim());
    closeSheet();
    toast('Schlüssel gespeichert.');
  },
};

const run = (fn) => {
  try {
    fn()?.catch?.(fail);
  } catch (e) {
    fail(e);
  }
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (b) run(() => A[b.dataset.do](b.dataset.arg, b));
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  const btn = e.submitter;
  const data = Object.fromEntries(new FormData(form, btn));
  btn.disabled = true;
  run(() => FORMS[form.dataset.form](data, form).finally(() => (btn.disabled = false)));
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.matches('[data-compare]')) return t.parentElement.style.setProperty('--cut', `${t.value}%`);
  if (t.name === 'text' && t.form?.dataset.form === 'plan') {
    const days = L.parsePlan(t.value);
    $('#plan-info').textContent = days.length ? `Erkannt: ${days.map((d) => `${d.name} (${plural(d.exercises.length, 'Übung', 'Übungen')})`).join(', ')}` : '';
  }
});
$('#sheet').addEventListener('cancel', (e) => {
  e.preventDefault();
  if (!S.boxRun) closeSheet();
});
// Nach einem Neustart mitten im Boxen gibt erst das nächste Tippen den Ton wieder frei.
document.addEventListener('pointerdown', () => S.boxRun && audio?.state !== 'running' && openAudio());
// Nach Mitternacht oder nach Tagen im Hintergrund stimmen „heute“ und Wochenziel wieder.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.profile && !$('#sheet').open) render();
});

/** Übernimmt ein Gesicht aus dem Link (#face=…&skin=r,g,b), damit das Foto nicht ins öffentliche Repo muss. */
async function faceFromLink() {
  const q = new URLSearchParams(location.hash.slice(1));
  const src = q.get('face') ?? '';
  const skin = (q.get('skin') ?? '').split(',').map(Number);
  // Landet als Bildquelle im HTML, deshalb nur echte Bilddaten zulassen.
  if (!/^data:image\/(png|webp);base64,[\w+/=]+$/.test(src) || skin.length !== 3 || !skin.every(Number.isFinite)) return;
  await setKv('face', { src, skin, selfie: true });
  q.delete('face');
  q.delete('skin');
  history.replaceState(null, '', `#${q}`);
}

await loadState();
await faceFromLink();
await loadLook();
render();
ensureFace().catch(console.error);
if (S.boxRun && boxElapsed() < BOX_MS) boxTimer();
else if (S.boxRun) sheet(`<h2>Dein Boxtimer ist abgelaufen</h2><p>Die App war geschlossen. Hast du am ${date(S.boxRun.day, { day: 'numeric', month: 'long' })} ${GOAL.boxMinutes} Minuten geboxt?</p><div class="pills two"><button class="pill ghost" data-do="boxDrop">Nein, verwerfen</button><button class="pill" data-do="boxLate">Ja, eintragen</button></div>`);
if (navigator.serviceWorker) {
  // Neue Version sofort zeigen, aber nie mitten in einem Training oder Formular.
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => $('#sheet').open || location.reload());
  navigator.serviceWorker.register('sw.js').catch(console.error);
}
