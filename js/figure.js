// Zeichnet Übungen als bewegte Figur. Raster 100 × 100, Boden bei y = 92. Der Kopf ist das ausgeschnittene Foto.

const LEN = { torso: 25, upper: 13.5, fore: 13, thigh: 19, shin: 19 };
const INK = '#141414';
const SHORTS = '#2B2C31';
const LIME = '#D9F45C';
const STEEL = '#A4ABB3';
const GROUND = 92;

const rad = (d) => (d * Math.PI) / 180;
const add = (a, x, y) => [a[0] + x, a[1] + y];
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
/** Punkt in Entfernung `l` unter Winkel `deg`, 0 = senkrecht nach oben, positiv = nach rechts. */
const polar = (p, deg, l) => [p[0] + Math.sin(rad(deg)) * l, p[1] - Math.cos(rad(deg)) * l];

/** Zwei-Knochen-Gelenk: Mittelgelenk zwischen a und b. Liegt b zu weit weg, wird die Strecke gestreckt. */
function joint(a, b, l1, l2, side) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const raw = Math.hypot(dx, dy) || 0.01;
  const d = Math.min(raw, (l1 + l2) * 0.998);
  const [ux, uy] = [dx / raw, dy / raw];
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * side;
  return { mid: [a[0] + ux * along - uy * off, a[1] + uy * along + ux * off], end: [a[0] + ux * d, a[1] + uy * d] };
}

/* ---------- Übungen ----------
   Jede Übung liefert für t (0 = Start, 1 = Ende der Bewegung) eine Haltung. Seitenansicht blickt nach rechts.
   tor: Neigung des Rumpfs, hand/foot: Zielpunkte, elbow/knee: Beugerichtung, still: Phase für das Standbild. */

const front = (o) => ({ view: 'front', hip: [50, 51], foot: [6.5, 89], elbow: 1, knee: -1, ...o });
const side = (o) => ({ view: 'side', hip: [48, 51], tor: 2, foot: [48, 89], elbow: 1, knee: -1, ...o });
const seated = { hip: [50, 64], kneeAt: [9, 72], foot: [9.5, 89], prop: [] };
const line = (foot, a) => ({ hip: [foot[0] + 38 * Math.cos(rad(a)), foot[1] - 38 * Math.sin(rad(a))], tor: 90 - a, foot });

