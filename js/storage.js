// Persistenza dei progressi in LocalStorage, con salvataggio automatico.
const KEY = 'pimate.daily.v1';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'dark',          // dark | light | auto
  textScale: 1,           // 0.85 – 1.35
  notifyEnabled: false,
  notifyTime: '08:00',
  difficulty: 0,          // 0 = nessuna preferenza, 1–5
  branches: [],           // id delle materie preferite
  encyclopedia: false     // consente di leggere anche le pillole non ancora sbloccate
});

function blank() {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    seed: Math.floor(Math.random() * 2147483647),
    startDate: null,
    lastAssigned: null,
    assignments: {},   // 'YYYY-MM-DD' -> id pillola
    cycle: 1,
    cycleUsed: [],     // id già proposti nel ciclo corrente
    read: {},          // id -> ISO timestamp
    favorites: {},     // id -> ISO timestamp
    exercises: {},     // id -> ISO timestamp
    activity: {},      // 'YYYY-MM-DD' -> { s: secondi, r: letture, e: esercizi }
    pillTime: {},      // id -> secondi dedicati
    lastNotified: null,
    push: null,        // { endpoint, time, timeZone } se sottoscritto a un server Web Push
    prefsHistory: [],  // [{ from: 'YYYY-MM-DD', difficulty, branches }] — rende il calendario riproducibile
    settings: { ...DEFAULT_SETTINGS }
  };
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function cleanMap(v, valueOk) {
  const out = {};
  if (!isObj(v)) return out;
  for (const [k, val] of Object.entries(v)) if (typeof k === 'string' && k.length < 120 && valueOk(val, k)) out[k] = val;
  return out;
}

export function sanitize(raw) {
  const b = blank();
  if (!isObj(raw)) return b;
  const s = { ...b };
  if (Number.isInteger(raw.seed)) s.seed = raw.seed;
  if (typeof raw.createdAt === 'string') s.createdAt = raw.createdAt;
  if (typeof raw.startDate === 'string' && DATE_RE.test(raw.startDate)) s.startDate = raw.startDate;
  if (typeof raw.lastAssigned === 'string' && DATE_RE.test(raw.lastAssigned)) s.lastAssigned = raw.lastAssigned;
  s.assignments = cleanMap(raw.assignments, (v, k) => DATE_RE.test(k) && typeof v === 'string');
  if (Number.isInteger(raw.cycle) && raw.cycle > 0) s.cycle = raw.cycle;
  s.cycleUsed = Array.isArray(raw.cycleUsed) ? raw.cycleUsed.filter((x) => typeof x === 'string') : [];
  const ts = (v) => typeof v === 'string';
  s.read = cleanMap(raw.read, ts);
  s.favorites = cleanMap(raw.favorites, ts);
  s.exercises = cleanMap(raw.exercises, ts);
  s.activity = cleanMap(raw.activity, (v, k) => DATE_RE.test(k) && isObj(v));
  for (const k of Object.keys(s.activity)) {
    const a = s.activity[k];
    s.activity[k] = { s: Math.max(0, Number(a.s) || 0), r: Math.max(0, Number(a.r) || 0), e: Math.max(0, Number(a.e) || 0) };
  }
  s.pillTime = cleanMap(raw.pillTime, (v) => Number.isFinite(v) && v >= 0);
  if (typeof raw.lastNotified === 'string' && DATE_RE.test(raw.lastNotified)) s.lastNotified = raw.lastNotified;
  if (isObj(raw.push) && typeof raw.push.endpoint === 'string') s.push = { endpoint: raw.push.endpoint, time: String(raw.push.time || ''), timeZone: String(raw.push.timeZone || '') };
  s.prefsHistory = Array.isArray(raw.prefsHistory)
    ? raw.prefsHistory
      .filter((p) => isObj(p) && typeof p.from === 'string' && DATE_RE.test(p.from))
      .map((p) => ({
        from: p.from,
        difficulty: Number.isInteger(p.difficulty) && p.difficulty >= 0 && p.difficulty <= 5 ? p.difficulty : 0,
        branches: Array.isArray(p.branches) ? p.branches.filter((x) => typeof x === 'string').slice(0, 40).sort() : []
      }))
      .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
      .slice(-300)
    : [];
  // Se lastAssigned manca ma esistono assegnazioni, ricostruiscilo.
  const dates = Object.keys(s.assignments).sort();
  if (dates.length) {
    if (!s.startDate || s.startDate > dates[0]) s.startDate = dates[0];
    if (!s.lastAssigned || !s.assignments[s.lastAssigned]) s.lastAssigned = dates[dates.length - 1];
  } else {
    s.lastAssigned = null;
  }
  const st = isObj(raw.settings) ? raw.settings : {};
  s.settings = {
    theme: ['dark', 'light', 'auto'].includes(st.theme) ? st.theme : DEFAULT_SETTINGS.theme,
    textScale: Number.isFinite(st.textScale) ? Math.min(1.35, Math.max(0.85, st.textScale)) : DEFAULT_SETTINGS.textScale,
    notifyEnabled: st.notifyEnabled === true,
    notifyTime: typeof st.notifyTime === 'string' && TIME_RE.test(st.notifyTime) ? st.notifyTime : DEFAULT_SETTINGS.notifyTime,
    difficulty: Number.isInteger(st.difficulty) && st.difficulty >= 0 && st.difficulty <= 5 ? st.difficulty : 0,
    branches: Array.isArray(st.branches) ? st.branches.filter((x) => typeof x === 'string').slice(0, 40) : [],
    encyclopedia: st.encyclopedia === true
  };
  return s;
}

