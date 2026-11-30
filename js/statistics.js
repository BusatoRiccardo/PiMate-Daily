// Statistiche di studio: calcolo, cronometro del tempo di lettura e rendering.
import { addDays, diffDays } from './daily.js';
import { bumpActivity } from './storage.js';
import { esc, formatDuration, formatLong, weekdayShort, keyDate } from './ui.js';
import { icon } from './icons.js';

const IDLE_MS = 180000; // oltre 3 minuti senza interazioni il tempo non viene conteggiato

export const isActiveDay = (a) => !!a && (a.s >= 60 || a.r > 0 || a.e > 0);

export function computeStats(state, db, today) {
  const total = db.pills.length;
  const readIds = Object.keys(state.read).filter((id) => db.byId.has(id));
  const exercises = Object.keys(state.exercises).filter((id) => db.byId.has(id)).length;
  const exercisesTotal = db.pills.filter((p) => p.exercise).length;

  // Serie attuale: giorni consecutivi attivi fino a oggi (o fino a ieri, se oggi non hai ancora studiato).
  let streak = 0;
  let d = today;
  if (!isActiveDay(state.activity[d])) d = addDays(d, -1);
  while (isActiveDay(state.activity[d])) { streak++; d = addDays(d, -1); }

  // Record storico.
  const activeDays = Object.keys(state.activity).filter((k) => isActiveDay(state.activity[k])).sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of activeDays) {
    run = prev && diffDays(prev, k) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }

  let seconds = 0;
  for (const a of Object.values(state.activity)) seconds += a.s || 0;
  const todaySeconds = (state.activity[today] && state.activity[today].s) || 0;

  const perBranch = db.branches.map((b) => {
    const pills = db.pills.filter((p) => p.branch === b.id);
    const read = pills.filter((p) => state.read[p.id]).length;
    return { branch: b, total: pills.length, read };
  });
  const explored = perBranch.filter((x) => x.read > 0).length;

  const week = [];
  for (let i = 6; i >= 0; i--) {
    const k = addDays(today, -i);
    week.push({ date: k, seconds: (state.activity[k] && state.activity[k].s) || 0 });
  }

  return {
    total, read: readIds.length, completion: total ? readIds.length / total : 0,
    streak, best: Math.max(best, streak), seconds, todaySeconds,
    explored, branchCount: db.branches.length, exercises, exercisesTotal,
    perBranch, week, activeDays: activeDays.length
  };
}

// Cronometro: conta i secondi di lettura effettiva (pagina visibile, utente attivo).
export function createStudyTimer(store, getToday) {
  let pillId = null;
  let interval = null;
  let pending = 0;
  let lastInput = Date.now();
  const onInput = () => { lastInput = Date.now(); };
  ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'].forEach((ev) => window.addEventListener(ev, onInput, { passive: true }));

  function flush() {
    if (!pending || !pillId) { pending = 0; return; }
    const sec = pending;
    const id = pillId;
    pending = 0;
    store.update((s) => {
      bumpActivity(s, getToday(), 's', sec);
      s.pillTime[id] = (s.pillTime[id] || 0) + sec;
    }, { silent: true });
  }
  function tick() {
    if (!pillId || document.visibilityState !== 'visible' || Date.now() - lastInput > IDLE_MS) return;
    pending++;
    if (pending >= 5) flush();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') flush(); });

  return {
    start(id) {
      if (pillId !== id) { flush(); pillId = id; }
      lastInput = Date.now();
      if (!interval) interval = setInterval(tick, 1000);
    },
    stop() { flush(); pillId = null; clearInterval(interval); interval = null; },
    flush,
    secondsFor(id) { return (store.state.pillTime[id] || 0) + (id === pillId ? pending : 0); },
    get current() { return pillId; }
  };
}

// ---------- Rendering ----------
function level(a) {
  if (!a) return 0;
  const m = (a.s || 0) / 60;
  if (m >= 30) return 4;
  if (m >= 15) return 3;
  if (m >= 5) return 2;
  if (m > 0 || a.r > 0 || a.e > 0) return 1;
  return 0;
}

function heatmap(state, today, weeks = 20) {
  // Colonne = settimane (lunedì in alto), ultima colonna = settimana corrente.
  const t = keyDate(today);
  const dow = (t.getDay() + 6) % 7; // 0 = lunedì
  const start = addDays(today, -(dow + 7 * (weeks - 1)));
  let cells = '';
  let months = '';
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const colStart = addDays(start, w * 7);
    const m = keyDate(colStart).getMonth();
    if (m !== lastMonth) {
      months += `<span style="grid-column:${w + 1}">${esc(new Intl.DateTimeFormat('it-IT', { month: 'short' }).format(keyDate(colStart)).replace('.', ''))}</span>`;
      lastMonth = m;
    }
    for (let d = 0; d < 7; d++) {
      const k = addDays(colStart, d);
      if (k > today) { cells += `<span class="hm-cell future" style="grid-column:${w + 1};grid-row:${d + 1}"></span>`; continue; }
      const a = state.activity[k];
      const lv = level(a);
      const mins = a ? Math.round((a.s || 0) / 60) : 0;
      const reads = a ? a.r : 0;
      const label = `${formatLong(k)}: ${mins} min di studio, ${reads} ${reads === 1 ? 'pillola letta' : 'pillole lette'}`;
      cells += `<span class="hm-cell l${lv}${k === today ? ' today' : ''}" style="grid-column:${w + 1};grid-row:${d + 1}" data-tip="${esc(label)}" role="img" aria-label="${esc(label)}"></span>`;
    }
  }
  const days = ['L', '', 'M', '', 'V', '', 'D'].map((x) => `<span>${x}</span>`).join('');
  return `
    <div class="hm" style="--weeks:${weeks}">
      <div class="hm-months">${months}</div>
      <div class="hm-body"><div class="hm-days" aria-hidden="true">${days}</div><div class="hm-grid">${cells}</div></div>
      <div class="hm-legend" aria-hidden="true"><span>Meno</span>${[0, 1, 2, 3, 4].map((i) => `<i class="hm-cell l${i}"></i>`).join('')}<span>Più</span></div>
    </div>`;
}