export const POSES = {
  kniebeuge: { still: 0.85, z: 0.94, at: (t) => { const p = side({ hip: mix([47, 51], [37, 68], t), tor: mix(4, 38, t), foot: [50, 89] }); const s = polar(p.hip, p.tor, 25); return { ...p, hand: add(s, 5, 0), elbow: 1, prop: [['disc', add(s, -4, -2), 10]] }; } },
  kreuzheben: { still: 0.25, z: 0.94, at: (t) => { const hand = mix([55, 79], [52, 52], t); return side({ hip: mix([35, 66], [48, 51], t), tor: mix(60, 2, t), foot: [50, 89], hand, prop: [['disc', hand, 11]] }); } },
  rumaenisch: { still: 0.2, z: 0.94, at: (t) => { const hand = mix([56, 74], [52, 52], t); return side({ hip: mix([33, 55], [48, 51], t), tor: mix(72, 2, t), foot: [48, 89], hand, prop: [['disc', hand, 10]] }); } },
  rudernVor: { still: 0.8, at: (t) => { const hand = mix([60, 68], [50, 53], t); return side({ hip: [37, 55], tor: 62, foot: [46, 89], hand, elbow: 1, prop: [['disc', hand, 9]] }); } },
  rudernKabel: { still: 0.8, at: (t) => { const hand = mix([68, 58], [49, 62], t); return side({ hip: [34, 73], tor: mix(16, -6, t), foot: [69, 75], hand, elbow: 1, prop: [['bench', [22, 80], [48, 80]], ['cable', [97, 60], hand], ['wall', 73, 62, 86], ['grip', hand]] }); } },
  bank: { still: 0.5, at: (t) => { const hand = mix([38, 48], [35, 36], t); return side({ hip: [59, 61], tor: -90, foot: [77, 89], hand, elbow: 1, prop: [['bench', [16, 68], [64, 68]], ['disc', hand, 10]] }); } },
  schraegbank: { still: 0.6, at: (t) => { const hand = mix([46, 45], [47, 31], t); return side({ hip: [52, 71], tor: -48, foot: [74, 89], hand, elbow: 1, prop: [['bench', [29, 57], [50, 77]], ['bench', [47, 78], [62, 78]], ['bell', hand, 0]] }); } },
  liegestuetz: { still: 0.3, at: (t) => side({ ...line([14, 87], mix(21, 7, t)), hand: [72, 90], elbow: 1, toes: true }) },
  plank: { still: 0, at: (t) => { const p = line([13, 87], 11 + t * 0.8); const s = polar(p.hip, p.tor, 25); return side({ ...p, elbowAt: add(s, 0, 13.2), hand: add(s, 12, 14), toes: true }); } },
  rudernMaschine: { still: 0.8, at: (t) => { const hand = mix([67, 45], [50, 50], t); return side({ hip: [38, 64], tor: mix(8, 0, t), foot: [62, 89], hand, elbow: 1, prop: [['bench', [28, 72], [48, 72]], ['wall', 49, 38, 54], ['rod', [76, 90], hand], ['grip', hand]] }); } },
  crunchKabel: { still: 0.75, at: (t) => { const p = { hip: [45, 71], tor: mix(8, 74, t) }; const hand = polar(polar(p.hip, p.tor, 33), p.tor + 90, 6); return side({ ...p, kneeAt: [52, 88], foot: [33, 89], toeAt: [27, 91], hand, elbow: 1, prop: [['cable', [74, -4], hand], ['grip', hand]] }); } },
  crunch: { still: 0.9, at: (t) => { const p = { hip: [50, 85], tor: mix(-84, -38, t) }; const s = polar(p.hip, p.tor, 25); return side({ ...p, foot: [75, 89], hand: add(polar(s, p.tor, 9), 5, 4), elbow: 1, prop: [['mat']] }); } },
  beinheben: { still: 0.9, z: 0.86, at: (t) => side({ hip: [46, 50], tor: 0, foot: mix([47, 88], [82, 42], t), hand: [46, -1], elbow: 1, prop: [['bar', [30, -2], [62, -2]]] }) },
  beinpresse: { still: 0.5, at: (t) => { const foot = mix([57, 60], [64, 50], t); return side({ hip: [38, 76], tor: -42, foot, hand: [46, 77], elbow: 1, soles: 50, prop: [['bench', [17, 56], [35, 80]], ['bench', [32, 82], [46, 82]], ['sled', foot]] }); } },
  beinstrecker: { still: 0.9, at: (t) => side({ hip: [38, 62], tor: -8, kneeAt: [57, 62], foot: polar([57, 62], mix(178, 96, t), 19), hand: [40, 66], elbow: 1, prop: [['bench', [24, 69], [54, 69]], ['bench', [30, 38], [32, 66]], ['roll', polar([57, 62], mix(170, 90, t), 17)]] }) },
  beinbeuger: { still: 0.8, at: (t) => side({ hip: [38, 62], tor: -8, kneeAt: [57, 62], foot: polar([57, 62], mix(100, 200, t), 19), hand: [40, 66], elbow: 1, prop: [['bench', [24, 69], [54, 69]], ['bench', [30, 38], [32, 66]], ['roll', polar([57, 62], mix(106, 206, t), 18)]] }) },
  ausfall: { still: 0.9, at: (t) => { const hip = mix([48, 55], [48, 67], t); const s = polar(hip, 3, 25); return side({ hip, tor: 3, foot: [66, 89], foot2: [26, 86], hand: add(s, 1, 26), prop: [['bell', add(s, 1, 27), 0]] }); } },
  huefte: { still: 0.95, at: (t) => { const a = mix(-52, -88, t); const hip = polar([27, 60], a + 180, 25); return side({ hip, tor: a, foot: [72, 89], hand: add(hip, 1, -7), elbow: 1, prop: [['bench', [12, 67], [32, 67]], ['disc', add(hip, 1, -8), 9]] }); } },
  rueckenstrecker: { still: 0.2, at: (t) => side({ hip: [44, 55], tor: mix(125, 48, t), foot: [20, 84], hand: polar([44, 55], mix(125, 48, t), 14), elbow: -1, prop: [['bench', [46, 62], [40, 70]], ['roll', [22, 80]]] }) },
  waden: { still: 1, z: 0.92, at: (t) => side({ hip: [46, mix(51, 45, t)], tor: 1, foot: [46, mix(89, 83, t)], hand: [49, mix(51, 45, t)], toeAt: [54, 91], prop: [['bell', [49, mix(52, 46, t)], 0]] }) },
  trizeps: { still: 0.9, at: (t) => { const hand = mix([61, 34], [58, 51], t); return side({ hip: [44, 51], tor: 7, foot: [45, 89], hand, elbow: 1, prop: [['cable', [66, -4], hand], ['grip', hand]] }); } },
  facepull: { still: 0.8, at: (t) => { const hand = mix([73, 22], [58, 19], t); return side({ hip: [44, 51], tor: mix(3, -5, t), foot: [46, 89], hand, elbow: 1, prop: [['cable', [104, 18], hand], ['grip', hand]] }); } },
  sandsack: { still: 0.95, z: 0.98, at: (t) => side({ hip: [38, 53], tor: mix(6, 14, t), foot: [48, 89], foot2: [26, 88], hand: mix([54, 27], [71, 27], t), hand2: mix([58, 30], [52, 27], t), elbow: 1, gloves: true, prop: [['bag', mix(0, 3, Math.max(0, t * 3 - 2))]] }) },
  laufen: { still: 0.9, at: (t) => side({ hip: [47, 50], tor: 9, foot: mix([32, 84], [66, 78], t), foot2: mix([64, 78], [30, 82], t), hand: mix([60, 38], [42, 44], t), hand2: mix([42, 44], [60, 38], t), elbow: 1 }) },

  schulterdruecken: { still: 0.75, focus: [1.1, 26], at: (t) => front({ hand: mix([18, 21], [12.5, 0], t), prop: [['bells', 0]] }) },
  trizepsUeber: { still: 0.8, focus: [1.15, 26], at: (t) => front({ hand: mix([4, 12], [4, 0], t), prop: [['bellOne', 90]] }) },
  seitheben: { still: 0.95, focus: [1.04, 42], at: (t) => front({ hand: mix([13, 51], [38, 27], t), elbow: -1, prop: [['bells', 0]] }) },
  frontheben: { still: 0.95, at: (t) => side({ hand: mix([52, 52], [75, 28], t), prop: [['bell', mix([52, 52], [75, 28], t), 90]] }) },
  curls: { still: 0.8, focus: [1.45, 34], at: (t) => front({ hand: mix([15, 53], [13.5, 31], t), elbowAt: [15, 41.5], prop: [['bells', 0]] }) },
  hammer: { still: 0.8, focus: [1.45, 34], at: (t) => front({ hand: mix([15, 53], [13.5, 31], t), elbowAt: [15, 41.5], prop: [['bells', 90]] }) },
  langhantelcurls: { still: 0.75, focus: [1.25, 36], at: (t) => front({ hand: mix([12, 53], [10.5, 32], t), elbowAt: [14.6, 41.5], prop: [['barFront', 27]] }) },
  schultern: { still: 0.9, focus: [1.3, 38], at: (t) => front({ lift: mix(0, 3.5, t), hand: [14, mix(54.6, 51.2, t)], elbow: -1, prop: [['bells', 90]] }) },
  klimmzug: { still: 0.85, focus: [1.12, 36], at: (t) => front({ hip: [50, mix(56, 40, t)], foot: [5, mix(92, 74, t)], hand: [17, 2], pointed: true, prop: [['bar', [18, 0], [82, 0]]] }) },
  latzug: { still: 0.35, focus: [1.2, 42], at: (t) => front({ ...seated, hand: mix([21, 14], [18, 32], t), prop: [['cable', [50, -10], [50, mix(13, 31, t)]], ['barLat', 24], ['seat']] }) },
  dips: { still: 0.6, focus: [1, 50], at: (t) => front({ hip: [50, mix(52, 64, t)], foot: [4, mix(82, 90, t)], hand: [15.5, 53], elbow: -1, pointed: true, prop: [['posts', 15.5, 54]] }) },
  fliegende: { still: 0.5, focus: [1.25, 38], at: (t) => front({ hand: mix([35, 31], [4, 39], t), elbow: -1, prop: [['cables']] }) },
  reverseFly: { still: 0.9, focus: [1.1, 46], at: (t) => front({ ...seated, hand: mix([8, 36], [37, 32], t), elbow: -1, prop: [['seat'], ['grips']] }) },
  abduktion: { still: 0.9, focus: [1.1, 54], at: (t) => front({ ...seated, kneeAt: [mix(5, 16, t), 72], foot: [mix(5, 15, t), 89], hand: [mix(9, 14, t), 63], elbow: -1, prop: [['seat']] }) },
  pose: { still: 1, focus: [1.35, 32], at: (t) => front({ hand: mix([26, 20], [17, 13], t) }) },
};

