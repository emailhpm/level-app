// Mitteilungen: Anmeldung beim Push-Dienst des Geräts und Abgleich mit push/worker.js.

const SERVER = 'https://level-push.hub-chat.workers.dev';
/** Öffentlicher Schlüssel zum Secret VAPID des Dienstes. */
const PUBLIC_KEY = 'BPGsa1wX2h5flcTQiD-EhvUmWSVdgTh7ODfCpXt2Q5SwgW5MH8z3Lc5NXgwmdatfYoTzb_xL6Mg_s7a9iRFAc4U';

export const available = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function call(what, code, sub, state) {
  const res = await fetch(SERVER, { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ do: what, code, sub, state }) }).catch(() => {
    throw new Error('Der Erinnerungsdienst ist nicht erreichbar. Prüf dein Internet.');
  });
  if (res.status === 401) throw new Error('Der Code stimmt nicht.');
  if (!res.ok) {
    const { error, detail } = await res.json().catch(() => ({}));
    throw new Error(`Die Mitteilung konnte nicht verschickt werden: ${detail ?? error ?? res.status}`);
  }
}

async function subscription() {
  const { pushManager } = await navigator.serviceWorker.ready;
  return (await pushManager.getSubscription()) ?? pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PUBLIC_KEY });
}

/** Muss direkt aus einem Tipp heraus laufen, sonst fragt iOS nicht nach der Erlaubnis. Schickt gleich eine Testnachricht. */
export async function enable(code, state) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Mitteilungen sind blockiert. Erlaub sie in den iPhone-Einstellungen unter „Mitteilungen“, „Level“.');
  await call('test', code, await subscription(), state);
}

/** Bringt den Dienst auf den neuesten Stand. Liefert false, wenn die Erlaubnis inzwischen entzogen wurde. */
export async function sync(code, state) {
  if (!available() || Notification.permission !== 'granted') return false;
  await call('sync', code, await subscription(), state);
  return true;
}

export async function disable(code) {
  const { pushManager } = await navigator.serviceWorker.ready;
  const sub = await pushManager.getSubscription();
  if (!sub) return;
  await call('off', code, sub);
  await sub.unsubscribe();
}
