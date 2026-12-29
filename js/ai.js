// Foto-Einschätzung durch Claude. Läuft nur auf Knopfdruck und nur mit eigenem API-Schlüssel.

const MODEL = 'claude-sonnet-5-6';

const PROMPT = `Du bist ein ehrlicher, motivierender Fitnesscoach und vergleichst Fortschrittsfotos derselben Person, die sie selbst aufgenommen hat.
Beurteile nur, was sichtbar ist: Schultern, Brust, Arme, Bauch und Taille, Haltung.
Trenne echte Veränderung von Licht, Pose, Abstand und Anspannung. Wenn nichts sicher erkennbar ist, sag das klar.
Schätze keinen Körperfettanteil in Prozent und stelle keine medizinischen Diagnosen.
Antworte auf Deutsch, per Du, als reiner Text ohne Markdown, höchstens 90 Wörter: erst was sich verändert hat, dann ein konkreter Schwerpunkt fürs Training der nächsten zwei Wochen.`;

async function image(blob) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] } };
}

/** `shots`: [{ label, blob }] in zeitlicher Reihenfolge, das letzte ist das aktuelle Foto. */
export async function judge(apiKey, shots, facts) {
  const content = [];
  for (const s of shots) content.push({ type: 'text', text: s.label }, await image(s.blob));
  content.push({ type: 'text', text: facts });
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model: MODEL, max_tokens: 4000, system: PROMPT, messages: [{ role: 'user', content }] }),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error('Der Schlüssel wird nicht akzeptiert. Prüf ihn unter „Ich“.');
  if (!res.ok) throw new Error(`Claude antwortet nicht: ${data.error?.message ?? res.status}`);
  const text = data.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  if (!text) throw new Error('Claude hat keine Einschätzung geliefert. Versuch es noch einmal.');
  return text;
}