/* Reihenfolge zählt: Spezielles vor Allgemeinem. Namen werden klein und ohne Umlaute verglichen. */
const NAMES = [
  [/box|sandsack|schattenbox/, 'sandsack'],
  [/lauf|jog|crosstrainer|stepper|cardio|sprint|fahrrad|ergometer/, 'laufen'],
  [/hip ?thrust|glute ?bridge|beckenheb|hueftheb|bruecke/, 'huefte'],
  [/hyperext|rueckenstreck|back ?ext/, 'rueckenstrecker'],
  [/rumaen|romanian|\brdl\b|gestreckt|good ?morning/, 'rumaenisch'],
  [/kreuzheb|deadlift|kettlebell ?swing/, 'kreuzheben'],
  [/abdukt|addukt/, 'abduktion'],
  [/beinpress|leg ?press/, 'beinpresse'],
  [/beinstreck|leg ?ext/, 'beinstrecker'],
  [/bein(beug|curl)|leg ?curl|hamstring/, 'beinbeuger'],
  [/ausfall|lunge|split ?squat|bulgar|step ?up/, 'ausfall'],
  [/waden|calf/, 'waden'],
  [/kniebeug|squat|hackensch/, 'kniebeuge'],
  [/beinheb|knieheb|leg ?raise|knee ?raise|toes ?to/, 'beinheben'],
  [/plank|unterarmstuetz|stuetz halten/, 'plank'],
  [/(kabel|cable|maschine|machine).*(crunch|bauch)|(crunch|bauch).*(kabel|cable|maschine|machine)/, 'crunchKabel'],
  [/crunch|sit ?-?up|bauch|russian|twist|\babs?\b|ab ?wheel/, 'crunch'],
  [/ueber ?kopf.*triz|triz.*ueber ?kopf|french|skull|stirndr|overhead (tri|ext)/, 'trizepsUeber'],
  [/dips?\b|barrenstuetz/, 'dips'],
  [/triz|tricep|push ?-?down|kick ?back/, 'trizeps'],
  [/face ?-?pull/, 'facepull'],
  [/reverse|hintere schulter|rear ?delt/, 'reverseFly'],
  [/seitheb|lateral|side ?raise/, 'seitheben'],
  [/frontheb|front ?raise/, 'frontheben'],
  [/shrug|schulterheb|nacken/, 'schultern'],
  [/fliegend|butterfly|\bfl(y|ies|ys)\b|flys|kabelzug.*brust|brust.*kabel|cross ?over|crossover|pec ?deck/, 'fliegende'],
  [/schraegbank|incline|schraeg/, 'schraegbank'],
  [/liegestuetz|push ?-?up/, 'liegestuetz'],
  [/schulterdr|military|overhead|ueber ?kopf|shoulder ?press|arnold|schulterpress/, 'schulterdruecken'],
  [/bankdr|bench|brustpress|chest ?press|kurzhanteldruecken|floor ?press|brust/, 'bank'],
  [/klimmz|pull ?-?up|chin ?-?up/, 'klimmzug'],
  [/lat ?-?(zug|pull|zieh)|latziehen|lat ?pulldown|\blat\b/, 'latzug'],
  [/(rud|row).*(maschine|machine)|(maschine|machine).*(rud|row)/, 'rudernMaschine'],
  [/(vorgebeugt|langhantel|kurzhantel|einarmig|t-?bar|pendlay|bent).*(rud|row)|(rud|row).*(vorgebeugt|langhantel|kurzhantel|einarmig|t-?bar)/, 'rudernVor'],
  [/ruder|\brow/, 'rudernKabel'],
  [/hammer/, 'hammer'],
  [/(sz|langhantel|barbell|preacher|scott).*(curl|bizeps)|(curl|bizeps).*(sz|langhantel)/, 'langhantelcurls'],
  [/curl|bizeps|bicep/, 'curls'],
];
/** Grundübungen brauchen längere Pausen als Isolationsübungen. */
const COMPOUND = new Set(['kniebeuge', 'kreuzheben', 'rumaenisch', 'rudernVor', 'rudernKabel', 'rudernMaschine', 'bank', 'schraegbank', 'liegestuetz', 'beinpresse', 'ausfall', 'huefte', 'schulterdruecken', 'klimmzug', 'latzug', 'dips']);
export const isCompound = (key) => COMPOUND.has(key);