let available = true;
function readRaw() {
  try { return localStorage.getItem(KEY); } catch { available = false; return null; }
}

export const store = {
  state: blank(),
  listeners: new Set(),
  _timer: null,

  load() {
    const raw = readRaw();
    let parsed = null;
    if (raw) { try { parsed = JSON.parse(raw); } catch { parsed = null; } }
    this.state = sanitize(parsed);
    // Chiede al browser di non eliminare i dati (ignorato dove non supportato).
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return this.state;
  },

  save() {
    clearTimeout(this._timer);
    this._timer = null;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state));
      available = true;
      return true;
    } catch {
      available = false;
      return false;
    }
  },

  saveSoon() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.save(), 350);
  },

  flush() { if (this._timer) this.save(); },

  update(fn, { silent = false } = {}) {
    fn(this.state);
    this.saveSoon();
    if (!silent) this.emit();
  },

  emit() { for (const l of this.listeners) { try { l(this.state); } catch (e) { console.error(e); } } },
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  get available() { return available; },

  exportData(extra = {}) {
    return JSON.stringify({ app: 'PiMate Daily', format: 1, exportedAt: new Date().toISOString(), ...extra, state: this.state }, null, 2);
  },

  // Sostituisce i progressi con quelli del file. Lancia un errore se il file non è valido.
  importData(text) {
    let obj;
    try { obj = JSON.parse(text); } catch { throw new Error('Il file non è un JSON valido.'); }
    const st = obj && obj.app === 'PiMate Daily' ? obj.state : null;
    if (!isObj(st) || !isObj(st.assignments)) throw new Error('Il file non contiene progressi di PiMate Daily.');
    this.state = sanitize(st);
    this.save();
    this.emit();
    return this.state;
  },

  reset() {
    const settings = { ...this.state.settings };
    this.state = blank();
    this.state.settings = settings;
    this.save();
    this.emit();
  }
};

// Registra attività del giorno (letture, esercizi, secondi di studio).
export function bumpActivity(state, dateKey, field, amount = 1) {
  if (!state.activity[dateKey]) state.activity[dateKey] = { s: 0, r: 0, e: 0 };
  state.activity[dateKey][field] = Math.max(0, (state.activity[dateKey][field] || 0) + amount);
}