function weekBars(week) {
  const max = Math.max(...week.map((d) => d.seconds), 60);
  const maxIdx = week.reduce((bi, d, i, arr) => (d.seconds > arr[bi].seconds ? i : bi), 0);
  return `<div class="wb" role="list">${week.map((d, i) => {
    const h = d.seconds ? Math.max(4, (d.seconds / max) * 100) : 0;
    const label = `${formatLong(d.date)}: ${formatDuration(d.seconds)}`;
    return `<div class="wb-col" role="listitem" data-tip="${esc(label)}" aria-label="${esc(label)}">
      <span class="wb-val">${i === maxIdx && d.seconds ? esc(formatDuration(d.seconds)) : ''}</span>
      <span class="wb-track"><span class="wb-bar" style="height:${h}%"></span></span>
      <span class="wb-day">${esc(weekdayShort(d.date))}</span>
    </div>`;
  }).join('')}</div>`;
}

export function renderStatistics(root, { state, db, today }) {
  const s = computeStats(state, db, today);
  const pct = Math.round(s.completion * 100);
  const tiles = [
    { ic: 'libro', label: 'Pillole lette', value: `${s.read}`, sub: `su ${s.total} disponibili nel database` },
    { ic: 'fiamma', label: 'Serie attuale', value: `${s.streak} ${s.streak === 1 ? 'giorno' : 'giorni'}`, sub: `Record: ${s.best} · ${s.activeDays} giorni attivi` },
    { ic: 'orologio', label: 'Tempo di studio', value: formatDuration(s.seconds), sub: `Oggi: ${formatDuration(s.todaySeconds)}` },
    { ic: 'esplora', label: 'Materie esplorate', value: `${s.explored}/${s.branchCount}`, sub: 'branche con almeno una pillola letta' },
    { ic: 'statistiche', label: 'Completamento', value: `${pct}%`, sub: `<span class="meter" role="img" aria-label="${pct}% completato"><span style="width:${pct}%"></span></span>`, raw: true },
    { ic: 'matita', label: 'Esercizi completati', value: `${s.exercises}`, sub: `su ${s.exercisesTotal} esercizi proposti` }
  ];
  const branchRows = s.perBranch
    .slice()
    .sort((a, b) => b.read - a.read || a.branch.name.localeCompare(b.branch.name, 'it'))
    .map((x) => {
      const p = x.total ? Math.round((x.read / x.total) * 100) : 0;
      return `<a class="br-row" href="#/esplora/${esc(x.branch.id)}">
        <span class="br-sym serif">${esc(x.branch.symbol)}</span>
        <span class="br-main"><span class="br-name">${esc(x.branch.name)}</span>
        <span class="meter"><span style="width:${p}%"></span></span></span>
        <span class="br-num">${x.read}/${x.total}</span>
      </a>`;
    }).join('');

  root.innerHTML = `
    <div class="tiles">${tiles.map((t) => `
      <div class="tile">
        <div class="tile-label">${icon(t.ic)}<span>${esc(t.label)}</span></div>
        <div class="tile-value">${esc(t.value)}</div>
        <div class="tile-sub">${t.raw ? t.sub : esc(t.sub)}</div>
      </div>`).join('')}
    </div>

    <section class="card stat-card">
      <header class="card-head"><h2>Calendario delle attività</h2><span class="card-note">ultime 20 settimane</span></header>
      ${heatmap(state, today)}
    </section>

    <section class="card stat-card">
      <header class="card-head"><h2>Tempo di studio</h2><span class="card-note">ultimi 7 giorni</span></header>
      ${weekBars(s.week)}
    </section>

    <section class="card stat-card">
      <header class="card-head"><h2>Avanzamento per materia</h2><span class="card-note">pillole lette / totali</span></header>
      <div class="br-list">${branchRows}</div>
    </section>
    <p class="footnote">Il tempo di studio conta solo i secondi in cui una pillola è aperta, l'app è in primo piano e c'è stata un'interazione negli ultimi 3 minuti. Un giorno è attivo se hai letto una pillola, svolto un esercizio o studiato per almeno un minuto.</p>`;

  attachTips(root);
  return s;
}

// Tooltip su hover (desktop) e tocco (iPhone) per celle e barre.
export function attachTips(root) {
  let tip = root.querySelector('.chart-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'chart-tip';
    tip.setAttribute('role', 'status');
    root.appendChild(tip);
  }
  const show = (target) => {
    const text = target.getAttribute('data-tip');
    if (!text) return;
    tip.textContent = text;
    const r = target.getBoundingClientRect();
    const host = root.getBoundingClientRect();
    tip.classList.add('show');
    const tw = tip.offsetWidth;
    let x = r.left - host.left + r.width / 2 - tw / 2;
    x = Math.max(4, Math.min(x, host.width - tw - 4));
    tip.style.transform = `translate(${x}px, ${r.top - host.top - tip.offsetHeight - 8}px)`;
  };
  const hide = () => tip.classList.remove('show');
  root.addEventListener('pointerover', (e) => { const t = e.target.closest('[data-tip]'); if (t) show(t); });
  root.addEventListener('pointerout', (e) => { if (e.target.closest('[data-tip]')) hide(); });
  root.addEventListener('click', (e) => { const t = e.target.closest('[data-tip]'); if (t) show(t); });
}