export function poseFor(name) {
  const n = name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  return NAMES.find(([re]) => re.test(n))?.[1] ?? 'pose';
}

/* ---------- Zeichnen ---------- */

/** Mischt eine Farbe [r,g,b] mit Schwarz (k < 0) oder Weiß (k > 0). */
const tone = (c, k) => `rgb(${c.map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)).join(' ')})`;

function limb(ctx, a, b, ra, rm, rb, c) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.01;
  const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  const [nx, ny] = [-uy, ux];
  const at = (k, r) => [a[0] + ux * d * k + nx * r, a[1] + uy * d * k + ny * r];
  const lit = nx + ny > 0 ? -1 : 1;
  const w = Math.max(ra, rm, rb);
  const g = ctx.createLinearGradient(...at(0.4, w * lit), ...at(0.4, -w * lit));
  g.addColorStop(0, tone(c, 0.14));
  g.addColorStop(0.45, tone(c, 0));
  g.addColorStop(1, tone(c, -0.26));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(...at(0, ra));
  ctx.bezierCurveTo(...at(0.25, rm * 1.12), ...at(0.55, rm * 1.05), ...at(1, rb));
  ctx.arc(b[0], b[1], rb, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
  ctx.bezierCurveTo(...at(0.55, -rm * 1.05), ...at(0.25, -rm * 1.12), ...at(0, -ra));
  ctx.arc(a[0], a[1], ra, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true);
  ctx.fill();
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dark = (c) => c.map((v) => v * 0.78);

function arm(ctx, s, e, h, skin, glove) {
  limb(ctx, s, e, 4.5, 4.3, 3, skin);
  limb(ctx, e, h, 3.1, 3.5, 2, skin);
  ctx.fillStyle = glove ? LIME : tone(skin, 0.04);
  ctx.beginPath();
  ctx.arc(h[0], h[1], glove ? 5 : 2.7, 0, 7);
  ctx.fill();
}

function leg(ctx, h, k, f, skin, toe) {
  limb(ctx, k, f, 4, 4.5, 2.3, skin);
  limb(ctx, h, k, 6.6, 6.3, 4.1, skin);
  // Hose bis kurz übers Knie, mit Streifen in Akzentfarbe
  const end = mix(h, k, 0.62);
  limb(ctx, h, end, 7.1, 6.9, 5.7, hex(SHORTS));
  // Schuh
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(...f);
  ctx.lineTo(...toe);
  ctx.stroke();
  ctx.strokeStyle = LIME;
  ctx.lineWidth = 1.3;
  const n = Math.hypot(toe[0] - f[0], toe[1] - f[1]) || 1;
  const [px, py] = [(-(toe[1] - f[1]) / n) * 2.1, ((toe[0] - f[0]) / n) * 2.1];
  const s = px + py < 0 ? -1 : 1;
  ctx.beginPath();
  ctx.moveTo(f[0] + px * s, f[1] + py * s);
  ctx.lineTo(toe[0] + px * s, toe[1] + py * s);
  ctx.stroke();
  ctx.restore();
}

/** Glatter geschlossener Umriss durch Punkte. */
function blob(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const m = mix(p, q, 0.5);
    if (i === 0) ctx.moveTo(...mix(pts.at(-1), p, 0.5));
    ctx.quadraticCurveTo(...p, ...m);
  });
  ctx.closePath();
}

