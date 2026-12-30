// Anbindung an Claude. Läuft nur auf Knopfdruck und nur mit eigenem API-Schlüssel.

/** Schickt eine Anfrage an die Messages API und gibt den Text der vollständigen Antwort zurück. */
export async function claude(apiKey, body) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    signal: AbortSignal.timeout(240e3),
    body: JSON.stringify(body),
  }).catch((e) => {
    throw new Error(e.name === 'TimeoutError' ? 'Claude hat zu lange gebraucht. Versuch es noch einmal.' : 'Claude ist nicht erreichbar. Prüf dein Internet.');
  });
  const data = await res.json().catch(() => ({}));
  const message = data.error?.message ?? String(res.status);
  if (/^CORS requests are not allowed/.test(message)) throw new Error('Dein Claude-Konto erlaubt keine Anfragen direkt aus Apps. Nimm einen Schlüssel aus einem anderen Konto.');
  if (res.status === 401) throw new Error('Claude akzeptiert den Schlüssel nicht. Prüf ihn unter „Ich“.');
  if (res.status === 402 || /credit balance/i.test(message)) throw new Error('Dein Claude-Guthaben ist leer. Lad es auf platform.claude.com auf.');
  if (res.status === 429 || res.status === 529) throw new Error('Claude ist gerade ausgelastet. Versuch es in ein paar Minuten noch einmal.');
  if (!res.ok) throw new Error(`Claude antwortet nicht: ${message}`);
  const text = data.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  if (data.stop_reason !== 'end_turn' || !text) throw new Error('Claude hat keine vollständige Antwort geliefert. Versuch es noch einmal.');
  return text;
}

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
  return claude(apiKey, { model: 'claude-sonnet-5-6', max_tokens: 4000, system: PROMPT, messages: [{ role: 'user', content }] });
}
