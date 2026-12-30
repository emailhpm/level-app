// Alles liegt in IndexedDB auf dem Gerät. Kein Server, kein Konto.

const STORES = { kv: 'k', sessions: 'id', weights: 'date', photos: 'id' };
const LISTS = ['sessions', 'weights', 'photos'];
/** Einstellungen, die in die Sicherung gehören. Der KI-Schlüssel fehlt absichtlich. */
/** Bildfelder eines Fotos, in der Sicherung als Data-URL. */
const IMAGES = ['blob', 'cutout', 'thumb'];
const BACKUP_KV = ['profile', 'plan', 'face'];

const wrap = (req) =>
  new Promise((ok, no) => {
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });

const opening = (() => {
  const req = indexedDB.open('level', 1);
  req.onupgradeneeded = () => {
    for (const [name, keyPath] of Object.entries(STORES)) req.result.createObjectStore(name, { keyPath });
  };
  return wrap(req);
})();

const store = async (name, mode) => (await opening).transaction(name, mode).objectStore(name);

export const all = async (name) => wrap((await store(name)).getAll());
export const put = async (name, value) => wrap((await store(name, 'readwrite')).put(value));
export const del = async (name, id) => wrap((await store(name, 'readwrite')).delete(id));
export const get = async (k) => (await wrap((await store('kv')).get(k)))?.v ?? null;
export const set = (k, v) => put('kv', { k, v });

const toDataUrl = (blob) =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });

export function fromDataUrl(url) {
  const [head, body] = url.split(',');
  return new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type: head.slice(5, head.indexOf(';')) });
}

export async function exportAll() {
  const out = { app: 'level', version: 1, kv: {} };
  for (const k of BACKUP_KV) out.kv[k] = await get(k);
  for (const name of LISTS) out[name] = await all(name);
  out.photos = await Promise.all(
    out.photos.map(async (p) => ({ ...p, ...Object.fromEntries(await Promise.all(IMAGES.map(async (k) => [k, p[k] ? await toDataUrl(p[k]) : null]))) })),
  );
  return new Blob([JSON.stringify(out)], { type: 'application/json' });
}

/** Ersetzt den kompletten Stand durch die Sicherung, in einer Transaktion: ganz oder gar nicht. */
export async function importAll(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'level' || !LISTS.every((n) => Array.isArray(data[n]))) throw new Error('Das ist keine Sicherung dieser App.');
  const photos = data.photos.map((p) => ({ ...p, ...Object.fromEntries(IMAGES.map((k) => [k, p[k] ? fromDataUrl(p[k]) : null])) }));
  const tx = (await opening).transaction(Object.keys(STORES), 'readwrite');
  for (const k of BACKUP_KV) tx.objectStore('kv').put({ k, v: data.kv[k] });
  for (const name of LISTS) {
    const s = tx.objectStore(name);
    s.clear();
    for (const row of name === 'photos' ? photos : data[name]) s.put(row);
  }
  await new Promise((ok, no) => {
    tx.oncomplete = ok;
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