function torsoSide(ctx, hip, tor, skin) {
  ctx.save();
  ctx.translate(...hip);
  ctx.rotate(rad(tor));
  // x nach vorn, y negativ zur Schulter
  limb(ctx, [0, -25], [0.6, -31], 3.2, 3.1, 2.9, skin);
  const g = ctx.createLinearGradient(7, 0, -7, 0);
  g.addColorStop(0, '#34353A');
  g.addColorStop(0.5, INK);
  g.addColorStop(1, '#050505');
  ctx.fillStyle = g;
  blob(ctx, [[5.4, 2], [5, -8], [6.6, -16], [7, -23], [2.6, -28.4], [-3.6, -28.4], [-6.6, -22], [-5.6, -13], [-4.6, -7], [-6.6, 0], [-4, 5], [3, 5]]);
  ctx.fill();
  ctx.fillStyle = LIME;
  ctx.fillRect(-5.6, -3.4, 10.6, 1.4);
  ctx.restore();
}

function torsoFront(ctx, hip, sh, skin) {
  const cx = hip[0];
  limb(ctx, [cx, sh], [cx, sh - 6], 3.8, 3.4, 3.2, skin);
  ctx.fillStyle = tone(skin, -0.06);
  blob(ctx, [[cx - 3, sh - 5], [cx + 3, sh - 5], [cx + 11, sh - 0.6], [cx + 11, sh + 5], [cx - 11, sh + 5], [cx - 11, sh - 0.6]]);
  ctx.fill();
  const g = ctx.createLinearGradient(cx - 10, 0, cx + 10, 0);
  g.addColorStop(0, '#34353A');
  g.addColorStop(0.45, INK);
  g.addColorStop(1, '#050505');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx - 6.6, sh - 2.8);
  ctx.quadraticCurveTo(cx - 5.4, sh + 5, cx, sh + 5.4);
  ctx.quadraticCurveTo(cx + 5.4, sh + 5, cx + 6.6, sh - 2.8);
  ctx.lineTo(cx + 9, sh - 1.8);
  ctx.quadraticCurveTo(cx + 8.4, sh + 4, cx + 11.4, sh + 7);
  ctx.quadraticCurveTo(cx + 9.8, sh + 15, cx + 8.4, sh + 20);
  ctx.lineTo(cx + 8.6, hip[1] + 3);
  ctx.lineTo(cx - 8.6, hip[1] + 3);
  ctx.lineTo(cx - 8.4, sh + 20);
  ctx.quadraticCurveTo(cx - 9.8, sh + 15, cx - 11.4, sh + 7);
  ctx.quadraticCurveTo(cx - 8.4, sh + 4, cx - 9, sh - 1.8);
  ctx.closePath();
  ctx.fill();
  // Brust und Mitte nur angedeutet
  ctx.strokeStyle = 'rgb(255 255 255 / .13)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(cx - 8, sh + 8.6);
  ctx.quadraticCurveTo(cx - 4, sh + 11.6, cx, sh + 9.6);
  ctx.quadraticCurveTo(cx + 4, sh + 11.6, cx + 8, sh + 8.6);
  ctx.moveTo(cx, sh + 10);
  ctx.lineTo(cx, sh + 20);
  ctx.stroke();
  ctx.fillStyle = SHORTS;
  blob(ctx, [[cx - 8.6, hip[1] - 2.4], [cx + 8.6, hip[1] - 2.4], [cx + 9.6, hip[1] + 5], [cx + 3, hip[1] + 8], [cx - 3, hip[1] + 8], [cx - 9.6, hip[1] + 5]]);
  ctx.fill();
  ctx.fillStyle = LIME;
  ctx.fillRect(cx - 8.4, hip[1] - 2.6, 16.8, 1.4);
}

