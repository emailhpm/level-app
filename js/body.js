// Körpermessung auf dem Gerät: Haltung und Umriss per MediaPipe, das Foto verlässt das Handy dabei nicht.

const asset = (f) => new URL(`../vendor/mediapipe/${f}`, import.meta.url).href;

// Pro Foto eine eigene Instanz, damit die Engine danach keinen Speicher belegt.
async function createLandmarker() {
  const { PoseLandmarker } = await import('../vendor/mediapipe/vision_bundle.mjs');
  return PoseLandmarker.createFromOptions(
    { wasmLoaderPath: asset('vision_wasm_internal.js'), wasmBinaryPath: asset('vision_wasm_internal.wasm') },
    { baseOptions: { modelAssetPath: asset('pose.task'), delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true },
  );
}

const [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP] = [11, 12, 23, 24];

/** Verkleinert auf höchstens 1024 px. Breite und Höhe müssen durch 4 teilbar sein, sonst hängt MediaPipe in detect(). */
function engineCanvas(src) {
  const k = Math.min(1, 1024 / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.floor((src.width * k) / 4) * 4;
  c.height = Math.floor((src.height * k) / 4) * 4;
  c.getContext('2d').drawImage(src, 0, 0, src.width * k, src.height * k);
  return c;
}

/** Haltung und Umriss der Person, oder null. `use` läuft, solange die Maske gültig ist. */
async function detect(photo, use) {
  const canvas = engineCanvas(photo);
  const landmarker = await createLandmarker();
  try {
    const pose = landmarker.detect(canvas);
    if (!pose.landmarks[0]) return null;
    const mask = pose.segmentationMasks[0];
    return await use({ canvas, lm: pose.landmarks[0], w: mask.width, h: mask.height, m: mask.getAsFloat32Array() });
  } finally {
    landmarker.close();
  }
}

/** Misst Schulter- und Taillenbreite im Umriss. Gibt null zurück, wenn kein Oberkörper erkennbar ist. */
export const analyse = (photo) =>
  detect(photo, async ({ canvas, lm, w, h, m }) => {
    if ([L_SHOULDER, R_SHOULDER, L_HIP, R_HIP].some((i) => lm[i].visibility < 0.5)) return null;
    const mid = (a, b) => ({ x: ((lm[a].x + lm[b].x) / 2) * w, y: ((lm[a].y + lm[b].y) / 2) * h });
    const top = mid(L_SHOULDER, R_SHOULDER);
    const hip = mid(L_HIP, R_HIP);
    const torso = hip.y - top.y;
    if (torso < h * 0.1) return null;

    // Breite des zusammenhängenden Umrisses um die Körperachse, auf Höhe t (0 = Schulter, 1 = Hüfte).
    const run = (t) => {
      const y = Math.round(top.y + t * torso);
      const cx = Math.round(top.x + t * (hip.x - top.x));
      if (y < 0 || y >= h || m[y * w + cx] < 0.5) return Infinity;
      let l = cx;
      let r = cx;
      while (l > 0 && m[y * w + l - 1] >= 0.5) l--;
      while (r < w - 1 && m[y * w + r + 1] >= 0.5) r++;
      return r - l + 1;
    };
    const rows = (from, to) => Array.from({ length: 24 }, (_, i) => run(from + ((to - from) * i) / 23)).filter(Number.isFinite).sort((a, b) => a - b);
    const shoulderRows = rows(0.02, 0.12);
    const waistRows = rows(0.45, 0.95);
    if (!shoulderRows.length || !waistRows.length) return null;
    const shoulder = shoulderRows[shoulderRows.length >> 1];
    const waist = waistRows[2] ?? waistRows[0];
    return {
      metrics: { schulter: shoulder / torso, taille: waist / torso, v: shoulder / waist },
      anchor: { x: top.x / w, y: top.y / h, torso: torso / h },
      cutout: await cutout(canvas, m, w, h, hip, torso),
    };
  });

const [NOSE, L_EYE, R_EYE, L_EAR, R_EAR, L_MOUTH, R_MOUTH] = [0, 2, 5, 7, 8, 9, 10];
const FACE_H = 320;

/** Schneidet den Kopf aufrecht aus, Kinn unten in der Mitte. Liefert Bild und Hautton, oder null ohne erkennbares Gesicht. */
export const cutFace = (photo) =>
  detect(photo, async ({ lm, w, h, m }) => {
    if ([NOSE, L_EYE, R_EYE].some((i) => lm[i].visibility < 0.5)) return null;
    const pt = (i) => [lm[i].x * w, lm[i].y * h];
    const mid = (a, b) => [(pt(a)[0] + pt(b)[0]) / 2, (pt(a)[1] + pt(b)[1]) / 2];
    const eye = mid(L_EYE, R_EYE);
    const [r, l] = [pt(R_EAR), pt(L_EAR)].sort((a, b) => a[0] - b[0]);
    const ears = Math.hypot(l[0] - r[0], l[1] - r[1]);
    const angle = Math.atan2(l[1] - r[1], l[0] - r[0]);
    const down = [-Math.sin(angle), Math.cos(angle)];
    const mouth = mid(L_MOUTH, R_MOUTH);
    const chin = 1.8 * ((mouth[0] - eye[0]) * down[0] + (mouth[1] - eye[1]) * down[1]);
    const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[Math.round(y) * w + Math.round(x)] >= 0.5;
    let crown = 0;
    while (crown < ears * 1.6 && inside(eye[0] - down[0] * (crown + 1), eye[1] - down[1] * (crown + 1))) crown++;
    if (ears < 12 || crown < ears * 0.3 || chin < ears * 0.3) return null;

    const src = photo instanceof HTMLCanvasElement ? photo : engineCanvas(photo);
    const scale = FACE_H / (crown + chin);
    const c = document.createElement('canvas');
    c.height = FACE_H;
    c.width = Math.round(ears * 1.8 * scale);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const toSrc = src.width / w;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(c.width / 2, crown * scale);
    ctx.scale(scale / toSrc, scale / toSrc);
    ctx.rotate(-angle);
    ctx.drawImage(src, -eye[0] * toSrc, -eye[1] * toSrc);
    const img = ctx.getImageData(0, 0, c.width, c.height);

    // Umriss: oben die Personenmaske (Haare), unterhalb der Augen eine Kieferkurve, damit Hals und Hände wegfallen.
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const soft = (v) => Math.min(1, Math.max(0, v));
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        const dx = (x - c.width / 2) / scale;
        const dy = y / scale - crown;
        const sx = Math.min(w - 1, Math.max(0, Math.round(eye[0] + dx * cos - dy * sin)));
        const sy = Math.min(h - 1, Math.max(0, Math.round(eye[1] + dx * sin + dy * cos)));
        const s = soft(dy / chin);
        const half = ears * (dy < 0 ? 0.86 : 0.7 * Math.sqrt(1 - s ** 2.8));
        const a = soft((m[sy * w + sx] - 0.4) / 0.4) * soft((half - Math.abs(dx)) * scale * 0.35);
        img.data[(y * c.width + x) * 4 + 3] = 255 * a;
      }
    ctx.putImageData(img, 0, 0);

    // Hautton von der Stirn
    const [fx, fy, fs] = [Math.round(c.width / 2 - 0.2 * ears * scale), Math.round((crown - 0.34 * ears) * scale), Math.round(0.4 * ears * scale)];
    const d = ctx.getImageData(fx, Math.max(0, fy), fs, Math.round(fs * 0.35)).data;
    const mean = [0, 1, 2].map((k) => { const v = []; for (let i = k; i < d.length; i += 4) v.push(d[i]); return v.sort((a, b) => a - b)[v.length >> 1]; });
    // Etwas heller: Im Innenlicht ist das Gesicht dunkler als der Körper.
    return { src: c.toDataURL('image/png'), skin: mean.map((v) => Math.round(v + (255 - v) * 0.32)) };
  });

/** Freigestellter Oberkörper als PNG, vom Scheitel bis knapp über den Hosenbund. */
function cutout(canvas, m, w, h, hip, torso) {
  let x0 = w;
  let x1 = 0;
  let y0 = h;
  const y1 = Math.min(h, Math.round(hip.y - torso * 0.22));
  for (let y = 0; y < y1; y++)
    for (let x = 0; x < w; x++)
      if (m[y * w + x] >= 0.5) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
      }
  const cw = x1 - x0 + 1;
  const ch = y1 - y0;
  const out = new OffscreenCanvas(cw, ch);
  const ctx = out.getContext('2d');
  ctx.drawImage(canvas, x0, y0, cw, ch, 0, 0, cw, ch);
  const img = ctx.getImageData(0, 0, cw, ch);
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      const a = Math.min(1, Math.max(0, (m[(y + y0) * w + x + x0] - 0.45) / 0.4));
      img.data[(y * cw + x) * 4 + 3] = 255 * a * a * (3 - 2 * a);
    }
  ctx.putImageData(img, 0, 0);
  return out.convertToBlob({ type: 'image/png' });
}
