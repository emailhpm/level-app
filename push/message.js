// Welche Mitteilung ist heute dran? Höchstens eine am Tag, mehrere Anlässe landen in derselben.
import { GOAL, REMIND, addDays, daysBetween, isVisit, weekStats } from '../js/logic.js';

const min = GOAL.boxMinutes;
const TEXTS = {
  kraft: [
    (name) => [`${name} ist dran`, 'Der Berg wartet. Eine Stunde, dann hast du Ruhe.'],
    (name) => [`Heute: ${name}`, 'Couch oder Gipfel? Du weißt, was zählt.'],
    (name) => [`${name} ruft`, 'Tasche packen, los. Ausreden zählen nicht als Satz.'],
    (name) => [`Zeit für ${name}`, 'Deine Figur steht am Berg und friert. Hol sie ab.'],
  ],
  boxen: [
    () => ['Heute wird geboxt', `${min} Minuten Sandsack. Der hat es verdient.`],
    () => ['Der Sandsack wartet', `${min} Minuten, dann kommt der Gong.`],
    () => ['Handschuhe an', `Für diese Woche fehlen noch ${min} Minuten Boxen.`],
  ],
};

/**
 * `state` kommt aus der App: { next, photo, plan, last, sessions: [{ date, type, minutes }] }, `photo` ist der Tag des letzten Fotos.
 * `sent` merkt sich, woran zuletzt erinnert wurde. Liefert { title, body, sent } oder null.
 */
export function message(state, today, sent = {}) {
  const has = (test) => state.sessions.some((s) => s.date === today && test(s));
  if (sent.day === today || has((s) => s.type === 'pause')) return null;

  const week = weekStats(state.sessions, today);
  const boxOpen = !week.boxed && !week.off;
  const left = week.done ? 0 : Math.max(week.target - week.visits, boxOpen ? 1 : 0);
  const dow = new Date(`${today}T12:00`).getDay();
  const away = state.last ? daysBetween(state.last, today) : 0;
  const rested = state.sessions.some((s) => s.type === 'pause' && s.date > state.last && s.date <= today);
  const next = { ...sent, day: today };

  let main = null;
  const trained = has(isVisit);
  if (!trained) {
    if (away >= 7 && !rested && sent.away !== state.last) {
      main = [`${away} Tage Pause`, 'Komm zurück, Lappen. Der Berg kommt nicht zu dir.'];
      next.away = state.last;
    } else if (left && REMIND.days[dow]) {
      const kind = boxOpen && (REMIND.days[dow] === 'boxen' || left === 1) ? 'boxen' : 'kraft';
      const list = TEXTS[kind];
      // Jeden Tag der nächste Spruch, damit sich nichts abnutzt.
      main = list[Math.floor(Date.parse(today) / 864e5) % list.length](state.next);
    } else if (dow === 5 && left >= 2) {
      main = [`Noch ${left} Mal bis Sonntag`, `${boxOpen ? 'Boxen fehlt auch. ' : ''}Die Woche ist noch zu retten.`];
    }
  }

  const extra = [];
  // Plan am Stichtag, danach höchstens einmal pro Woche.
  if (today >= state.plan && (sent.plan ?? '') < addDays(today, -6)) {
    extra.push(main ? 'Und dein neuer Trainingsplan ist fällig.' : ['Zeit für einen neuen Plan', 'Drei Monate sind rum. Sag kurz, wie du stehst.']);
    next.plan = today;
  }
  if (trained && state.photo < today) extra.push(extra.length ? 'Und dein Foto von heute fehlt noch.' : ['Dein Foto fehlt noch', 'Training ist abgehakt. Jetzt noch kurz vor den Spiegel.']);
  if (!main) main = extra.shift();
  return main ? { title: main[0], body: [main[1], ...extra].join(' '), sent: next } : null;
}