/** Kopf mit dem Kinn auf `p`. `head` ist ein aufrecht zugeschnittenes Bild, ohne Foto ein schlichter Platzhalter. */
function drawHead(ctx, p, deg, head, skin) {
  const h = 19;
  ctx.save();
  ctx.translate(...p);
  ctx.rotate(rad(deg));
  if (head) {
    const w = (h * head.width) / head.height;
    ctx.drawImage(head, -w / 2, -h, w, h);
  } else {
    ctx.fillStyle = tone(skin, 0);
    ctx.beginPath();
    ctx.ellipse(0, -8, 6.2, 8, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#3B2A20';
    ctx.beginPath();
    ctx.ellipse(0, -11.4, 6.6, 6, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
}

const stroke = (ctx, a, b, w, c) => {
  ctx.strokeStyle = c;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.stroke();
};
const box = (ctx, x, y, w, h, r, c) => {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
};
function bell(ctx, p, deg) {
  ctx.save();
  ctx.translate(...p);
  ctx.rotate(rad(deg));
  stroke(ctx, [-4, 0], [4, 0], 1.5, STEEL);
  for (const s of [-1, 1]) {
    box(ctx, s * 5.2 - 1.6, -3.9, 3.2, 7.8, 1.1, INK);
    box(ctx, s * 7.8 - 0.9, -2.7, 1.8, 5.4, 0.8, LIME);
  }
  ctx.restore();
}
function plates(ctx, y, half) {
  stroke(ctx, [50 - half - 8, y], [50 + half + 8, y], 1.5, STEEL);
  for (const s of [-1, 1]) {
    box(ctx, 50 + s * half - 1.5, y - 9, 3, 18, 1.2, INK);
    box(ctx, 50 + s * (half + 3.6) - 1.1, y - 6, 2.2, 12, 1, LIME);
  }
}

/* Geräte. `back` liegt hinter der Figur, `top` davor. h ist die Handposition [Abstand zur Mitte, y] in der Frontansicht. */
const PROPS = {
  back: {
    bench: (ctx, a, b) => { stroke(ctx, a, b, 5, INK); if (Math.abs(a[1] - b[1]) < 1) for (const x of [a[0] + 4, b[0] - 4]) stroke(ctx, [x, a[1] + 3], [x, GROUND - 1], 1.8, STEEL); },
    mat: (ctx) => box(ctx, 12, 90, 78, 3, 1.5, INK),
    bar: (ctx, a, b) => stroke(ctx, a, b, 2.4, INK),
    cable: (ctx, a, b) => stroke(ctx, a, b, 0.8, '#6B7078'),
    cables: (ctx, h) => { stroke(ctx, [4, 4], [50 - h[0], h[1]], 0.8, '#6B7078'); stroke(ctx, [96, 4], [50 + h[0], h[1]], 0.8, '#6B7078'); },
    rod: (ctx, a, b) => stroke(ctx, a, b, 2.2, STEEL),
    wall: (ctx, x, y0, y1) => stroke(ctx, [x, y0], [x, y1], 3, INK),
    seat: (ctx) => { box(ctx, 38, 68, 24, 5, 2, INK); stroke(ctx, [50, 73], [50, 91], 2.4, STEEL); },
    posts: (ctx, dx, y) => { for (const s of [-1, 1]) stroke(ctx, [50 + s * dx, y + 2], [50 + s * dx, 91], 2.2, STEEL); },
    sled: (ctx, f) => { ctx.save(); ctx.translate(f[0] + 4, f[1] - 3.4); ctx.rotate(rad(50)); box(ctx, -1, -13, 4, 26, 1.5, INK); box(ctx, 4, -8, 3, 16, 1, LIME); ctx.restore(); },
    bag: (ctx, dx) => { stroke(ctx, [87 - dx, 0], [87 + dx * 0.4, 14], 1, '#6B7078'); ctx.save(); ctx.translate(87, 0); ctx.rotate(rad(-dx * 1.6)); box(ctx, -10, 13, 20, 52, 6, INK); box(ctx, -10, 24, 20, 4, 0, LIME); ctx.restore(); },
  },
  top: {
    disc: (ctx, p, r) => { for (const [k, c] of [[1, INK], [0.72, '#2D2E33'], [0.4, LIME], [0.16, INK]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(p[0], p[1], r * k, 0, 7); ctx.fill(); } },
    bell: (ctx, p, deg) => bell(ctx, p, deg),
    bells: (ctx, deg, h) => { bell(ctx, [50 - h[0], h[1]], deg); bell(ctx, [50 + h[0], h[1]], deg); },
    bellOne: (ctx, deg, h) => bell(ctx, [50, h[1] - 3], deg),
    barFront: (ctx, half, h) => plates(ctx, h[1], half),
    barLat: (ctx, half, h) => stroke(ctx, [50 - half, h[1] - 1], [50 + half, h[1] - 1], 2, INK),
    grip: (ctx, p) => stroke(ctx, add(p, 0, -3), add(p, 0, 3), 2, INK),
    grips: (ctx, h) => { for (const s of [-1, 1]) stroke(ctx, [50 + s * h[0], h[1] - 3.4], [50 + s * h[0], h[1] + 3.4], 2.2, INK); },
    roll: (ctx, p) => { ctx.fillStyle = LIME; ctx.beginPath(); ctx.arc(p[0], p[1], 3.4, 0, 7); ctx.fill(); },
    posts: (ctx, dx, y) => { for (const s of [-1, 1]) box(ctx, 50 + s * dx - 3.6, y - 1, 7.2, 3, 1.5, INK); },
  },
};
const props = (ctx, layer, p) => {
  for (const [kind, ...args] of p.prop ?? []) PROPS[layer][kind]?.(ctx, ...args, ...(p.view === 'front' && !Array.isArray(args[0]) ? [p.hand] : []));
};

/** Zeichnet `key` in Phase t auf das ganze Canvas. `skin` ist [r, g, b], `zoom` > 1 rückt für kleine Bilder an Kopf und Oberkörper heran. */
export function draw(canvas, key, t, { head = null, skin = [214, 164, 132] } = {}, zoom = 1) {
  const ctx = canvas.getContext('2d');
  const def = POSES[key];
  const p = def.at(t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const k = Math.min(canvas.width, canvas.height) / 100;
  // focus: [Vergrößerung, Bildmitte y] für Oberkörperübungen, z verkleinert die ganze Szene auf dem Boden.
  const near = zoom > 1 && !def.focus;
  const z = near ? zoom : (def.focus?.[0] ?? def.z ?? 1);
  ctx.setTransform(k * z, 0, 0, k * z, canvas.width / 2 - 50 * k * z, def.focus ? canvas.height / 2 - def.focus[1] * k * z : canvas.height - 100 * k + GROUND * k * (1 - z));
  if (near) {
    const [x, y] = mix(polar(p.hip, p.tor ?? 0, LEN.torso + 11), [50, 52], 0.42);
    ctx.setTransform(k * z, 0, 0, k * z, canvas.width / 2 - x * k * z, canvas.height / 2 - y * k * z);
  }
  ctx.fillStyle = 'rgb(0 0 0 / .1)';
  ctx.beginPath();
  ctx.ellipse(50, GROUND, 34, 2.4, 0, 0, 7);
  ctx.fill();
  props(ctx, 'back', p);

  if (p.view === 'front') {
    const sh = p.hip[1] - LEN.torso - (p.lift ?? 0);
    const legs = [-1, 1].map((s) => {
      const h = [50 + s * 4.6, p.hip[1] + 2];
      const f = [50 + s * p.foot[0], p.foot[1]];
      const j = p.kneeAt ? { mid: [50 + s * p.kneeAt[0], p.kneeAt[1]], end: f } : joint(h, f, 18.1, 18.1, s * p.knee);
      return { h, k: j.mid, f: j.end, toe: p.pointed ? add(j.end, s * 0.6, 4) : add(j.end, s * 2.4, 1.4) };
    });
    legs.forEach((l) => leg(ctx, l.h, l.k, l.f, skin, l.toe));
    torsoFront(ctx, p.hip, sh, skin);
    drawHead(ctx, [50, sh - 2.2], 0, head, skin);
    for (const s of [-1, 1]) {
      const a = [50 + s * 11.4, sh + 2.4];
      const to = [50 + s * p.hand[0], p.hand[1]];
      const j = p.elbowAt ? { mid: [50 + s * p.elbowAt[0], p.elbowAt[1]], end: to } : joint(a, to, LEN.upper, LEN.fore, s * p.elbow);
      arm(ctx, a, j.mid, j.end, skin, p.gloves);
    }
  } else {
    const s = polar(p.hip, p.tor, LEN.torso - 2);
    const toeOf = (f) => (p.toeAt ? p.toeAt : p.soles !== undefined ? polar(f, p.soles - 45, 6.5) : p.toes ? add(f, 1.4, 3.4) : add(f, 7, 1.6));
    const legTo = (f, c) => {
      const j = p.kneeAt ? { mid: p.kneeAt, end: f } : joint(p.hip, f, LEN.thigh, LEN.shin, p.knee);
      const free = f[1] < 80 && p.soles === undefined;
      leg(ctx, p.hip, j.mid, j.end, c, free ? add(j.end, 5.4, -1.6) : toeOf(j.end));
    };
    const armTo = (h, c) => {
      const j = p.elbowAt ? { mid: p.elbowAt, end: h } : joint(s, h, LEN.upper, LEN.fore, p.elbow);
      arm(ctx, s, j.mid, j.end, c, p.gloves);
    };
    armTo(p.hand2 ?? add(p.hand, 2.4, -1), dark(skin));
    legTo(p.foot2 ?? add(p.foot, 3, -0.8), dark(skin));
    torsoSide(ctx, p.hip, p.tor, skin);
    legTo(p.foot, skin);
    const up = polar(p.hip, p.tor, LEN.torso + 2.6);
    drawHead(ctx, up, p.tor * (Math.abs(p.tor) > 45 ? 0.82 : 0.5), head, skin);
    armTo(p.hand, skin);
  }
  props(ctx, 'top', p);
}

/** Bewegt die Figur auf `canvas`, solange es im Dokument hängt. Gibt eine Stopp-Funktion zurück. */
export function animate(canvas, key, look) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    draw(canvas, key, POSES[key].still, look);
    return () => {};
  }
  let id;
  const start = performance.now();
  const frame = (now) => {
    draw(canvas, key, (1 - Math.cos(((now - start) / 1000) * 2.3)) / 2, look);
    id = canvas.isConnected ? requestAnimationFrame(frame) : 0;
  };
  id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
}
