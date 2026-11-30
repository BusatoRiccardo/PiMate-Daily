// Sistema giornaliero: una pillola al giorno, sbloccata alla mezzanotte locale.
//
// Regole:
// - ogni data (YYYY-MM-DD, ora locale) dal primo avvio a oggi riceve esattamente una pillola;
//   le assegnazioni passate sono salvate e non cambiano più;
// - i giorni in cui l'app non è stata aperta ricevono comunque la loro pillola (da recuperare);
// - nessuna pillola si ripete finché il database non è esaurito (poi inizia un nuovo ciclo);
// - si alternano le branche: viene scelta quella usata meno di recente
//   (le materie preferite ricevono un vantaggio), dentro la branca la pillola più adatta
//   alla difficoltà preferita, altrimenti la più semplice;
// - le pillole aggiunte in futuro al database entrano automaticamente nel ciclo corrente.

const DAY = 86400000;
const NEVER = 1000;          // "giorni dall'ultimo uso" per una branca mai proposta
const PREF_BONUS = 4;        // vantaggio in giorni per le materie preferite
const MAX_BACKFILL = 3660;   // limite di sicurezza contro orologi impostati in modo assurdo

const pad = (n) => String(n).padStart(2, '0');

export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function keyUTC(k) {
  const [y, m, d] = k.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
export function addDays(k, n) {
  const d = new Date(keyUTC(k) + n * DAY);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export function diffDays(a, b) {
  return Math.round((keyUTC(b) - keyUTC(a)) / DAY);
}
export function nextMidnight(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
}
export function msUntilMidnight(now = new Date()) {
  return Math.max(0, nextMidnight(now).getTime() - now.getTime());
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function compareKeys(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}

// Sceglie la pillola per la data indicata. Modifica state.cycle/cycleUsed se il ciclo si esaurisce.
export function pickNext(state, db, date) {
  const byId = db.byId;
  let used = new Set(state.cycleUsed.filter((id) => byId.has(id)));
  let available = db.pills.filter((p) => !used.has(p.id));
  if (!available.length) {
    state.cycle += 1;
    state.cycleUsed = [];
    used = new Set();
    available = db.pills.slice();
  }
  const lastUse = {};
  for (const [d, id] of Object.entries(state.assignments)) {
    if (d >= date) continue;
    const p = byId.get(id);
    if (p && (!lastUse[p.branch] || d > lastUse[p.branch])) lastUse[p.branch] = d;
  }
  const prefs = new Set(state.settings.branches || []);
  const prefDiff = state.settings.difficulty || 0;

  const groups = new Map();
  for (const p of available) {
    if (!groups.has(p.branch)) groups.set(p.branch, []);
    groups.get(p.branch).push(p);
  }
  let best = null;
  for (const [branch, list] of groups) {
    const since = lastUse[branch] ? diffDays(lastUse[branch], date) : NEVER;
    const bonus = prefs.has(branch) ? PREF_BONUS : 0;
    const closest = prefDiff
      ? -Math.min(...list.map((p) => Math.abs(p.difficulty - prefDiff)))
      : -Math.min(...list.map((p) => p.difficulty));
    const key = [since + bonus, closest, hash(`${state.seed}|${date}|${branch}`)];
    if (!best || compareKeys(key, best.key) > 0) best = { key, list };
  }
  const sorted = best.list.slice().sort((a, b) => {
    if (prefDiff) {
      const da = Math.abs(a.difficulty - prefDiff);
      const dbb = Math.abs(b.difficulty - prefDiff);
      if (da !== dbb) return da - dbb;
    }
    return a.difficulty - b.difficulty || a.order - b.order;
  });
  return sorted[0].id;
}

// Garantisce che ogni giorno fino a oggi abbia la sua pillola. Restituisce le date aggiunte.
export function ensureSchedule(state, db, now = new Date()) {
  const real = dateKey(now);
  const added = [];
  if (!db.pills.length) return { today: real, added };
  if (!state.startDate) state.startDate = real;
  const today = real < state.startDate ? state.startDate : real;
  let cursor = state.lastAssigned ? addDays(state.lastAssigned, 1) : state.startDate;
  if (diffDays(cursor, today) > MAX_BACKFILL) cursor = addDays(today, -MAX_BACKFILL);
  while (cursor <= today) {
    const id = pickNext(state, db, cursor);
    state.assignments[cursor] = id;
    state.cycleUsed.push(id);
    state.lastAssigned = cursor;
    added.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return { today, added };
}

// Data "corrente" per il percorso (gestisce orologi spostati prima dell'inizio).
export function effectiveToday(state, now = new Date()) {
  const real = dateKey(now);
  return state.startDate && real < state.startDate ? state.startDate : real;
}

export function todayEntry(state, now = new Date()) {
  const t = effectiveToday(state, now);
  const id = state.assignments[t] || (state.lastAssigned && state.lastAssigned <= t ? state.assignments[state.lastAssigned] : null);
  return id ? { date: t, id } : null;
}

// Elenco [data, id] dal più recente, limitato alle date <= oggi.
export function history(state, db, now = new Date()) {
  const t = effectiveToday(state, now);
  return Object.entries(state.assignments)
    .filter(([d, id]) => d <= t && db.byId.has(id))
    .sort((a, b) => (a[0] < b[0] ? 1 : -1));
}

export function unlockedSet(state, now = new Date()) {
  const t = effectiveToday(state, now);
  const s = new Set();
  for (const [d, id] of Object.entries(state.assignments)) if (d <= t) s.add(id);
  return s;
}

// Numero progressivo del giorno (1 = primo giorno del percorso).
export function dayNumber(state, date) {
  return state.startDate ? diffDays(state.startDate, date) + 1 : 1;
}

// Date passate la cui pillola non è stata ancora letta.
export function missedDates(state, db, now = new Date()) {
  const t = effectiveToday(state, now);
  return history(state, db, now).filter(([d, id]) => d < t && !state.read[id]).map(([d]) => d);
}

// Date in cui una pillola è stata assegnata (più recente per prima).
export function datesOf(state, id) {
  return Object.entries(state.assignments).filter(([, v]) => v === id).map(([d]) => d).sort().reverse();
}
