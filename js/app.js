import * as L from './logic.js';
import * as db from './db.js';

const STARTER = `Ganzkörper A:
Kniebeuge 3x8
Bankdrücken 3x8
Rudern am Kabel 3x10
Schulterdrücken 3x10
Bizepscurls 3x12
Plank 3x45s

Ganzkörper B:
Kreuzheben 3x6
Klimmzüge 3x6
Schrägbankdrücken 3x10
Beinpresse 3x12
Trizepsdrücken 3x12
Seitheben 3x15`;
const PHOTO_EVERY = 14;
const WEIGHT_EVERY = 7;

const ICONS = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  dumbbell: '<path d="M2.5 12H4M20 12h1.5M8 12h8"/><rect x="4" y="7.5" width="4" height="9" rx="1.2"/><rect x="16" y="7.5" width="4" height="9" rx="1.2"/>',
  chart: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1-4 4-6 7.5-6s6.5 2 7.5 6"/>',
  camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  scale: '<rect x="3.5" y="4" width="17" height="16" rx="4"/><path d="M7.5 12a4.6 4.6 0 0 1 9 0zM12 12l1.6-2.6"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  flip: '<path d="M4 10a8 8 0 0 1 14-3l2 2M20 14a8 8 0 0 1-14 3l-2-2M20 4v5h-5M4 20v-5h5"/>',
};
const icon = (n) => `<svg class="i${n === 'play' ? ' fill' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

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

const S = { tab: 'heute', profile: null, goal: null, plan: null, draft: null, key: null, snooze: null, box: null, backup: null, sessions: [], weights: [], photos: [] };
// `at` ordnet mehrere Einträge vom selben Tag, sonst wäre unklar, welches Foto das Startfoto ist.
const byTime = (a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1);
const KV = ['profile', 'goal', 'plan', 'draft', 'key', 'snooze', 'box', 'backup'];

async function loadState() {
  for (const k of KV) S[k] = await db.get(k);
  for (const n of ['sessions', 'weights', 'photos']) S[n] = (await db.all(n)).sort(byTime);
  S.plan ??= { days: L.parsePlan(STARTER), own: false };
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
const level = () => L.levelFor(L.score(S).total);

/** Führt eine Änderung aus und meldet, wie viele XP sie gebracht hat. */
async function earn(change) {
  const before = L.score(S).total;
  await change();
  const after = L.score(S).total;
  const now = L.levelFor(after);
  return { gain: after - before, up: now.index > L.levelFor(before).index ? now : null };
}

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
const reward = ({ gain, up }, text) => (up ? levelUp(up) : toast(gain > 0 ? `${text} +${gain} XP` : text));

/* ---------- Blätter ---------- */

let cleanup = null;
function sheet(html, kind = 'half', onClose = null) {
  const d = $('#sheet');
  cleanup?.();
  cleanup = onClose;
  d.className = kind === 'half' ? 'half paper' : 'full';
  d.innerHTML = kind === 'half' ? html : `<div class="in">${html}</div>`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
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

function moodLine() {
  const today_ = today();
  const kraft = S.sessions.filter((s) => s.type === 'kraft');
  const week = L.weekStats(S.sessions, today_).kraft;
  if (S.draft) return 'Dein Training läuft noch.';
  if (!kraft.length) return 'Erste Einheit, erster Schritt.';
  if (week >= L.WEEK_TOP) return 'Vier Einheiten. Stark, jetzt erholen.';
  if (week >= L.WEEK_GOAL) return 'Wochenziel steht. Noch eine drauf?';
  const pause = L.daysBetween(kraft.at(-1).date, today_);
  if (pause === 0) return 'Heute schon trainiert. Passt.';
  if (pause > 7) return `${pause} Tage Pause. Heute zählt.`;
  return `Noch ${L.WEEK_GOAL - week} bis zum Wochenziel.`;
}

const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
function weekRow() {
  const w = L.weekStats(S.sessions, today());
  const label = (d) => [d.kraft && 'Training', d.boxen && 'Boxen'].filter(Boolean).join(' und ') || 'nichts';
  return `<div class="week">${w.days
    .map(
      (d, i) =>
        `<span class="${[d.kraft && 'kraft', d.boxen && 'boxen', d.date === today() && 'today'].filter(Boolean).join(' ')}"><i role="img" aria-label="${DAYS[i]}: ${label(d)}">${d.kraft || d.boxen ? icon('check') : ''}</i>${DAYS[i]}</span>`,
    )
    .join('')}</div>`;
}

const setCount = (d) => d.exercises.reduce((a, e) => a + e.sets, 0);
const trainingCard = (i, title) => {
  const d = S.plan.days[i];
  return `<article class="card"><h2>${title}</h2><p>${esc(d.name)}</p>
    <div class="meta">${icon('dumbbell')}${plural(d.exercises.length, 'Übung', 'Übungen')}, ${plural(setCount(d), 'Satz', 'Sätze')}</div>${meImg()}
    <button class="go" data-do="start" data-arg="${i}">Training starten<span class="play">${icon('play')}</span></button></article>`;
};
const boxCfg = () => S.box ?? { rounds: 6, work: 180, rest: 60 };
const boxCard = (cls = 'tilt') => `<article class="card ${cls}"><h2>Sandsack</h2>
  <div class="meta">${icon('clock')}${plural(boxCfg().rounds, 'Runde', 'Runden')} zu ${mmss(boxCfg().work)} Minuten</div>
  <button class="go" data-do="box">Boxen starten<span class="play">${icon('play')}</span></button></article>`;

const VIEWS = {
  heute() {
    const lv = level();
    const total = L.score(S).total;
    const w = L.weekStats(S.sessions, today());
    const run = L.streak(S.sessions, today());
    const photoDue = !S.photos.length || L.daysBetween(S.photos.at(-1).date, today()) >= PHOTO_EVERY;
    const weightDue = !S.weights.length || L.daysBetween(S.weights.at(-1).date, today()) >= WEIGHT_EVERY;
    return `<div class="top"><button class="avatar" data-do="tab" data-arg="ich" aria-label="Dein Profil">${me() ? `<img src="${url(me(), 'cutout')}" alt="">` : esc(S.profile.name[0] ?? '')}</button>
        <button class="round" data-do="weight" aria-label="Gewicht eintragen">${icon('scale')}</button>
        <button class="round dark" data-do="photo" aria-label="Foto aufnehmen">${icon('camera')}</button></div>
      <h1>Hey ${esc(S.profile.name)}<b>${moodLine()}</b></h1>
      <button class="level" data-do="tab" data-arg="ich"><span class="row"><span class="name">${lv.name}</span><span>Level ${lv.index + 1}</span></span>
        <span class="bar" style="display:block"><i style="width:${lv.progress * 100}%"></i></span>
        <span class="row"><span>${num(total)} XP</span><span>${lv.next ? `noch ${num(lv.missing)} bis ${lv.next.name}` : 'Höchstes Level'}</span></span></button>
      ${weekRow()}
      <p class="note">${w.kraft} von ${L.WEEK_GOAL} Trainings diese Woche${run > 1 ? `, ${run} Wochen in Folge geschafft` : ''}</p>
      <div class="stack">
        ${
          S.draft
            ? `<article class="card"><h2>${esc(S.draft.name)}</h2><p>Läuft seit ${new Date(S.draft.startedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</p><div class="meta">&nbsp;</div>${meImg()}<button class="go" data-do="resume">Weiter trainieren<span class="play">${icon('play')}</span></button></article>`
            : trainingCard(L.nextDay(S.plan.days, S.sessions), 'Nächstes Training')
        }
        ${boxCard()}
      </div>
      ${
        !S.goal && S.snooze !== today()
          ? `<article class="card plain" style="margin-top:18px"><h2>Dein Ziel für 2027 fehlt noch</h2><p>Leg es mit Claude im Chat fest oder trag es direkt ein. Bis dahin taucht das hier jeden Tag auf.</p><div class="pills two"><button class="pill dark" data-do="goal">Ziel eintragen</button><button class="pill ghost" data-do="snooze">Morgen erinnern</button></div></article>`
          : ''
      }
      ${photoDue ? `<article class="card plain" style="margin-top:12px"><h2>Zeit für ein Foto</h2><p>Alle zwei Wochen reicht. Gleicher Spiegel, gleiches Licht, gleiche Pose.</p><div class="pills"><button class="pill dark" data-do="photo">Foto aufnehmen</button></div></article>` : ''}
      ${weightDue ? `<article class="card plain" style="margin-top:12px"><h2>Einmal wiegen</h2><p>Am besten morgens, vor dem Frühstück.</p><div class="pills"><button class="pill dark" data-do="weight">Gewicht eintragen</button></div></article>` : ''}`;
  },

  training() {
    const next = L.nextDay(S.plan.days, S.sessions);
    const recs = L.records(S.sessions);
    return `<h1>Training</h1>
      ${S.plan.own ? '' : `<article class="card plain" style="margin-top:18px"><h2>Das ist nur ein Startplan</h2><p>Dein eigener Plan fehlt noch. Kopier ihn hier rein, eine Übung pro Zeile.</p><div class="pills"><button class="pill dark" data-do="plan">Meinen Plan eintragen</button></div></article>`}
      <div class="stack">${S.plan.days
        .map(
          (d, i) => `<article class="card"><h2>${esc(d.name)}</h2>${i === next ? '<p>Als Nächstes dran</p>' : ''}
          <ul class="list" style="margin-top:8px">${d.exercises.map((e) => `<li class="line"><span>${esc(e.name)}</span><span>${e.sets} × ${e.reps}${e.unit ? ' Sek.' : ''}</span></li>`).join('')}</ul>
          <button class="go" data-do="start" data-arg="${i}">Training starten<span class="play">${icon('play')}</span></button></article>`,
        )
        .join('')}${boxCard('tilt other')}</div>
      <div class="pills"><button class="pill ghost" data-do="plan">Plan bearbeiten</button></div>
      <section class="section"><header><h2>Verlauf</h2></header>${
        S.sessions.length
          ? `<div class="card plain"><ul class="list">${[...S.sessions]
              .reverse()
              .slice(0, 40)
              .map(
                (s) => `<li><button data-do="session" data-arg="${s.id}"><span>${esc(s.name)}<small>${date(s.date, { weekday: 'long', day: 'numeric', month: 'long' })}</small></span><span>${s.type === 'boxen' ? plural(s.rounds, 'Runde', 'Runden') : `${num(L.volume(s))} kg`}${recs.has(s.id) ? '<small>Bestwert</small>' : ''}</span></button></li>`,
              )
              .join('')}</ul></div>`
          : '<p>Noch keine Einheit. Starte oben dein erstes Training.</p>'
      }</section>`;
  },

  fortschritt() {
    const first = S.photos[0];
    const last = S.photos.at(-1);
    const base = S.photos.find((p) => p.metrics);
    const cur = S.photos.findLast((p) => p.metrics);
    return `<h1>Fortschritt</h1>
      ${
        !first
          ? '<p class="note">Noch kein Foto. Mit dem ersten legst du den Startpunkt fest.</p>'
          : `<div class="compare" style="margin-top:18px"><div class="shot">${aligned(first)}</div>${
              last === first
                ? `<span class="tag l">Start, ${shortDate(first.date)}</span>`
                : `<div class="shot now">${aligned(last)}</div><div class="cutline"></div><span class="tag l">${shortDate(first.date)}</span><span class="tag r">${shortDate(last.date)}</span><input type="range" min="0" max="100" value="50" aria-label="Startfoto und aktuelles Foto vergleichen" data-compare>`
            }</div>`
      }
      ${base ? formFacts(base, cur) : ''}
      <div class="pills"><button class="pill" data-do="photo">${icon('camera')}Foto aufnehmen</button>${last ? `<button class="pill ghost" data-do="judge" data-arg="${last.id}">Claude um Einschätzung bitten</button>` : ''}</div>
      ${last?.ai ? `<article class="card plain" style="margin-top:12px"><h2>Claude zum Foto vom ${shortDate(last.date)}</h2><p style="white-space:pre-line">${esc(last.ai)}</p></article>` : ''}
      ${S.photos.length ? `<section class="section"><header><h2>Alle Fotos</h2></header><div class="strip">${[...S.photos].reverse().map((p) => `<button data-do="shot" data-arg="${p.id}"><img src="${url(p)}" alt="Foto vom ${date(p.date)}">${shortDate(p.date)}</button>`).join('')}</div></section>` : ''}
      <section class="section"><header><h2>Gewicht</h2><button class="link" data-do="weight">Eintragen</button></header>${weightChart()}</section>
      <section class="section"><header><h2>Trainings pro Woche</h2></header><div class="card plain">${weekBars()}</div></section>`;
  },

  ich() {
    const { total, parts } = L.score(S);
    const lv = L.levelFor(total);
    const p = S.profile;
    const rows = { kraft: 'Trainings', wochen: 'Wochenziele', boxen: 'Boxen', rekorde: 'Bestwerte', fotos: 'Fotos', form: 'Sichtbare Veränderung', gewicht: 'Wiegen', ziel: 'Ziel festgelegt' };
    return `<h1>${esc(p.name)}</h1><p class="note">${num(p.alter)} Jahre, ${num(p.cm / 100, 2)} m, ${S.weights.length ? `${num(S.weights.at(-1).kg, 1)} kg` : 'noch kein Gewicht'}</p>
      <section class="section" style="margin-top:20px"><ol class="ladder">${L.LEVELS.map((x, i) =>
        i === lv.index
          ? `<li class="cur" aria-current="step"><div><span>Level ${i + 1}</span><b>${x.name}</b><p>${x.line}</p></div>${meImg('')}</li>`
          : `<li class="${i > lv.index ? 'open' : ''}"><span>${i + 1}</span><b>${x.name}</b><span>${i < lv.index ? icon('check') : `${num(x.xp)} XP`}</span></li>`,
      ).join('')}</ol></section>
      <section class="section"><header><h2>Deine ${num(total)} XP</h2></header><div class="card plain"><ul class="list">${Object.entries(rows)
        .map(([k, label]) => `<li class="line"><span>${label}<small>${XP_RULES[k]}</small></span><span>${num(parts[k])}</span></li>`)
        .join('')}</ul></div></section>
      <section class="section"><header><h2>Ziel</h2><button class="link" data-do="goal">${S.goal ? 'Ändern' : 'Eintragen'}</button></header><div class="card plain">${
        S.goal ? `<h2>${esc(S.goal.text)}</h2><p>${S.goal.kg ? `Zielgewicht ${num(S.goal.kg, 1)} kg, ` : ''}bis ${date(S.goal.until)}</p>` : '<p style="margin:0">Noch offen. Die Startseite erinnert dich jeden Tag daran.</p>'
      }</div></section>
      <section class="section"><header><h2>Einstellungen</h2></header><div class="card plain"><ul class="list">
        <li><button data-do="profile"><span>Profil<small>Name, Alter, Größe</small></span></button></li>
        <li><button data-do="key"><span>Claude-Einschätzung<small>${S.key ? 'Eingerichtet' : 'Noch nicht eingerichtet'}</small></span></button></li>
        <li><button data-do="backup"><span>Sicherung erstellen<small>${S.backup ? `Zuletzt am ${date(S.backup)}` : 'Noch keine. Deine Daten liegen nur auf diesem Gerät.'}</small></span></button></li>
        <li><button data-do="restore"><span>Sicherung einspielen<small>Ersetzt den aktuellen Stand</small></span></button></li>
      </ul></div></section>`;
  },
};

const XP_RULES = {
  kraft: `${L.XP.kraft} pro Trainingstag`,
  wochen: `${L.XP.woche3} ab ${L.WEEK_GOAL} Trainings, ${L.XP.woche3 + L.XP.woche4} ab ${L.WEEK_TOP}`,
  boxen: `${L.XP.boxen} pro Boxtag`,
  rekorde: `${L.XP.rekord} pro Einheit mit Bestwert`,
  fotos: `${L.XP.foto} pro Woche mit Foto`,
  form: `${L.XP.form} je ${num(L.FORM_NOISE * 100)} % mehr V-Form, bestätigt durch zwei Fotos`,
  gewicht: `${L.XP.gewicht} pro Woche`,
  ziel: `${L.XP.ziel} einmalig`,
};

/** Legt Schulterlinie und Oberkörperlänge jedes Fotos auf dieselbe Stelle, damit der Vergleich passt. */
function aligned(p) {
  const alt = `Foto vom ${date(p.date)}`;
  if (!p.anchor) return `<img class="cover" src="${url(p)}" alt="${alt}">`;
  const H = 4 / 3;
  const k = (0.34 * H) / (p.anchor.torso * p.h);
  return `<img src="${url(p)}" alt="${alt}" style="width:${p.w * k * 100}%;left:${(0.5 - p.anchor.x * p.w * k) * 100}%;top:${((0.3 * H - p.anchor.y * p.h * k) / H) * 100}%">`;
}

function formText(base, cur) {
  if (base === cur) return 'Das ist dein Startwert. Jedes weitere Foto wird damit verglichen.';
  const { v } = L.compareForm(base.metrics, cur.metrics);
  if (Math.abs(v) < L.FORM_NOISE) return 'Noch kein sicherer Unterschied zum Start. Kleine Abweichungen kommen von Pose und Abstand.';
  return v > 0
    ? 'Deine Schultern sind im Verhältnis zur Taille breiter als am Start. Bestätigt das nächste Foto das, gibt es Bonus-XP.'
    : 'Weniger V-Form als am Start gemessen. Prüf zuerst Pose und Abstand, bevor du daraus etwas ableitest.';
}
function formFacts(base, cur) {
  const d = L.compareForm(base.metrics, cur.metrics);
  const cell = (label, k, hi) => `<div class="fact${hi ? ' hi' : ''}"><span>${label}</span><b>${base === cur ? num(cur.metrics[k], 2) : Math.abs(d[k]) < L.FORM_NOISE ? 'gleich' : pct(d[k])}</b></div>`;
  return `<div class="facts">${cell('V-Form', 'v', true)}${cell('Schultern', 'schulter')}${cell('Taille', 'taille')}</div><p class="note">${formText(base, cur)}</p>`;
}

function weightChart() {
  const pts = S.weights;
  if (!pts.length) return '<p>Noch kein Gewicht eingetragen.</p>';
  const [W, H, pad] = [320, 120, 14];
  const goal = S.goal?.kg;
  const ys = pts.map((p) => p.kg).concat(goal ?? []);
  const lo = Math.min(...ys) - 1;
  const hi = Math.max(...ys) + 1;
  const span = Math.max(1, L.daysBetween(pts[0].date, pts.at(-1).date));
  const x = (p) => (pts.length === 1 ? pad : pad + (L.daysBetween(pts[0].date, p.date) / span) * (W - 2 * pad));
  const y = (kg) => 24 + ((hi - kg) / (hi - lo)) * (H - 48);
  const last = pts.at(-1);
  const diff = last.kg - pts[0].kg;
  return `<div class="card plain"><h2>${num(last.kg, 1)} kg</h2><p>${pts.length === 1 ? `Start am ${date(last.date)}` : `${diff === 0 ? 'Wie am Start' : `${diff > 0 ? '+' : '−'}${num(Math.abs(diff), 1)} kg seit dem Start`}`}</p>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewichtsverlauf">
    ${goal ? `<line x1="0" x2="${W}" y1="${y(goal)}" y2="${y(goal)}" stroke="#6A5A50" stroke-width="2" stroke-dasharray="2 6"/><text x="${W}" y="${y(goal) - 6}" text-anchor="end">Ziel ${num(goal, 1)}</text>` : ''}
    <polyline points="${pts.map((p) => `${x(p)},${y(p.kg)}`).join(' ')}" fill="none" stroke="#D95F39" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.map((p) => `<circle cx="${x(p)}" cy="${y(p.kg)}" r="${p === last ? 6 : 3}" fill="#D95F39"/>`).join('')}
    <text x="${pad - 6}" y="${H - 2}">${shortDate(pts[0].date)}</text>${pts.length > 1 ? `<text x="${W - pad + 6}" y="${H - 2}" text-anchor="end">${shortDate(last.date)}</text>` : ''}</svg></div>`;
}

function weekBars() {
  const start = L.weekOf(today());
  return `<div class="bars">${Array.from({ length: 8 }, (_, i) => {
    const w = L.addDays(start, (i - 7) * 7);
    const n = L.weekStats(S.sessions, w).kraft;
    return `<div class="${n >= L.WEEK_GOAL ? 'hit' : ''}"><span>${n || ''}</span><i style="height:${Math.min(n, 5) * 16}px"></i><span>${date(w, { day: 'numeric', month: 'numeric' })}</span></div>`;
  }).join('')}</div><p style="font-size:15px">Orange heißt: Wochenziel mit ${L.WEEK_GOAL} Trainings erreicht.</p>`;
}

function render() {
  const v = $('#view');
  const tabs = $('#tabs');
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  tabs.hidden = !S.profile;
  if (ios && !navigator.standalone) {
    tabs.hidden = true;
    v.className = 'start';
    v.innerHTML = `<h1>Level<b>Erst auf den Home-Bildschirm, dann loslegen.</b></h1><div class="paper"><ol class="steps"><li>Öffne diesen Link in Safari.</li><li>Tippe auf Teilen. In neueren iOS-Versionen liegt das hinter den drei Punkten.</li><li>Wähle „Zum Home-Bildschirm“ und bestätige.</li><li>Starte Level über das neue Symbol.</li></ol></div><p class="note">Warum: Safari und die installierte App speichern getrennt. So bleiben deine Fotos und Trainings an einem Ort.</p>`;
    return;
  }
  if (!S.profile) return renderStart();
  v.className = '';
  v.innerHTML = VIEWS[S.tab]();
  tabs.innerHTML = [['heute', 'home', 'Heute'], ['training', 'dumbbell', 'Training'], ['fortschritt', 'chart', 'Fortschritt'], ['ich', 'person', 'Ich']]
    .map(([id, ic, label]) => `<button data-do="tab" data-arg="${id}" aria-label="${label}"${S.tab === id ? ' aria-current="page"' : ''}>${icon(ic)}</button>`)
    .join('');
}

/* ---------- Start ---------- */

let startShot = null;
function renderStart() {
  const q = new URLSearchParams(location.hash.slice(1));
  const val = (k) => esc(q.get(k) ?? '');
  $('#view').className = 'start';
  $('#view').innerHTML = `<h1>Hey ${val('n') || 'du'}<b>2027 fängt heute an.</b></h1>
    <form class="paper" data-form="start"><label class="field">Name<input name="name" required value="${val('n')}" autocomplete="given-name"></label>
    <div class="fields"><label class="field">Gewicht in kg<input name="kg" required inputmode="decimal" value="${val('kg')}"></label><label class="field">Größe in cm<input name="cm" required inputmode="numeric" value="${val('cm')}"></label><label class="field">Alter<input name="alter" required inputmode="numeric" value="${val('alter')}"></label></div>
    <button type="button" class="photo-pick" data-do="startShot"><i>${icon('camera')}</i><span>Startfoto auswählen</span></button>
    <div class="pills"><button class="pill dark">Als Lappen starten</button></div></form>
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
  return { photo, result: await earn(() => save('photos', photo)), problem: res ? null : problem };
}

