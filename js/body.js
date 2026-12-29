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

/** Misst Schulter- und Taillenbreite im Umriss. Gibt null zurück, wenn kein Oberkörper erkennbar ist. */
export async function analyse(photo) {
  const canvas = engineCanvas(photo);
  const landmarker = await createLandmarker();
  try {
    const pose = landmarker.detect(canvas);
    const lm = pose.landmarks[0];
    if (!lm || [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP].some((i) => lm[i].visibility < 0.5)) return null;
    const mask = pose.segmentationMasks[0];
    const { width: w, height: h } = mask;
    const m = mask.getAsFloat32Array();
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
  } finally {
    landmarker.close();
  }
}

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
