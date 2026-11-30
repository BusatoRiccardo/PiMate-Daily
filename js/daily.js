// Sistema giornaliero: una pillola al giorno, sbloccata alla mezzanotte locale.
//
// Il calendario è una funzione pura e riproducibile di:
//   seed personale, data di inizio, storico delle preferenze, database (pills + groups).
// Per questo il widget (widget/pimate-widget.js) calcola esattamente la stessa pillola dell'app.
//
// Regole:
// - ogni data (YYYY-MM-DD, ora locale) dal primo avvio a oggi riceve esattamente una pillola;
// - i giorni in cui l'app non è stata aperta ricevono comunque la loro pillola (da recuperare);
// - nessuna pillola si ripete finché le pillole disponibili non sono esaurite (poi nuovo ciclo);
// - si alternano le branche: viene scelta quella usata meno di recente (le materie preferite
//   ricevono un vantaggio); dentro la branca la pillola più vicina alla difficoltà preferita,
//   altrimenti la più semplice;
// - una pillola è disponibile dalla data "released" del suo gruppo: i giorni passati non cambiano
//   quando si aggiungono gruppi nuovi (pubblicali con released >= data di pubblicazione);
// - le preferenze valgono dal giorno successivo alla modifica.
//
// Questo file non deve contenere import: il widget lo carica dal sito e lo esegue.

const DAY = 86400000;
const NEVER = 1000;          // "giorni dall'ultimo uso" per una branca mai proposta
const PREF_BONUS = 4;        // vantaggio in giorni per le materie preferite
const MAX_DAYS = 7400;       // limite di sicurezza (circa 20 anni) contro orologi assurdi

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

// Preferenze in vigore in una data (prefs ordinato per "from").
function prefsAt(prefs, date) {
  let cur = { difficulty: 0, branches: [] };
  for (const p of prefs) { if (p.from <= date) cur = p; else break; }
  return cur;
}

function pick(candidates, lastUse, pref, seed, date) {
  const prefBranches = new Set(pref.branches || []);
  const prefDiff = pref.difficulty || 0;
  const groups = new Map();
  for (const p of candidates) {
    if (!groups.has(p.branch)) groups.set(p.branch, []);
    groups.get(p.branch).push(p);
  }
  let best = null;
  for (const [branch, list] of groups) {
    const since = lastUse[branch] ? diffDays(lastUse[branch], date) : NEVER;
    const bonus = prefBranches.has(branch) ? PREF_BONUS : 0;
    const closest = prefDiff
      ? -Math.min(...list.map((p) => Math.abs(p.difficulty - prefDiff)))
      : -Math.min(...list.map((p) => p.difficulty));
    const key = [since + bonus, closest, hash(`${seed}|${date}|${branch}`)];
    if (!best || compareKeys(key, best.key) > 0) best = { key, list };
  }
  const sorted = best.list.slice().sort((a, b) => {
    if (prefDiff) {
      const da = Math.abs(a.difficulty - prefDiff);
      const dbb = Math.abs(b.difficulty - prefDiff);
      if (da !== dbb) return da - dbb;
    }
    return a.difficulty - b.difficulty || a._ord - b._ord;
  });
  return sorted[0];
}

// Calcola il calendario dalla data di inizio fino a "until" (inclusa).
// params = { seed, start, prefs: [{ from, difficulty, branches }] }
// data   = { pills: [...] nell'ordine del file, groups: [{ id, released }] }
export function computeSchedule(params, data, until) {
  const assignments = {};
  const start = params.start;
  if (!start || !until || until < start || !data.pills || !data.pills.length) return { assignments, cycle: 1, used: [] };
  const released = new Map((data.groups || []).map((g) => [g.id, g.released || null]));
  const pills = data.pills.map((p, i) => ({ id: p.id, branch: p.branch, difficulty: p.difficulty, group: p.group, _ord: i }));
  const prefs = (params.prefs || []).slice().sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const lastUse = {};
  let used = new Set();
  let cycle = 1;
  let cursor = start;
  if (diffDays(cursor, until) > MAX_DAYS) cursor = addDays(until, -MAX_DAYS);
  while (cursor <= until) {
    const avail = pills.filter((p) => { const r = released.get(p.group); return !r || r <= cursor; });
    if (avail.length) {
      let cand = avail.filter((p) => !used.has(p.id));
      if (!cand.length) { cycle += 1; used = new Set(); cand = avail; }
      const chosen = pick(cand, lastUse, prefsAt(prefs, cursor), params.seed, cursor);
      assignments[cursor] = chosen.id;
      used.add(chosen.id);
      lastUse[chosen.branch] = cursor;
    }
    cursor = addDays(cursor, 1);
  }
  return { assignments, cycle, used: [...used] };
}

export function scheduleParams(state) {
  return { seed: state.seed, start: state.startDate, prefs: state.prefsHistory || [] };
}

// Aggiorna il calendario dell'utente fino a oggi. Restituisce le date nuove o cambiate.
export function ensureSchedule(state, db, now = new Date()) {
  const real = dateKey(now);
  if (!db.pills.length) return { today: real, added: [] };
  if (!state.startDate) state.startDate = real;
  if (!state.prefsHistory || !state.prefsHistory.length) {
    state.prefsHistory = [{ from: state.startDate, difficulty: state.settings.difficulty || 0, branches: [...(state.settings.branches || [])].sort() }];
  }
  const today = real < state.startDate ? state.startDate : real;
  const before = state.assignments || {};
  // Se l'orologio torna indietro, i giorni già raggiunti restano nel calendario.
  const until = state.lastAssigned && state.lastAssigned > today ? state.lastAssigned : today;
  const { assignments, cycle, used } = computeSchedule(scheduleParams(state), { pills: db.pills, groups: db.groups }, until);
  const added = Object.keys(assignments).filter((d) => before[d] !== assignments[d]).sort();
  state.assignments = assignments;
  state.cycle = cycle;
  state.cycleUsed = used;
  const keys = Object.keys(assignments).sort();
  state.lastAssigned = keys.length ? keys[keys.length - 1] : null;
  return { today, added };
}

// Registra un cambio di preferenze, valido dal giorno successivo.
export function recordPrefs(state, today) {
  const from = addDays(today, 1);
  const entry = { from, difficulty: state.settings.difficulty || 0, branches: [...(state.settings.branches || [])].sort() };
  const hist = (state.prefsHistory || []).filter((p) => p.from < from);
  const last = hist[hist.length - 1];
  if (!last || last.difficulty !== entry.difficulty || last.branches.join(',') !== entry.branches.join(',')) hist.push(entry);
  state.prefsHistory = hist;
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

// Codice del widget: indirizzo dell'app + parametri del calendario, in base64url.
export function encodeWidgetCode(appUrl, state) {
  const payload = {
    v: 1,
    u: appUrl,
    s: state.seed,
    d: state.startDate,
    p: (state.prefsHistory || []).map((p) => [p.from, p.difficulty, p.branches])
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `PM1.${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function decodeWidgetPayload(json) {
  const o = typeof json === 'string' ? JSON.parse(json) : json;
  return {
    url: o.u,
    params: { seed: o.s, start: o.d, prefs: (o.p || []).map(([from, difficulty, branches]) => ({ from, difficulty, branches })) }
  };
}