function photoDone({ photo, result, problem }) {
  if (result.up) return levelUp(result.up);
  const base = S.photos.find((p) => p.metrics);
  sheet(`${head('Foto gespeichert', result.gain ? `<p>+${result.gain} XP</p>` : '')}
    <p style="margin-top:14px">${problem ?? formText(base, photo)}</p>
    <div class="pills"><button class="pill dark" data-do="tab" data-arg="fortschritt">Vergleich ansehen</button></div>`);
}

let shot = null;
function previewShot(canvas, day = today()) {
  shot = canvas;
  sheet(`${head('Foto speichern')}<form data-form="photo"><img src="${canvas.toDataURL('image/jpeg', 0.8)}" alt="Neues Foto" style="display:block;max-height:46dvh;max-width:100%;margin:16px auto 0;border-radius:22px">
    <label class="field">Datum<input type="date" name="date" value="${day}" max="${today()}" required></label>
    <div class="pills two"><button type="button" class="pill ghost" data-do="photo">Neu aufnehmen</button><button class="pill dark">Speichern</button></div></form>`);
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

/* ---------- Workout ---------- */

const saveDraft = () => db.set('draft', S.draft);

function workout() {
  const d = S.draft;
  const setRow = (ex, i, s, k) => `<div class="set" data-ex="${i}" data-set="${k}"><span>${k + 1}</span>
    <label><input inputmode="decimal" data-f="kg" value="${s.kg === null ? '' : String(s.kg).replace('.', ',')}" placeholder="0" aria-label="Gewicht in kg, Satz ${k + 1}"><span>kg</span></label>
    <label><input inputmode="numeric" data-f="reps" value="${s.reps ?? ''}" aria-label="${ex.unit ? 'Sekunden' : 'Wiederholungen'}, Satz ${k + 1}"><span>${ex.unit ? 'Sek.' : 'Wdh.'}</span></label>
    <button class="tick" data-do="tick" aria-pressed="${s.done}" aria-label="Satz ${k + 1} erledigt">${icon('check')}</button></div>`;
  const lastText = (ex) => {
    const l = L.lastSets(S.sessions, ex.name);
    return l ? `Zuletzt ${l.map((s) => `${s.kg ? `${num(s.kg, 2)} kg × ` : ''}${s.reps}${ex.unit ? ' Sek.' : ''}`).join(', ')}` : 'Zum ersten Mal dabei';
  };
  const timer = setInterval(() => {
    const el = $('#sheet .rest');
    if (el && d.lastTick) el.textContent = `Pause ${mmss((Date.now() - d.lastTick) / 1000)}`;
  }, 500);
  sheet(
    `${head(esc(d.name))}
    ${d.exercises.map((ex, i) => `<section class="ex"><h2>${esc(ex.name)}</h2><p class="last">${lastText(ex)}</p>${ex.sets.map((s, k) => setRow(ex, i, s, k)).join('')}<button class="link" data-do="addSet" data-arg="${i}">Satz hinzufügen</button></section>`).join('')}
    <button class="link" style="align-self:center;margin-top:8px" data-do="discard">Training verwerfen</button>
    <div class="dock"><span class="rest">${d.lastTick ? 'Pause' : 'Los gehts'}</span><button class="pill" data-do="finish">Training beenden</button></div>`,
    'full',
    () => clearInterval(timer),
  );
}

const hero = () => (me() ? `<img class="hero" src="${url(me(), 'cutout')}" alt="">` : '');
const upBlock = (up) => `<div class="up"><p>Level ${up.index + 1}</p><b>${up.name}</b><p style="margin:10px 0 18px">${up.line}</p></div>`;

function levelUp(up) {
  sheet(`<div class="done">${hero()}<div class="content">${upBlock(up)}<button class="pill" data-do="close">Weiter</button></div></div>`, 'full');
}

function sessionDone(s, { gain, up }) {
  const recs = L.records(S.sessions).get(s.id) ?? [];
  const fact = (label, value, hi) => `<div class="fact${hi ? ' hi' : ''}"><span>${label}</span><b>${value}</b></div>`;
  sheet(
    `<div class="done">${hero()}<div class="content">${up ? upBlock(up) : `<h1 style="margin-bottom:16px">${esc(s.name)}<b>Geschafft.</b></h1>`}
    <div class="facts">${s.type === 'kraft' ? fact('Volumen', `${num(L.volume(s))} kg`) + fact('Wiederholungen', num(L.reps(s)), true) : fact('Runden', num(s.rounds)) + fact('Am Sack', `${num(s.minutes, 1)} min`, true)}
    ${s.type === 'kraft' ? fact('Dauer', `${num(s.minutes)} min`) : ''}${fact('Verdient', `${gain} XP`)}</div>
    ${recs.length ? `<p class="note"><strong>Neuer Bestwert:</strong> ${recs.map(esc).join(', ')}</p>` : ''}
    <div class="pills"><button class="pill" data-do="close">Fertig</button></div></div></div>`,
    'full',
  );
}

/* ---------- Boxen ---------- */

async function saveBox(cfg, rounds) {
  const s = { id: crypto.randomUUID(), at: Date.now(), type: 'boxen', name: 'Sandsack', date: today(), rounds, minutes: (rounds * cfg.work) / 60 };
  sessionDone(s, await earn(() => save('sessions', s)));
}

let audio;
function bell(times) {
  for (let n = 0; n < times; n++)
    for (const [f, vol, len] of [[830, 0.5, 1.6], [1245, 0.3, 1.1], [2090, 0.16, 0.5]]) {
      const at = audio.currentTime + n * 0.32;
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

let box = null;
function boxRun(cfg) {
  audio ??= new AudioContext();
  audio.resume();
  let wake = null;
  const lock = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then((w) => (box ? (wake = w) : w.release()), () => {});
  // `offset` sind die gelaufenen Sekunden bis zum letzten Halt, der Vorlauf beginnt bei -10.
  box = { cfg, offset: -10, since: Date.now(), phase: 'bereit' };
  const b = box;
  const now = () => b.offset + (b.since ? (Date.now() - b.since) / 1000 : 0);
  b.state = () => L.boxPhase(cfg, now());
  b.toggle = () => {
    b.offset = now();
    b.since = b.since ? null : Date.now();
  };
  const LABEL = { bereit: 'Handschuhe an', runde: 'Runde', pause: 'Pause' };
  const tick = () => {
    const st = b.state();
    if (st.phase !== b.phase) {
      b.phase = st.phase;
      bell(st.phase === 'runde' ? 1 : st.phase === 'pause' ? 2 : 3);
    }
    if (st.phase === 'ende') return void saveBox(cfg, cfg.rounds).catch(fail);
    $('#sheet').classList.toggle('pause', st.phase === 'pause');
    $('#sheet .clock b').textContent = mmss(Math.ceil(st.left));
    $('#sheet .clock span').textContent = st.phase === 'runde' ? `Runde ${st.round} von ${cfg.rounds}` : LABEL[st.phase];
    document.querySelectorAll('#sheet .dots i').forEach((el, i) => el.classList.toggle('on', i < L.boxDone(st)));
  };
  const timer = setInterval(tick, 200);
  document.addEventListener('visibilitychange', lock);
  sheet(
    `<div class="clock" aria-live="off"><span></span><b></b><div class="dots">${'<i></i>'.repeat(cfg.rounds)}</div></div>
    <div class="pills two"><button class="pill ghost" data-do="boxToggle">Anhalten</button><button class="pill" data-do="boxStop">Beenden</button></div>`,
    'full',
    () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', lock);
      box = null;
      wake?.release();
    },
  );
  lock();
  tick();
}

/* ---------- Aktionen ---------- */

const A = {
  tab(id) {
    S.tab = id;
    if ($('#sheet').open) closeSheet();
    else render();
    scrollTo(0, 0);
  },
  close: closeSheet,
  async snooze() {
    await setKv('snooze', today());
    render();
  },

  start(i) {
    if (S.draft && !confirm(`„${S.draft.name}“ läuft noch. Verwerfen und neu starten?`)) return workout();
    const day = S.plan.days[i];
    S.draft = {
      name: day.name,
      startedAt: Date.now(),
      lastTick: null,
      exercises: day.exercises.map((e) => {
        const last = L.lastSets(S.sessions, e.name);
        return {
          name: e.name,
          unit: e.unit,
          sets: Array.from({ length: e.sets }, (_, k) => {
            const l = last && (last[k] ?? last.at(-1));
            return { kg: l ? l.kg : e.kg, reps: l ? l.reps : e.reps, done: false };
          }),
        };
      }),
    };
    workout();
    return saveDraft();
  },
  resume: workout,
  tick(_, btn) {
    const row = btn.closest('.set');
    const s = S.draft.exercises[row.dataset.ex].sets[row.dataset.set];
    if (!s.done && !s.reps) return toast('Trag zuerst die Wiederholungen ein.');
    s.done = !s.done;
    if (s.done) S.draft.lastTick = Date.now();
    btn.setAttribute('aria-pressed', s.done);
    return saveDraft();
  },
  addSet(i) {
    const { sets } = S.draft.exercises[i];
    sets.push({ ...sets.at(-1), done: false });
    const y = $('#sheet').scrollTop;
    workout();
    $('#sheet').scrollTop = y;
    return saveDraft();
  },
  async discard() {
    if (!confirm('Training verwerfen? Die abgehakten Sätze gehen verloren.')) return;
    await setKv('draft', null);
    closeSheet();
  },
  async finish() {
    const d = S.draft;
    const exercises = d.exercises
      .map((e) => ({ name: e.name, unit: e.unit, sets: e.sets.filter((s) => s.done).map((s) => ({ kg: s.kg ?? 0, reps: s.reps })) }))
      .filter((e) => e.sets.length);
    if (!exercises.length) return toast('Hak zuerst mindestens einen Satz ab.');
    const s = { id: crypto.randomUUID(), at: d.startedAt, type: 'kraft', name: d.name, date: L.toDay(new Date(d.startedAt)), minutes: Math.max(1, Math.round((d.lastTick - d.startedAt) / 6e4)), exercises };
    const result = await earn(() => save('sessions', s));
    await setKv('draft', null);
    sessionDone(s, result);
  },
  session(id) {
    const s = S.sessions.find((x) => x.id === id);
    sheet(`${head(esc(s.name))}<form data-form="session" data-id="${id}">
      ${s.type === 'kraft' ? `<ul class="list" style="margin-top:10px">${s.exercises.map((e) => `<li class="line"><span>${esc(e.name)}<small>${e.sets.map((x) => `${x.kg ? `${num(x.kg, 2)} kg × ` : ''}${x.reps}${e.unit ? ' Sek.' : ''}`).join(', ')}</small></span></li>`).join('')}</ul>` : `<p style="margin-top:10px">${plural(s.rounds, 'Runde', 'Runden')}, ${num(s.minutes, 1)} Minuten am Sack</p>`}
      <label class="field">Datum<input type="date" name="date" value="${s.date}" max="${today()}" required></label>
      <div class="pills two"><button type="button" class="pill ghost" data-do="delSession" data-arg="${id}">Löschen</button><button class="pill dark">Speichern</button></div></form>`);
  },
  async delSession(id) {
    if (!confirm('Einheit löschen? Die XP dafür entfallen.')) return;
    await db.del('sessions', id);
    S.sessions = S.sessions.filter((s) => s.id !== id);
    closeSheet();
  },
  plan() {
    sheet(`${head('Trainingsplan')}<p>Eine Zeile pro Übung, zum Beispiel „Bankdrücken 3x8 60“. Ein Name mit Doppelpunkt beginnt ein neues Training.</p>
      <form data-form="plan"><label class="field">Dein Plan<textarea name="text" required spellcheck="false">${esc(S.plan.own ? L.formatPlan(S.plan.days) : '')}</textarea></label><p id="plan-info" class="note" aria-live="polite"></p>
      <div class="pills"><button class="pill dark">Plan speichern</button></div></form>`);
  },

  box() {
    const c = boxCfg();
    sheet(`${head('Sandsack')}<form data-form="box"><div class="fields"><label class="field">Runden<input name="rounds" inputmode="numeric" required value="${c.rounds}"></label><label class="field">Minuten je Runde<input name="work" inputmode="decimal" required value="${num(c.work / 60, 2)}"></label><label class="field">Pause in Sekunden<input name="rest" inputmode="numeric" required value="${c.rest}"></label></div>
      <p class="note">Der Gong kommt über den Lautsprecher. Ist das iPhone stumm geschaltet, bleibt er still.</p>
      <div class="pills"><button class="pill dark" name="mode" value="run">Uhr starten</button><button class="pill ghost" name="mode" value="log">Ohne Uhr eintragen</button></div></form>`);
  },
  boxToggle(_, btn) {
    box.toggle();
    btn.textContent = box.since ? 'Anhalten' : 'Weiter';
  },
  boxStop() {
    const n = L.boxDone(box.state());
    if (n) return saveBox(box.cfg, n);
    closeSheet();
    toast('Keine volle Runde, nichts eingetragen.');
  },

  weight() {
    const last = S.weights.at(-1);
    sheet(`${head('Gewicht eintragen')}<form data-form="weight"><div class="fields"><label class="field">Gewicht in kg<input name="kg" inputmode="decimal" required value="${last ? num(last.kg, 1) : ''}"></label><label class="field">Datum<input type="date" name="date" value="${today()}" max="${today()}" required></label></div><div class="pills"><button class="pill dark">Speichern</button></div></form>`);
  },

  goal() {
    const g = S.goal;
    sheet(`${head('Dein Ziel')}<form data-form="goal"><label class="field">Was willst du erreichen?<textarea class="short" name="text" required>${esc(g?.text ?? '')}</textarea></label><div class="fields"><label class="field">Zielgewicht in kg<input name="kg" inputmode="decimal" placeholder="freiwillig" value="${g?.kg ? num(g.kg, 1) : ''}"></label><label class="field">Bis wann<input type="date" name="until" required value="${g?.until ?? '2027-12-31'}"></label></div><div class="pills"><button class="pill dark">Ziel speichern</button></div></form>`);
  },
  profile() {
    const p = S.profile;
    sheet(`${head('Profil')}<form data-form="profile"><label class="field">Name<input name="name" required value="${esc(p.name)}"></label><div class="fields"><label class="field">Größe in cm<input name="cm" inputmode="numeric" required value="${p.cm}"></label><label class="field">Alter<input name="alter" inputmode="numeric" required value="${p.alter}"></label></div><div class="pills"><button class="pill dark">Speichern</button></div></form>`);
  },

  async startShot(_, btn) {
    const file = await pickFile('#pick');
    startShot = await toCanvas(file, 1600);
    btn.innerHTML = `<img src="${startShot.toDataURL('image/jpeg', 0.7)}" alt=""><span>Startfoto ausgewählt. Tippen zum Ändern.</span>`;
  },
  photo() {
    sheet(`${head('Neues Foto')}<p>Gleicher Ort, gleiches Licht, gleicher Abstand. Arme locker, Schultern und Hüfte im Bild. So misst die App am genauesten.${S.photos.length ? ' Dein letztes Foto liegt in der Kamera als Vorlage über dem Bild.' : ''}</p>
      <div class="pills"><button class="pill dark" data-do="camera">${icon('camera')}Kamera öffnen</button><button class="pill ghost" data-do="library">Aus Fotos auswählen</button></div>`);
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
      <div class="pills">${p.metrics ? '' : `<button class="pill dark" data-do="remeasure" data-arg="${id}">Foto messen</button>`}<button class="pill ghost" data-do="judge" data-arg="${id}">Claude um Einschätzung bitten</button><button class="pill ghost" data-do="delPhoto" data-arg="${id}">Foto löschen</button></div>`);
  },
  async remeasure(id) {
    const p = S.photos.find((x) => x.id === id);
    sheet('<div class="busy" role="status">Messe Schultern und Taille</div>');
    try {
      const res = await measure(p.blob);
      if (!res) throw new Error('Kein Oberkörper erkannt. Nimm ein Foto, auf dem Schultern und Hüfte zu sehen sind.');
      const result = await earn(() => save('photos', { ...p, ...res }));
      closeSheet();
      reward(result, 'Foto gemessen.');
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
      S.goal ? `Ziel: ${S.goal.text}` : 'Ziel noch nicht festgelegt.',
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
      <form data-form="key"><label class="field">API-Schlüssel<input name="key" type="password" autocomplete="off" placeholder="sk-ant-…" ${S.key ? '' : 'required'}></label><div class="pills${S.key ? ' two' : ''}">${S.key ? '<button type="button" class="pill ghost" data-do="delKey">Entfernen</button>' : ''}<button class="pill dark">Speichern</button></div></form>`);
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
    sheet(`${head('Sicherung ist fertig')}<p>${num(file.size / 1e6, 1)} MB mit allen Fotos, Trainings und Werten. Leg sie am besten in iCloud Drive ab.</p><div class="pills"><button class="pill dark" data-do="shareBackup">Sicherung speichern</button></div>`);
  },
  async restore() {
    const file = await pickFile('#restore');
    if (!confirm('Aktuellen Stand durch die Sicherung ersetzen?')) return;
    await db.importAll(file);
    await loadState();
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
    await setKv('plan', { days, own: true });
    closeSheet();
    toast('Plan gespeichert.');
  },
  async weight(f) {
    const kg = need(f.kg, 'Das Gewicht');
    const r = await earn(() => save('weights', { date: f.date, kg }));
    closeSheet();
    reward(r, 'Gewicht gespeichert.');
  },
  async goal(f) {
    const r = await earn(() => setKv('goal', { text: f.text.trim(), kg: parseNum(f.kg), until: f.until }));
    closeSheet();
    reward(r, 'Ziel gespeichert.');
  },
  async profile(f) {
    await setKv('profile', { name: f.name.trim(), cm: need(f.cm, 'Die Größe'), alter: need(f.alter, 'Das Alter') });
    closeSheet();
  },
  async session(f, form) {
    await save('sessions', { ...S.sessions.find((s) => s.id === form.dataset.id), date: f.date });
    closeSheet();
  },
  async box(f) {
    const cfg = { rounds: Math.min(30, Math.round(need(f.rounds, 'Die Rundenzahl'))), work: Math.round(need(f.work, 'Die Rundenlänge') * 60), rest: Math.round(need(f.rest, 'Die Pause')) };
    if (f.mode === 'run') boxRun(cfg);
    await setKv('box', cfg);
    if (f.mode === 'log') await saveBox(cfg, cfg.rounds);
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
    return;
  }
  const row = t.closest('.set');
  if (!row) return;
  const { sets } = S.draft.exercises[row.dataset.ex];
  const k = +row.dataset.set;
  const f = t.dataset.f;
  const old = sets[k][f];
  sets[k][f] = parseNum(t.value);
  // Gewicht gilt auch für die folgenden offenen Sätze, solange sie noch denselben Wert hatten.
  if (f === 'kg')
    for (let j = k + 1; j < sets.length && !sets[j].done && sets[j].kg === old; j++) {
      sets[j].kg = sets[k].kg;
      row.parentElement.querySelector(`[data-set="${j}"] [data-f=kg]`).value = t.value;
    }
  saveDraft().catch(fail);
});
$('#sheet').addEventListener('cancel', (e) => {
  e.preventDefault();
  if (!box) closeSheet();
});
// Nach Mitternacht oder nach Tagen im Hintergrund stimmen „heute“ und Wochenziel wieder.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.profile && !$('#sheet').open) render();
});

await loadState();
render();
navigator.serviceWorker?.register('sw.js').catch(console.error);
