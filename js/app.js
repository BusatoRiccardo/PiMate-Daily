// PiMate Daily — applicazione principale: dati, navigazione, viste.
import { store, bumpActivity } from './storage.js';
import * as daily from './daily.js';
import { buildIndex, search, normalize } from './search.js';
import { renderStatistics, createStudyTimer, computeStats } from './statistics.js';
import { rich, plain, excerpt, setResolvers } from './render.js';
import { mountPlot } from './plot.js';
import * as notify from './notifications.js';
import { icon } from './icons.js';
import {
  esc, toast, openSheet, closeTopSheet, closeAllSheets, confirmDialog, downloadText,
  formatLong, formatFull, formatMonth, formatDuration, difficultyDots, keyDate
} from './ui.js';
import { APP_VERSION } from './config.js';

const TABS = [
  { id: 'oggi', label: 'Oggi', icon: 'oggi' },
  { id: 'archivio', label: 'Archivio', icon: 'archivio' },
  { id: 'esplora', label: 'Esplora', icon: 'esplora' },
  { id: 'preferiti', label: 'Preferiti', icon: 'preferiti' },
  { id: 'glossario', label: 'Glossario', icon: 'glossario' }
];

const app = {
  db: null,
  index: null,
  today: null,
  realDay: null,
  lastTab: 'oggi',
  renderedHash: null,
  scroll: {},
  cleanup: [],
  timer: null,
  preview: new Set(),
  archive: { q: '', branch: '', diff: 0, status: 'all', mode: 'list', month: null },
  glossaryQ: ''
};

const $ = (sel, root = document) => root.querySelector(sel);
const view = () => $('#view');

// ====================================================================
// Dati
// ====================================================================
async function loadData() {
  const get = async (url) => {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  };
  const [p, g] = await Promise.all([get('data/pills.json'), get('data/glossary.json')]);
  const branches = p.branches;
  const pills = p.pills.map((x, i) => ({ ...x, order: i }));
  const glossary = g.terms.slice().sort((a, b) => a.term.localeCompare(b.term, 'it', { sensitivity: 'base' }));
  const db = {
    version: p.version,
    groups: p.groups || [],
    branches,
    pills,
    glossary,
    byId: new Map(pills.map((x) => [x.id, x])),
    branchById: new Map(branches.map((b) => [b.id, b])),
    termById: new Map(glossary.map((t) => [t.id, t])),
    termPills: new Map()
  };
  // Pillole che citano ciascun termine del glossario.
  const fields = ['intro', 'definition', 'statement', 'explanation', 'proof', 'example', 'counterexample', 'geometric', 'applications'];
  for (const pill of pills) {
    const text = fields.map((f) => pill[f] || '').join(' ') + JSON.stringify(pill.exercise || '') + JSON.stringify(pill.connections || '');
    for (const m of text.matchAll(/\[\[g:([a-z0-9-]+)/g)) {
      if (!db.termPills.has(m[1])) db.termPills.set(m[1], new Set());
      db.termPills.get(m[1]).add(pill.id);
    }
  }
  return db;
}

const branchOf = (p) => app.db.branchById.get(p.branch) || { id: p.branch, name: p.branch, symbol: '∑', description: '' };

function unlocked() { return daily.unlockedSet(store.state); }
function canRead(id) {
  const s = store.state;
  // Le pillole già lette o salvate restano sempre accessibili.
  return s.settings.encyclopedia || app.preview.has(id) || !!s.read[id] || !!s.favorites[id] || unlocked().has(id);
}

function refreshDaily(now = new Date()) {
  let added = [];
  store.update((s) => { added = daily.ensureSchedule(s, app.db, now).added; }, { silent: true });
  app.today = daily.effectiveToday(store.state, now);
  app.realDay = daily.dateKey(now);
  return added;
}

// ====================================================================
// Tema e testo
// ====================================================================
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = store.state.settings.theme;
  document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && darkQuery.matches);
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#000000' : '#f2f2f7');
  document.dispatchEvent(new Event('pimate:theme'));
}
function applyTextScale() {
  document.documentElement.style.setProperty('--text-scale', String(store.state.settings.textScale));
}

// ====================================================================
// Navigazione
// ====================================================================
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [name, arg] = raw.split('/');
  return { name: name || 'oggi', arg: arg ? decodeURIComponent(arg) : null, hash: `#/${raw || 'oggi'}` };
}

function navigate(hash, { replace = false } = {}) {
  if (hash === location.hash && !replace) { onRoute({ force: true }); return; }
  const depth = (history.state && history.state.d) || 0;
  if (replace) history.replaceState({ d: depth }, '', hash);
  else history.pushState({ d: depth + 1 }, '', hash);
  onRoute({ fresh: true });
}

function goBack(fallback = '#/oggi') {
  if (history.state && history.state.d > 0) history.back();
  else navigate(fallback, { replace: true });
}

function renderTabbar() {
  $('#tabbar').innerHTML = TABS.map((t) => `
    <a class="tab" href="#/${t.id}" data-tab="${t.id}">
      ${icon(t.icon)}<span>${t.label}</span>
    </a>`).join('');
}

function setActiveTab(id) {
  document.querySelectorAll('.tab').forEach((a) => {
    const on = a.dataset.tab === id;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

function setNav({ title = '', back = null, actions = '' } = {}) {
  const nav = $('#navbar');
  $('.nav-left', nav).innerHTML = back
    ? `<button type="button" class="nav-back" data-back="${esc(back.fallback || '#/oggi')}">${icon('indietro')}<span>${esc(back.label || 'Indietro')}</span></button>`
    : '<a class="nav-brand" href="#/oggi" aria-label="PiMate Daily, vai a Oggi"><span class="serif">π</span></a>';
  $('.nav-title', nav).textContent = title;
  $('.nav-right', nav).innerHTML = actions;
}

const topActions = () => `
  <a class="icon-btn" href="#/statistiche" aria-label="Statistiche">${icon('statistiche')}</a>
  <a class="icon-btn" href="#/impostazioni" aria-label="Impostazioni">${icon('impostazioni')}</a>`;

function observeLargeTitle() {
  const nav = $('#navbar');
  const el = $('[data-large-title]', view());
  nav.classList.remove('scrolled');
  if (!el || !('IntersectionObserver' in window)) { nav.classList.add('scrolled'); return; }
  const h = nav.getBoundingClientRect().height;
  const io = new IntersectionObserver(([e]) => {
    nav.classList.toggle('scrolled', !e.isIntersecting);
  }, { rootMargin: `-${Math.round(h)}px 0px 0px 0px`, threshold: 0 });
  io.observe(el);
  app.cleanup.push(() => io.disconnect());
}

function onRoute({ fresh = false, force = false } = {}) {
  const r = parseHash();
  if (!force && r.hash === app.renderedHash) return;
  if (app.renderedHash) app.scroll[app.renderedHash] = window.scrollY;
  closeAllSheets();
  exitFocus();
  app.cleanup.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  app.cleanup = [];
  if (app.timer) app.timer.stop();

  const views = {
    oggi: viewToday, archivio: viewArchive, esplora: viewExplore, preferiti: viewFavorites,
    glossario: viewGlossary, pillola: viewPill, statistiche: viewStats, impostazioni: viewSettings
  };
  const fn = views[r.name] || viewNotFound;
  if (TABS.some((t) => t.id === r.name)) app.lastTab = r.name;
  setActiveTab(app.lastTab);

  const v = view();
  v.classList.remove('enter');
  void v.offsetWidth; // riavvia l'animazione
  fn(r.arg, v);
  v.classList.add('enter');
  app.renderedHash = r.hash;
  observeLargeTitle();

  const saved = app.scroll[r.hash];
  window.scrollTo(0, !fresh && saved ? saved : 0);
  if (fresh) v.focus({ preventScroll: true });
}

// ====================================================================
// Componenti comuni
// ====================================================================
function largeTitle(title, eyebrow = '') {
  return `<header class="large-title" data-large-title>
    ${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}
    <h1>${esc(title)}</h1>
  </header>`;
}

function pillRow(p, { date = null, showDate = false } = {}) {
  const b = branchOf(p);
  const read = !!store.state.read[p.id];
  const open = canRead(p.id);
  let lead;
  if (showDate && date) {
    const d = keyDate(date);
    lead = `<span class="row-date"><b>${d.getDate()}</b><small>${esc(new Intl.DateTimeFormat('it-IT', { month: 'short' }).format(d).replace('.', ''))}</small></span>`;
  } else {
    lead = `<span class="row-sym serif" aria-hidden="true">${esc(b.symbol)}</span>`;
  }
  const status = !open
    ? `<span class="row-status locked" aria-label="Non ancora sbloccata">${icon('lucchetto')}</span>`
    : read
      ? `<span class="row-status read" aria-label="Letta">${icon('spunta')}</span>`
      : '<span class="row-status unread" aria-label="Da leggere"><i></i></span>';
  return `<a class="row${open ? '' : ' is-locked'}" href="#/pillola/${esc(p.id)}">
    ${lead}
    <span class="row-main">
      <span class="row-title">${esc(p.title)}</span>
      <span class="row-sub"><span>${esc(b.name)}</span>${difficultyDots(p.difficulty)}<span>${p.readingTime} min</span></span>
    </span>
    ${status}
    ${icon('avanti', 'row-chev')}
  </a>`;
}

function emptyState({ ic, title, text, action = '' }) {
  return `<div class="empty">
    <div class="empty-ico">${icon(ic)}</div>
    <h2>${esc(title)}</h2>
    <p>${esc(text)}</p>
    ${action}
  </div>`;
}

// ====================================================================
// Pillola
// ====================================================================
function pillArticle(p, { date = null, context = 'detail' } = {}) {
  const s = store.state;
  const b = branchOf(p);
  const fav = !!s.favorites[p.id];
  const read = !!s.read[p.id];
  const exDone = !!s.exercises[p.id];
  const dates = daily.datesOf(s, p.id);
  const d = date || dates[0] || null;
  const kicker = d
    ? `Giorno ${daily.dayNumber(s, d)} · ${formatLong(d)}`
    : 'Anteprima · non ancora nel tuo percorso';

  const box = (key, label, body, cls) => (body ? `
    <section class="sec box ${cls}" id="sec-${key}">
      <h2 class="box-label">${label}</h2>
      <div class="prose">${rich(body)}</div>
    </section>` : '');
  const sec = (key, label, body) => (body ? `
    <section class="sec" id="sec-${key}">
      <h2 class="sec-label">${label}</h2>
      <div class="prose">${rich(body)}</div>
    </section>` : '');

  const conns = (p.connections || []).map((c) => {
    const target = c.pill && app.db.byId.get(c.pill);
    if (target) {
      const tb = branchOf(target);
      return `<li class="conn">
        <a class="conn-link" href="#/pillola/${esc(target.id)}">
          <span class="conn-sym serif" aria-hidden="true">${esc(tb.symbol)}</span>
          <span class="conn-title">${esc(target.title)}</span>
          ${canRead(target.id) ? icon('avanti', 'conn-chev') : icon('lucchetto', 'conn-chev')}
        </a>
        ${c.note ? `<p class="conn-note">${rich(c.note, { inline: true })}</p>` : ''}
      </li>`;
    }
    return `<li class="conn conn-static">
      <span class="conn-title">${esc(c.label || c.pill || '')}</span>
      ${c.note ? `<p class="conn-note">${rich(c.note, { inline: true })}</p>` : ''}
    </li>`;
  }).join('');

  const refs = (p.references || []).map((r) => `<li>${esc(r.author)}, <cite>${esc(r.title)}</cite>${r.publisher ? `, ${esc(r.publisher)}` : ''}${r.year ? `, ${esc(r.year)}` : ''}${r.edition ? ` (${esc(r.edition)})` : ''}${r.location ? ` — ${esc(r.location)}` : ''}.</li>`).join('');

  const prereq = (p.prerequisites || []).map((x) => `<li>${rich(x, { inline: true })}</li>`).join('');

  return `
  <article class="pill${context === 'today' ? ' pill-today' : ''}" data-pill="${esc(p.id)}">
    <header class="pill-head">
      <p class="pill-kicker">${esc(kicker)}</p>
      <a class="branch-chip" href="#/esplora/${esc(b.id)}"><span class="serif" aria-hidden="true">${esc(b.symbol)}</span>${esc(b.name)}</a>
      <h1 class="pill-title serif" ${context === 'detail' ? 'data-large-title' : ''}>${esc(p.title)}</h1>
      <div class="pill-meta">
        <span class="meta-item">${difficultyDots(p.difficulty)}<span>Livello ${p.difficulty}/5</span></span>
        <span class="meta-item">${icon('orologio')}<span>${p.readingTime} min di lettura</span></span>
        ${read ? `<span class="meta-item ok">${icon('spunta')}<span>Letta</span></span>` : ''}
      </div>
      <div class="pill-tools" role="toolbar" aria-label="Azioni sulla pillola">
        <button type="button" class="tool${fav ? ' on' : ''}" data-act="fav" aria-pressed="${fav}">${icon(fav ? 'preferitiPieno' : 'preferiti')}<span>${fav ? 'Salvata' : 'Salva'}</span></button>
        <button type="button" class="tool" data-act="share">${icon('condividi')}<span>Condividi</span></button>
        <button type="button" class="tool" data-act="focus">${icon('lettura')}<span>Lettura</span></button>
      </div>
    </header>

    ${prereq ? `<section class="sec prereq"><h2 class="sec-label">Prerequisiti</h2><ul class="prereq-list">${prereq}</ul></section>` : ''}
    ${sec('intro', 'Intuizione', p.intro)}
    ${box('definition', 'Definizione', p.definition, 'box-def')}
    ${box('statement', 'Enunciato', p.statement, 'box-thm')}
    ${sec('explanation', 'Spiegazione approfondita', p.explanation)}
    ${p.proof ? `
    <details class="sec proof" id="sec-proof">
      <summary><span class="sec-label">Dimostrazione</span><span class="proof-hint">Tocca per espandere</span>${icon('giu', 'proof-chev')}</summary>
      <div class="prose proof-body">${rich(p.proof)}<p class="qed" aria-label="Fine della dimostrazione">∎</p></div>
    </details>` : ''}
    ${sec('example', 'Esempio svolto', p.example)}
    ${box('counterexample', 'Controesempio', p.counterexample, 'box-warn')}
    ${sec('geometric', 'Interpretazione geometrica', p.geometric)}
    ${p.plot ? `<section class="sec" id="sec-plot"><h2 class="sec-label">Grafico interattivo</h2><div class="plot-host"></div></section>` : ''}
    ${sec('applications', 'Applicazioni', p.applications)}
    ${conns ? `<section class="sec" id="sec-connections"><h2 class="sec-label">Collegamenti</h2><ul class="conn-list">${conns}</ul></section>` : ''}
    ${p.exercise ? `
    <section class="sec exercise" id="sec-exercise">
      <h2 class="sec-label">Esercizio facoltativo</h2>
      <div class="prose">${rich(p.exercise.question)}</div>
      <div class="ex-actions">
        <button type="button" class="btn btn-secondary" data-act="solution" aria-expanded="false">Mostra la soluzione</button>
        <button type="button" class="btn btn-plain${exDone ? ' done' : ''}" data-act="exercise" aria-pressed="${exDone}">${exDone ? `${icon('spunta')} Esercizio svolto` : 'Segna come svolto'}</button>
      </div>
      <div class="solution" hidden>
        <h3 class="solution-label">Soluzione</h3>
        <div class="prose">${rich(p.exercise.solution)}</div>
      </div>
    </section>` : ''}
    ${refs ? `<section class="sec refs" id="sec-refs"><h2 class="sec-label">Riferimenti bibliografici</h2><ol class="ref-list">${refs}</ol></section>` : ''}

    <footer class="pill-end">
      <button type="button" class="btn btn-primary btn-wide${read ? ' done' : ''}" data-act="read" aria-pressed="${read}">${read ? `${icon('spunta')} Pillola letta` : 'Segna come letta'}</button>
      <p class="pill-time">Tempo stimato ${p.readingTime} min · tempo dedicato <span data-pilltime>${formatDuration(store.state.pillTime[p.id] || 0)}</span></p>
      <div class="end-sentinel" aria-hidden="true"></div>
    </footer>
  </article>`;
}

function setReadButton(root, p) {
  const read = !!store.state.read[p.id];
  const btn = $('[data-act="read"]', root);
  if (!btn) return;
  btn.classList.toggle('done', read);
  btn.setAttribute('aria-pressed', String(read));
  btn.innerHTML = read ? `${icon('spunta')} Pillola letta` : 'Segna come letta';
}

function markRead(p, value, { auto = false } = {}) {
  const already = !!store.state.read[p.id];
  if (value === already) return;
  store.update((s) => {
    if (value) { s.read[p.id] = new Date().toISOString(); bumpActivity(s, app.today, 'r', 1); } else { delete s.read[p.id]; bumpActivity(s, app.today, 'r', -1); }
  });
  if (value) toast(auto ? 'Hai raggiunto la fine: pillola segnata come letta.' : 'Pillola segnata come letta.');
}

function mountPill(root, p) {
  const art = $('article.pill', root);
  if (!art) return;
  app.timer.start(p.id);

  if (p.plot) {
    const host = $('.plot-host', art);
    try {
      const plot = mountPlot(host, p.plot);
      app.cleanup.push(() => plot.destroy());
    } catch (e) {
      console.error(e);
      host.innerHTML = '<p class="muted">Il grafico non può essere visualizzato.</p>';
    }
  }

  art.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'fav') {
      const on = !store.state.favorites[p.id];
      store.update((s) => { if (on) s.favorites[p.id] = new Date().toISOString(); else delete s.favorites[p.id]; });
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.innerHTML = `${icon(on ? 'preferitiPieno' : 'preferiti')}<span>${on ? 'Salvata' : 'Salva'}</span>`;
      toast(on ? 'Aggiunta ai preferiti.' : 'Rimossa dai preferiti.');
    } else if (act === 'share') {
      sharePill(p);
    } else if (act === 'focus') {
      enterFocus();
    } else if (act === 'solution') {
      const sol = $('.solution', art);
      const open = sol.hidden;
      sol.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? 'Nascondi la soluzione' : 'Mostra la soluzione';
    } else if (act === 'exercise') {
      const on = !store.state.exercises[p.id];
      store.update((s) => {
        if (on) { s.exercises[p.id] = new Date().toISOString(); bumpActivity(s, app.today, 'e', 1); } else { delete s.exercises[p.id]; bumpActivity(s, app.today, 'e', -1); }
      });
      btn.classList.toggle('done', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.innerHTML = on ? `${icon('spunta')} Esercizio svolto` : 'Segna come svolto';
      if (on) toast('Esercizio registrato nelle statistiche.');
    } else if (act === 'read') {
      markRead(p, !store.state.read[p.id]);
      setReadButton(art, p);
    }
  });

  // Lettura automatica: fine della pillola raggiunta dopo un tempo minimo di lettura.
  const threshold = Math.min(90, Math.round(p.readingTime * 60 * 0.3));
  let endSeen = false;
  const sentinel = $('.end-sentinel', art);
  if (sentinel && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(([en]) => { endSeen = en.isIntersecting; check(); });
    io.observe(sentinel);
    app.cleanup.push(() => io.disconnect());
  }
  const timeEl = $('[data-pilltime]', art);
  function check() {
    if (timeEl) timeEl.textContent = formatDuration(app.timer.secondsFor(p.id));
    if (endSeen && !store.state.read[p.id] && app.timer.secondsFor(p.id) >= threshold) {
      markRead(p, true, { auto: true });
      setReadButton(art, p);
    }
  }
  const iv = setInterval(check, 5000);
  app.cleanup.push(() => clearInterval(iv));
}

async function sharePill(p) {
  const base = location.href.split('#')[0];
  const url = `${base}#/pillola/${p.id}`;
  const b = branchOf(p);
  const intro = plain(p.intro);
  const text = `${p.title} (${b.name}). ${intro.length > 180 ? `${intro.slice(0, 177)}…` : intro}`;
  if (navigator.share) {
    try { await navigator.share({ title: `PiMate Daily · ${p.title}`, text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(`${p.title} — PiMate Daily\n${url}`);
    toast('Link della pillola copiato negli appunti.');
  } catch {
    openSheet({
      title: 'Condividi la pillola',
      html: `<p class="muted">Copia questo indirizzo:</p><input class="input" readonly value="${esc(url)}" aria-label="Indirizzo della pillola">`,
      onMount: (api) => { const i = $('input', api.body); i.focus(); i.select(); }
    });
  }
}

function enterFocus() {
  document.body.classList.add('focus-mode');
  $('#focus-exit').hidden = false;
  $('#focus-exit').focus({ preventScroll: true });
}
function exitFocus() {
  if (!document.body.classList.contains('focus-mode')) return;
  document.body.classList.remove('focus-mode');
  $('#focus-exit').hidden = true;
}

// ====================================================================
// Vista: Oggi
// ====================================================================
function viewToday(_arg, v) {
  setNav({ title: 'Oggi', actions: topActions() });
  const s = store.state;
  const entry = daily.todayEntry(s);
  if (!entry) {
    v.innerHTML = largeTitle('Oggi') + emptyState({ ic: 'libro', title: 'Nessuna pillola disponibile', text: 'Il database delle pillole è vuoto o non è stato caricato.' });
    return;
  }
  const p = app.db.byId.get(entry.id);
  const missed = daily.missedDates(s, app.db);
  const st = computeStats(s, app.db, app.today);
  v.innerHTML = `
    ${largeTitle('Oggi', esc(formatLong(app.today)))}
    <div class="today-strip">
      <div class="glass-card countdown">
        <span class="gc-label">${icon('orologio')}Prossima pillola tra</span>
        <span class="gc-value mono" data-countdown>--:--:--</span>
      </div>
      <a class="glass-card" href="#/statistiche">
        <span class="gc-label">${icon('fiamma')}Serie di studio</span>
        <span class="gc-value">${st.streak} ${st.streak === 1 ? 'giorno' : 'giorni'}</span>
      </a>
    </div>
    ${missed.length ? `
      <a class="banner" href="#/archivio/darecuperare">
        <span class="banner-ico">${icon('archivio')}</span>
        <span class="banner-text"><b>${missed.length === 1 ? '1 pillola da recuperare' : `${missed.length} pillole da recuperare`}</b>
        <small>Pillole dei giorni passati non ancora lette</small></span>
        ${icon('avanti', 'row-chev')}
      </a>` : ''}
    ${pillArticle(p, { date: entry.date, context: 'today' })}`;
  updateCountdown();
  mountPill(v, p);
}

function updateCountdown() {
  const els = document.querySelectorAll('[data-countdown]');
  if (!els.length) return;
  const ms = daily.msUntilMidnight(new Date());
  const t = Math.ceil(ms / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const txt = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  els.forEach((el) => { el.textContent = txt; el.setAttribute('aria-label', `${h} ore, ${m} minuti e ${sec} secondi`); });
}

function tickClock() {
  const real = daily.dateKey(new Date());
  if (app.db && real !== app.realDay) {
    const added = refreshDaily();
    if (added.length) {
      toast('È disponibile una nuova pillola.', { action: { label: 'Apri', fn: () => navigate('#/oggi') } });
      const r = parseHash();
      if (['oggi', 'archivio', 'esplora', 'statistiche'].includes(r.name)) onRoute({ force: true });
    }
  }
  updateCountdown();
}

// ====================================================================
// Vista: Pillola
// ====================================================================
function viewPill(id, v) {
  const p = id && app.db.byId.get(id);
  const backLabel = TABS.find((t) => t.id === app.lastTab)?.label || 'Indietro';
  setNav({ title: p ? p.title : 'Pillola', back: { label: backLabel, fallback: `#/${app.lastTab}` } });
  if (!p) {
    v.innerHTML = emptyState({ ic: 'info', title: 'Pillola non trovata', text: 'Il collegamento non corrisponde a nessuna pillola del database.', action: '<a class="btn btn-primary" href="#/oggi">Vai alla pillola di oggi</a>' });
    return;
  }
  if (!canRead(p.id)) {
    const b = branchOf(p);
    v.innerHTML = `
      <div class="locked">
        <div class="locked-ico">${icon('lucchetto')}</div>
        <p class="pill-kicker">${esc(b.name)} · Livello ${p.difficulty}/5</p>
        <h1 class="serif" data-large-title>${esc(p.title)}</h1>
        <p>Questa pillola non è ancora stata sbloccata. Il percorso giornaliero la proporrà in uno dei prossimi giorni, alternando le materie.</p>
        <div class="locked-actions">
          <button type="button" class="btn btn-primary" data-preview>Mostra un'anteprima</button>
          <a class="btn btn-plain" href="#/impostazioni">Modalità enciclopedia</a>
        </div>
      </div>`;
    $('[data-preview]', v).addEventListener('click', () => { app.preview.add(p.id); onRoute({ force: true }); });
    return;
  }
  v.innerHTML = pillArticle(p, { context: 'detail' });
  mountPill(v, p);
}

// ====================================================================
// Vista: Archivio (elenco, ricerca, filtri, calendario)
// ====================================================================
function viewArchive(arg, v) {
  setNav({ title: 'Archivio', actions: topActions() });
  const a = app.archive;
  if (arg === 'darecuperare') { a.status = 'missed'; a.mode = 'list'; a.q = ''; }
  const hist = daily.history(store.state, app.db);
  if (!a.month) a.month = new Date(keyDate(app.today).getFullYear(), keyDate(app.today).getMonth(), 1);
  const branchOpts = app.db.branches.map((b) => `<option value="${esc(b.id)}"${a.branch === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
  v.innerHTML = `
    ${largeTitle('Archivio', hist.length ? `${hist.length} ${hist.length === 1 ? 'pillola sbloccata' : 'pillole sbloccate'} dal ${esc(formatFull(store.state.startDate).toLowerCase())}` : '')}
    <div class="search-field">
      ${icon('cerca')}
      <input type="search" id="archive-q" placeholder="Cerca teoremi, definizioni, simboli…" value="${esc(a.q)}" aria-label="Cerca nelle pillole e nel glossario" autocomplete="off" enterkeyhint="search">
    </div>
    <div class="seg" role="tablist" aria-label="Visualizzazione">
      <button type="button" role="tab" data-mode="list" aria-selected="${a.mode === 'list'}">${icon('elenco')}Elenco</button>
      <button type="button" role="tab" data-mode="calendar" aria-selected="${a.mode === 'calendar'}">${icon('calendario')}Calendario</button>
    </div>
    <div class="filters" ${a.mode === 'calendar' ? 'hidden' : ''}>
      <label class="select"><span class="sr-only">Materia</span>
        <select id="f-branch"><option value="">Tutte le materie</option>${branchOpts}</select>${icon('giu')}
      </label>
      <label class="select"><span class="sr-only">Stato</span>
        <select id="f-status">
          <option value="all"${a.status === 'all' ? ' selected' : ''}>Tutte</option>
          <option value="unread"${a.status === 'unread' ? ' selected' : ''}>Da leggere</option>
          <option value="read"${a.status === 'read' ? ' selected' : ''}>Lette</option>
          <option value="missed"${a.status === 'missed' ? ' selected' : ''}>Da recuperare</option>
        </select>${icon('giu')}
      </label>
      <div class="chips" role="group" aria-label="Difficoltà">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="chip${a.diff === n ? ' on' : ''}" data-diff="${n}" aria-pressed="${a.diff === n}" aria-label="Difficoltà ${n}">${n}</button>`).join('')}
      </div>
    </div>
    <div id="archive-results" aria-live="polite"></div>`;

  const results = $('#archive-results', v);
  const render = () => {
    $('.filters', v).hidden = a.mode === 'calendar' || !!a.q.trim();
    if (a.q.trim()) results.innerHTML = archiveSearch(a.q);
    else if (a.mode === 'calendar') results.innerHTML = archiveCalendar();
    else results.innerHTML = archiveList(hist);
  };
  render();

  let t = null;
  $('#archive-q', v).addEventListener('input', (e) => { a.q = e.target.value; clearTimeout(t); t = setTimeout(render, 120); });
  $('#f-branch', v).addEventListener('change', (e) => { a.branch = e.target.value; render(); });
  $('#f-status', v).addEventListener('change', (e) => { a.status = e.target.value; render(); });
  v.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => {
    const n = Number(b.dataset.diff);
    a.diff = a.diff === n ? 0 : n;
    v.querySelectorAll('[data-diff]').forEach((x) => { const on = Number(x.dataset.diff) === a.diff; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    render();
  }));
  v.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    a.mode = b.dataset.mode;
    v.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.mode === a.mode)));
    render();
  }));
  results.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-month]');
    if (nav) { a.month = new Date(a.month.getFullYear(), a.month.getMonth() + Number(nav.dataset.month), 1); render(); return; }
    const reset = e.target.closest('[data-reset]');
    if (reset) { a.branch = ''; a.diff = 0; a.status = 'all'; onRoute({ force: true }); }
  });
}

function archiveList(hist) {
  const a = app.archive;
  const s = store.state;
  const rows = hist.filter(([d, id]) => {
    const p = app.db.byId.get(id);
    if (a.branch && p.branch !== a.branch) return false;
    if (a.diff && p.difficulty !== a.diff) return false;
    if (a.status === 'read' && !s.read[id]) return false;
    if (a.status === 'unread' && s.read[id]) return false;
    if (a.status === 'missed' && (s.read[id] || d >= app.today)) return false;
    return true;
  });
  if (!rows.length) {
    const filtered = a.branch || a.diff || a.status !== 'all';
    return emptyState({
      ic: filtered ? 'filtro' : 'archivio',
      title: filtered ? (a.status === 'missed' ? 'Nessuna pillola da recuperare' : 'Nessun risultato con questi filtri') : 'L’archivio è vuoto',
      text: filtered ? 'Modifica o azzera i filtri per vedere le altre pillole.' : 'Le pillole dei giorni passati compariranno qui.',
      action: filtered ? '<button type="button" class="btn btn-secondary" data-reset>Azzera i filtri</button>' : ''
    });
  }
  let html = '';
  let month = '';
  for (const [d, id] of rows) {
    const m = formatMonth(keyDate(d));
    if (m !== month) { if (month) html += '</div>'; html += `<h2 class="group-label">${esc(m)}</h2><div class="list">`; month = m; }
    html += pillRow(app.db.byId.get(id), { date: d, showDate: true });
  }
  return `${html}</div>`;
}

function archiveSearch(q) {
  const allowed = store.state.settings.encyclopedia ? null : new Set([...unlocked(), ...app.preview]);
  const res = search(app.index, q, { allowed });
  const s = store.state;
  const pills = res.pills.map((r) => {
    const p = app.db.byId.get(r.id);
    const d = daily.datesOf(s, p.id)[0];
    return pillRow(p, { date: d, showDate: !!d });
  }).join('');
  const terms = res.terms.map((r) => {
    const t = app.db.termById.get(r.id);
    return `<a class="row" href="#/glossario/${esc(t.id)}" data-term="${esc(t.id)}">
      <span class="row-sym serif" aria-hidden="true">${icon('glossario')}</span>
      <span class="row-main"><span class="row-title">${esc(t.term)}</span><span class="row-sub">${excerpt(t.definition, 14)}</span></span>
      ${icon('avanti', 'row-chev')}
    </a>`;
  }).join('');
  if (!pills && !terms) {
    return emptyState({ ic: 'cerca', title: 'Nessun risultato', text: `Nessuna pillola sbloccata o voce del glossario contiene “${q.trim()}”. Prova con un sinonimo o un termine più generale.` });
  }
  return `${pills ? `<h2 class="group-label">Pillole · ${res.pills.length}</h2><div class="list">${pills}</div>` : ''}
    ${terms ? `<h2 class="group-label">Nel glossario · ${res.terms.length}</h2><div class="list">${terms}</div>` : ''}
    ${!store.state.settings.encyclopedia ? '<p class="footnote">La ricerca include le pillole già sbloccate. Attiva la modalità enciclopedia per cercare in tutto il database.</p>' : ''}`;
}

function archiveCalendar() {
  const a = app.archive;
  const s = store.state;
  const y = a.month.getFullYear();
  const m = a.month.getMonth();
  const first = new Date(y, m, 1);
  const daysIn = new Date(y, m + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const start = keyDate(s.startDate || app.today);
  const minMonth = new Date(start.getFullYear(), start.getMonth(), 1);
  const maxMonth = new Date(keyDate(app.today).getFullYear(), keyDate(app.today).getMonth(), 1);
  let cells = '';
  for (let i = 0; i < offset; i++) cells += '<span class="cal-cell empty"></span>';
  for (let d = 1; d <= daysIn; d++) {
    const key = daily.dateKey(new Date(y, m, d));
    const id = key <= app.today ? s.assignments[key] : null;
    const p = id && app.db.byId.get(id);
    const isToday = key === app.today;
    if (p) {
      const read = !!s.read[id];
      cells += `<a class="cal-cell has${read ? ' read' : ''}${isToday ? ' today' : ''}" href="#/pillola/${esc(id)}" aria-label="${esc(`${formatLong(key)}: ${p.title}${read ? ', letta' : ', da leggere'}`)}">
        <span class="cal-num">${d}</span><span class="cal-sym serif">${esc(branchOf(p).symbol)}</span></a>`;
    } else {
      cells += `<span class="cal-cell${key > app.today ? ' future' : ' none'}${isToday ? ' today' : ''}"><span class="cal-num">${d}</span></span>`;
    }
  }
  const wd = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((x) => `<span>${x}</span>`).join('');
  return `
    <section class="card cal">
      <header class="cal-head">
        <button type="button" class="icon-btn" data-month="-1" aria-label="Mese precedente" ${first <= minMonth ? 'disabled' : ''}>${icon('indietro')}</button>
        <h2>${esc(formatMonth(first))}</h2>
        <button type="button" class="icon-btn" data-month="1" aria-label="Mese successivo" ${first >= maxMonth ? 'disabled' : ''}>${icon('avanti')}</button>
      </header>
      <div class="cal-grid cal-wd" aria-hidden="true">${wd}</div>
      <div class="cal-grid">${cells}</div>
      <p class="cal-legend"><span><i class="lg read"></i>Letta</span><span><i class="lg unread"></i>Da leggere</span><span><i class="lg today"></i>Oggi</span></p>
    </section>`;
}

// ====================================================================
// Vista: Esplora e branca
// ====================================================================
function viewExplore(arg, v) {
  if (arg) { viewBranch(arg, v); return; }
  setNav({ title: 'Esplora', actions: topActions() });
  const s = store.state;
  const un = unlocked();
  const cards = app.db.branches.map((b) => {
    const pills = app.db.pills.filter((p) => p.branch === b.id);
    const read = pills.filter((p) => s.read[p.id]).length;
    const open = pills.filter((p) => un.has(p.id)).length;
    const pct = pills.length ? Math.round((read / pills.length) * 100) : 0;
    return `<a class="branch-card" href="#/esplora/${esc(b.id)}">
      <span class="bc-sym serif" aria-hidden="true">${esc(b.symbol)}</span>
      <span class="bc-name">${esc(b.name)}</span>
      <span class="bc-meta">${pills.length} ${pills.length === 1 ? 'pillola' : 'pillole'} · ${open} sbloccate</span>
      <span class="meter" role="img" aria-label="${read} lette su ${pills.length}"><span style="width:${pct}%"></span></span>
    </a>`;
  }).join('');
  v.innerHTML = `
    ${largeTitle('Esplora', `${app.db.branches.length} branche · ${app.db.pills.length} pillole · ${app.db.glossary.length} voci di glossario`)}
    <p class="lede">Le grandi aree della matematica universitaria. Ogni branca raccoglie le sue pillole in ordine di difficoltà e i termini del glossario collegati.</p>
    <div class="branch-grid">${cards}</div>`;
}

function viewBranch(id, v) {
  const b = app.db.branchById.get(id);
  setNav({ title: b ? b.name : 'Branca', back: { label: 'Esplora', fallback: '#/esplora' } });
  if (!b) { v.innerHTML = emptyState({ ic: 'info', title: 'Branca non trovata', text: 'Il collegamento non corrisponde a nessuna branca.' }); return; }
  const pills = app.db.pills.filter((p) => p.branch === b.id).sort((x, y) => x.difficulty - y.difficulty || x.order - y.order);
  const read = pills.filter((p) => store.state.read[p.id]).length;
  const terms = app.db.glossary.filter((t) => t.branch === b.id);
  v.innerHTML = `
    <header class="branch-hero">
      <span class="bh-sym serif" aria-hidden="true">${esc(b.symbol)}</span>
      <h1 data-large-title>${esc(b.name)}</h1>
      <p>${esc(b.description || '')}</p>
      <div class="bh-stats"><span><b>${pills.length}</b> pillole</span><span><b>${read}</b> lette</span><span><b>${terms.length}</b> termini</span></div>
    </header>
    <h2 class="group-label">Pillole</h2>
    <div class="list">${pills.map((p) => pillRow(p)).join('') || '<p class="muted pad">Nessuna pillola in questa branca per ora.</p>'}</div>
    ${terms.length ? `<h2 class="group-label">Termini del glossario</h2>
    <div class="term-chips">${terms.map((t) => `<a class="chip chip-link" href="#/glossario/${esc(t.id)}" data-term="${esc(t.id)}">${esc(t.term)}</a>`).join('')}</div>` : ''}`;
}

// ====================================================================
// Vista: Preferiti
// ====================================================================
function viewFavorites(_arg, v) {
  setNav({ title: 'Preferiti', actions: topActions() });
  const favs = Object.entries(store.state.favorites)
    .filter(([id]) => app.db.byId.has(id))
    .sort((a, b) => (a[1] < b[1] ? 1 : -1));
  v.innerHTML = largeTitle('Preferiti', favs.length ? `${favs.length} ${favs.length === 1 ? 'pillola salvata' : 'pillole salvate'}` : '')
    + (favs.length
      ? `<div class="list">${favs.map(([id]) => pillRow(app.db.byId.get(id))).join('')}</div>`
      : emptyState({ ic: 'preferiti', title: 'Nessuna pillola salvata', text: 'Tocca “Salva” in una pillola per ritrovarla qui, anche offline.', action: '<a class="btn btn-primary" href="#/oggi">Vai alla pillola di oggi</a>' }));
}

// ====================================================================
// Vista: Glossario
// ====================================================================
function viewGlossary(arg, v) {
  setNav({ title: 'Glossario', actions: topActions() });
  v.innerHTML = `
    ${largeTitle('Glossario', `${app.db.glossary.length} termini della matematica universitaria`)}
    <div class="search-field">
      ${icon('cerca')}
      <input type="search" id="gloss-q" placeholder="Cerca un termine" value="${esc(app.glossaryQ)}" aria-label="Cerca nel glossario" autocomplete="off" enterkeyhint="search">
    </div>
    <div id="gloss-list"></div>`;
  const list = $('#gloss-list', v);
  const render = () => {
    const q = normalize(app.glossaryQ);
    const items = app.db.glossary.filter((t) => !q || normalize(`${t.term} ${plain(t.definition)}`).includes(q));
    if (!items.length) { list.innerHTML = emptyState({ ic: 'cerca', title: 'Nessun termine trovato', text: 'Prova con una parola diversa o più breve.' }); return; }
    let html = '';
    let letter = '';
    for (const t of items) {
      const L = normalize(t.term).charAt(0).toUpperCase() || '#';
      if (L !== letter) { if (letter) html += '</div>'; html += `<h2 class="group-label letter">${esc(L)}</h2><div class="list">`; letter = L; }
      const b = app.db.branchById.get(t.branch);
      html += `<a class="row" href="#/glossario/${esc(t.id)}" data-term="${esc(t.id)}">
        <span class="row-main"><span class="row-title">${esc(t.term)}</span><span class="row-sub">${esc(b ? b.name : '')}</span></span>
        ${icon('avanti', 'row-chev')}
      </a>`;
    }
    list.innerHTML = `${html}</div>`;
  };
  render();
  $('#gloss-q', v).addEventListener('input', (e) => { app.glossaryQ = e.target.value; render(); });
  if (arg && app.db.termById.has(arg)) setTimeout(() => openTerm(arg), 60);
}

function termBody(id) {
  const t = app.db.termById.get(id);
  const b = app.db.branchById.get(t.branch);
  const see = (t.see || []).filter((x) => app.db.termById.has(x));
  const related = [...(app.db.termPills.get(id) || [])].map((pid) => app.db.byId.get(pid)).filter(Boolean);
  return `
    ${b ? `<a class="branch-chip" href="#/esplora/${esc(b.id)}"><span class="serif" aria-hidden="true">${esc(b.symbol)}</span>${esc(b.name)}</a>` : ''}
    <div class="prose term-def">${rich(t.definition)}</div>
    ${see.length ? `<h3 class="sheet-sub">Vedi anche</h3><div class="term-chips">${see.map((x) => `<button type="button" class="chip chip-link" data-term="${esc(x)}">${esc(app.db.termById.get(x).term)}</button>`).join('')}</div>` : ''}
    ${related.length ? `<h3 class="sheet-sub">Pillole correlate</h3><div class="list">${related.map((p) => pillRow(p)).join('')}</div>` : ''}`;
}

function openTerm(id) {
  const t = app.db.termById.get(id);
  if (!t) return;
  openSheet({
    title: t.term,
    label: `Glossario: ${t.term}`,
    html: termBody(id),
    onMount: (api) => {
      api.body.addEventListener('click', (e) => {
        const chip = e.target.closest('button[data-term]');
        if (chip) {
          e.preventDefault();
          e.stopPropagation();
          const nt = app.db.termById.get(chip.dataset.term);
          api.setTitle(nt.term);
          api.body.innerHTML = termBody(nt.id);
          api.body.scrollTop = 0;
        }
      });
    }
  });
}

// ====================================================================
// Vista: Statistiche
// ====================================================================
function viewStats(_arg, v) {
  setNav({ title: 'Statistiche', back: { label: TABS.find((t) => t.id === app.lastTab)?.label || 'Oggi', fallback: `#/${app.lastTab}` } });
  v.innerHTML = `${largeTitle('Statistiche', store.state.startDate ? `Percorso iniziato ${esc(formatFull(store.state.startDate).toLowerCase())}` : '')}<div id="stats-root" class="stats"></div>`;
  app.timer.flush();
  renderStatistics($('#stats-root', v), { state: store.state, db: app.db, today: app.today });
}

// ====================================================================
// Vista: Impostazioni
// ====================================================================
function viewSettings(_arg, v) {
  setNav({ title: 'Impostazioni', back: { label: TABS.find((t) => t.id === app.lastTab)?.label || 'Oggi', fallback: `#/${app.lastTab}` } });
  const st = store.state.settings;
  const sup = notify.support();
  const prefCount = st.branches.length;
  const seg = (name, value, options) => `<div class="seg seg-sm" role="radiogroup" aria-label="${esc(name)}">${options.map(([val, label]) => `<button type="button" role="radio" data-set="${esc(name)}" data-val="${esc(val)}" aria-checked="${String(val) === String(value)}">${esc(label)}</button>`).join('')}</div>`;
  v.innerHTML = `
    ${largeTitle('Impostazioni')}

    <h2 class="group-label">Aspetto</h2>
    <div class="group">
      <div class="cell cell-col">
        <span class="cell-label">Tema</span>
        ${seg('theme', st.theme, [['dark', 'Scuro'], ['light', 'Chiaro'], ['auto', 'Sistema']])}
      </div>
      <div class="cell cell-col">
        <label class="cell-label" for="s-scale">Dimensione del testo <span class="muted" id="s-scale-val">${Math.round(st.textScale * 100)}%</span></label>
        <div class="range-row"><span class="aa small" aria-hidden="true">A</span><input type="range" id="s-scale" min="0.85" max="1.35" step="0.05" value="${st.textScale}"><span class="aa big" aria-hidden="true">A</span></div>
        <p class="scale-preview prose">Sia $f\\colon [a,b]\\to\\R$ continua: allora $f$ assume un massimo e un minimo.</p>
      </div>
    </div>

    <h2 class="group-label">Studio</h2>
    <div class="group">
      <div class="cell cell-col">
        <span class="cell-label">Difficoltà preferita</span>
        ${seg('difficulty', st.difficulty, [[0, 'Tutte'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']])}
      </div>
      <button type="button" class="cell cell-btn" data-open="branches">
        <span class="cell-label">Materie preferite</span>
        <span class="cell-value">${prefCount ? `${prefCount} selezionate` : 'Nessuna'}</span>${icon('avanti', 'row-chev')}
      </button>
      <label class="cell">
        <span class="cell-label">Modalità enciclopedia<small>Consente di leggere anche le pillole non ancora sbloccate</small></span>
        <input type="checkbox" class="switch" id="s-encyclopedia" ${st.encyclopedia ? 'checked' : ''}>
      </label>
    </div>
    <p class="footnote">Difficoltà e materie preferite orientano la scelta delle prossime pillole; quelle già assegnate non cambiano.</p>

    <h2 class="group-label">Notifiche</h2>
    <div class="group">
      <label class="cell">
        <span class="cell-label">Promemoria giornaliero</span>
        <input type="checkbox" class="switch" id="s-notify" ${st.notifyEnabled && sup.permission === 'granted' ? 'checked' : ''} ${sup.notification ? '' : 'disabled'}>
      </label>
      <label class="cell">
        <span class="cell-label">Orario</span>
        <input type="time" id="s-time" class="time-input" value="${esc(st.notifyTime)}">
      </label>
      <button type="button" class="cell cell-btn" data-act="test-notify" ${sup.notification ? '' : 'disabled'}>
        <span class="cell-label accent">Invia una notifica di prova</span>
      </button>
    </div>
    <p class="footnote" id="notify-status">${esc(notify.statusText(store.state))}</p>

    <h2 class="group-label">Widget</h2>
    <div class="group">
      <div class="cell cell-col">
        <span class="cell-label">Il tuo codice del widget</span>
        <code class="widget-code" id="widget-code">${esc(widgetCode())}</code>
        <div class="ex-actions">
          <button type="button" class="btn btn-secondary" data-act="copy-code">Copia il codice</button>
          <button type="button" class="btn btn-plain" data-act="copy-script">Copia lo script</button>
        </div>
      </div>
      <button type="button" class="cell cell-btn" data-open="widget">${icon('telefono')}<span class="cell-label">Come aggiungere il widget</span>${icon('avanti', 'row-chev')}</button>
    </div>
    <p class="footnote">Il widget per la schermata Home e la schermata di blocco usa l'app gratuita Scriptable e mostra la stessa pillola dell'app. Se cambi difficoltà o materie preferite, copia di nuovo il codice nel widget.</p>

    <h2 class="group-label">Dati</h2>
    <div class="group">
      <button type="button" class="cell cell-btn" data-act="export">${icon('esporta')}<span class="cell-label">Esporta i progressi</span></button>
      <label class="cell cell-btn" for="s-import">${icon('importa')}<span class="cell-label">Importa i progressi</span></label>
      <input type="file" id="s-import" accept="application/json,.json" class="sr-only">
      <button type="button" class="cell cell-btn danger" data-act="reset">${icon('cestino')}<span class="cell-label">Azzera i progressi</span></button>
    </div>
    <p class="footnote">I progressi sono salvati solo su questo dispositivo. Esportali periodicamente per conservarli o trasferirli.${store.available ? '' : ' Attenzione: il salvataggio locale non è disponibile in questa modalità di navigazione.'}</p>

    <h2 class="group-label">Informazioni</h2>
    <div class="group">
      <div class="cell"><span class="cell-label">Versione</span><span class="cell-value">${esc(APP_VERSION)} · contenuti ${esc(app.db.version)}</span></div>
      <div class="cell"><span class="cell-label">Pillole nel database</span><span class="cell-value">${app.db.pills.length}</span></div>
      <div class="cell"><span class="cell-label">Inizio del percorso</span><span class="cell-value">${store.state.startDate ? esc(formatFull(store.state.startDate)) : '—'}</span></div>
      <button type="button" class="cell cell-btn" data-open="install">${icon('telefono')}<span class="cell-label">Installa su iPhone</span>${icon('avanti', 'row-chev')}</button>
    </div>
    <p class="footnote center">PiMate Daily · matematica universitaria, una pillola al giorno.</p>`;

  prefetchWidgetScript();

  // Segmenti (tema, difficoltà).
  v.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => {
    const key = b.dataset.set;
    const val = key === 'difficulty' ? Number(b.dataset.val) : b.dataset.val;
    store.update((s) => {
      s.settings[key] = val;
      if (key === 'difficulty') daily.recordPrefs(s, app.today);
    });
    if (key === 'difficulty') refreshWidgetCode(v);
    v.querySelectorAll(`[data-set="${key}"]`).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    if (key === 'theme') applyTheme();
  }));

  const scale = $('#s-scale', v);
  scale.addEventListener('input', () => {
    const val = Number(scale.value);
    store.update((s) => { s.settings.textScale = val; }, { silent: true });
    $('#s-scale-val', v).textContent = `${Math.round(val * 100)}%`;
    applyTextScale();
  });
  $('.scale-preview', v).innerHTML = rich('Sia $f\\colon [a,b]\\to\\R$ continua: allora $f$ assume un massimo e un minimo assoluti su $[a,b]$.', { inline: true });

  $('#s-encyclopedia', v).addEventListener('change', (e) => {
    store.update((s) => { s.settings.encyclopedia = e.target.checked; });
    toast(e.target.checked ? 'Modalità enciclopedia attiva: tutte le pillole sono leggibili.' : 'Modalità enciclopedia disattivata.');
  });

  const statusEl = $('#notify-status', v);
  const refreshStatus = () => { statusEl.textContent = notify.statusText(store.state); };
  $('#s-notify', v).addEventListener('change', async (e) => {
    const box = e.target;
    box.disabled = true;
    try {
      if (box.checked) {
        const mode = await notify.enable(store);
        toast(mode === 'push' ? 'Notifiche push attivate.' : 'Promemoria attivato.');
      } else {
        await notify.disable(store);
        toast('Promemoria disattivato.');
      }
    } catch (err) {
      box.checked = false;
      store.update((s) => { s.settings.notifyEnabled = false; });
      toast(err.message || 'Impossibile attivare le notifiche.');
    } finally {
      box.disabled = false;
      refreshStatus();
      notify.scheduleLocal(store, notificationMessage);
    }
  });
  $('#s-time', v).addEventListener('change', async (e) => {
    if (!/^\d{2}:\d{2}$/.test(e.target.value)) return;
    store.update((s) => { s.settings.notifyTime = e.target.value; });
    try { await notify.syncTime(store); } catch (err) { toast(err.message || 'Impossibile aggiornare il server delle notifiche.'); }
    notify.scheduleLocal(store, notificationMessage);
    refreshStatus();
  });

  v.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act],[data-open]');
    if (!t) return;
    if (t.dataset.open === 'branches') openBranchPrefs(v);
    else if (t.dataset.open === 'install') openInstallHelp();
    else if (t.dataset.open === 'widget') openWidgetHelp();
    else if (t.dataset.act === 'copy-code') copyText(widgetCode(), 'Codice del widget copiato.');
    else if (t.dataset.act === 'copy-script') copyWidgetScript();
    else if (t.dataset.act === 'test-notify') {
      if (notify.support().permission !== 'granted') {
        try { await Notification.requestPermission(); } catch { /* ignorato */ }
      }
      const msg = notificationMessage();
      const ok = await notify.showNotification(msg.title, msg.body).catch(() => false);
      toast(ok ? 'Notifica di prova inviata.' : 'Permesso per le notifiche non concesso.');
      refreshStatus();
    } else if (t.dataset.act === 'export') {
      app.timer.flush();
      const name = `pimate-progressi-${app.today}.json`;
      const res = await downloadText(name, store.exportData({ contentVersion: app.db.version }));
      if (res !== 'aborted') toast(`File ${name} pronto.`);
    } else if (t.dataset.act === 'reset') {
      const ok = await confirmDialog({
        title: 'Azzerare i progressi?',
        message: 'Verranno eliminati pillole lette, preferiti, esercizi, statistiche e calendario. Le impostazioni restano. L’operazione non si può annullare: se vuoi conservarli, esportali prima.',
        confirmLabel: 'Azzera i progressi',
        destructive: true
      });
      if (ok) {
        store.reset();
        app.preview.clear();
        refreshDaily();
        toast('Progressi azzerati. Il percorso ricomincia da oggi.');
        navigate('#/oggi', { replace: true });
      }
    }
  });

  $('#s-import', v).addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const ok = await confirmDialog({
      title: 'Importare i progressi?',
      message: `I progressi attuali verranno sostituiti con quelli del file “${file.name}”.`,
      confirmLabel: 'Sostituisci i progressi'
    });
    if (!ok) return;
    try {
      store.importData(text);
      refreshDaily();
      applyTheme();
      applyTextScale();
      toast('Progressi importati.');
      onRoute({ force: true });
    } catch (err) {
      toast(err.message || 'Impossibile leggere il file.');
    }
  });
}

function openBranchPrefs(settingsView) {
  const sel = new Set(store.state.settings.branches);
  openSheet({
    title: 'Materie preferite',
    html: `<p class="muted">Le materie selezionate compariranno più spesso nel percorso giornaliero.</p>
      <div class="group">${app.db.branches.map((b) => `
        <label class="cell">
          <span class="cell-label"><span class="serif pref-sym" aria-hidden="true">${esc(b.symbol)}</span>${esc(b.name)}</span>
          <input type="checkbox" class="check" value="${esc(b.id)}" ${sel.has(b.id) ? 'checked' : ''}>
        </label>`).join('')}</div>`,
    onMount: (api) => {
      api.body.addEventListener('change', (e) => {
        if (!e.target.matches('input[type=checkbox]')) return;
        if (e.target.checked) sel.add(e.target.value); else sel.delete(e.target.value);
        store.update((s) => { s.settings.branches = [...sel]; daily.recordPrefs(s, app.today); });
        const cv = $('[data-open="branches"] .cell-value', settingsView);
        if (cv) cv.textContent = sel.size ? `${sel.size} selezionate` : 'Nessuna';
        refreshWidgetCode(settingsView);
      });
    }
  });
}

// ---------- Widget (Scriptable) ----------
const appBaseUrl = () => new URL('./', location.href).href;
function widgetCode() { return daily.encodeWidgetCode(appBaseUrl(), store.state); }
function refreshWidgetCode(root) {
  const el = root && $('#widget-code', root);
  if (el) el.textContent = widgetCode();
}

let widgetScriptText = null;
function prefetchWidgetScript() {
  if (widgetScriptText) return;
  fetch('widget/pimate-widget.js').then((r) => (r.ok ? r.text() : null)).then((t) => { if (t) widgetScriptText = t; }).catch(() => {});
}

async function copyText(text, okMessage) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMessage);
  } catch {
    openSheet({
      title: 'Copia manualmente',
      html: `<p class="muted">Tieni premuto sul testo, scegli “Seleziona tutto” e poi “Copia”.</p><textarea class="input code-area" readonly rows="6">${esc(text)}</textarea>`,
      onMount: (api) => { const ta = $('textarea', api.body); ta.focus(); ta.select(); }
    });
  }
}

function copyWidgetScript() {
  if (widgetScriptText) { copyText(widgetScriptText, 'Script copiato: incollalo in un nuovo script di Scriptable.'); return; }
  // Safari richiede che la copia avvenga nel gesto dell'utente: ClipboardItem accetta una promessa.
  if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
    const blob = fetch('widget/pimate-widget.js').then((r) => r.text()).then((t) => { widgetScriptText = t; return new Blob([t], { type: 'text/plain' }); });
    navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
      .then(() => toast('Script copiato: incollalo in un nuovo script di Scriptable.'))
      .catch(() => blob.then((b) => b.text()).then((t) => copyText(t, 'Script copiato.')).catch(() => toast('Impossibile scaricare lo script: controlla la connessione.')));
    return;
  }
  fetch('widget/pimate-widget.js').then((r) => r.text()).then((t) => { widgetScriptText = t; copyText(t, 'Script copiato.'); })
    .catch(() => toast('Impossibile scaricare lo script: controlla la connessione.'));
}

function openWidgetHelp() {
  openSheet({
    title: 'Widget di PiMate',
    html: `
      <p class="muted">iOS non consente alle app web di creare widget. Il widget di PiMate usa <b>Scriptable</b>, un'app gratuita dell'App Store che crea widget a partire da uno script.</p>
      <ol class="steps">
        <li>Installa <b>Scriptable</b> dall'App Store.</li>
        <li>Torna qui e tocca <b>Copia lo script</b>. Apri Scriptable, tocca <b>+</b> in alto a destra e incolla. Tocca il titolo in alto, chiamalo <b>PiMate</b> e tocca <b>Fine</b>.</li>
        <li>Torna qui e tocca <b>Copia il codice</b>.</li>
        <li>Sulla schermata Home tieni premuto su uno spazio vuoto, tocca <b>Modifica → Aggiungi widget</b>, cerca <b>Scriptable</b>, scegli la dimensione (piccolo, medio o grande) e tocca <b>Aggiungi widget</b>.</li>
        <li>Tieni premuto sul nuovo widget e scegli <b>Modifica widget</b>: in <b>Script</b> scegli <b>PiMate</b>, in <b>Parameter</b> incolla il codice.</li>
        <li>Per la schermata di blocco: tieni premuto sulla schermata di blocco, tocca <b>Personalizza → Schermata di blocco</b>, tocca l'area dei widget, aggiungi <b>Scriptable</b> e configuralo allo stesso modo.</li>
      </ol>
      <p class="muted">Il widget mostra la pillola del giorno, la branca, la difficoltà e il conto alla rovescia. Toccandolo si apre la pillola in Safari: per registrare letture e statistiche apri PiMate dall'icona π. iOS aggiorna i widget a sua discrezione, di solito poco dopo la mezzanotte.</p>
      <p class="muted">Se cambi difficoltà o materie preferite, il codice cambia: copialo di nuovo nel parametro del widget.</p>
      <a class="btn btn-plain btn-wide" href="widget/pimate-widget.js" target="_blank" rel="noopener">Apri lo script in Safari</a>`
  });
}

function openInstallHelp() {
  const sup = notify.support();
  openSheet({
    title: 'Installa su iPhone',
    html: `
      ${sup.standalone ? '<p class="note-ok">PiMate Daily è già in esecuzione come app installata.</p>' : ''}
      <ol class="steps">
        <li>Apri questa pagina in <b>Safari</b>.</li>
        <li>Tocca il pulsante <b>Condividi</b> ${icon('condividi', 'inline-ico')} nella barra di Safari.</li>
        <li>Scorri e scegli <b>Aggiungi alla schermata Home</b>. Se presente, lascia attiva l'opzione <b>Apri come app web</b>.</li>
        <li>Conferma con <b>Aggiungi</b>: l'icona π comparirà nella schermata Home.</li>
        <li>Apri l'app dall'icona con la connessione attiva: i contenuti vengono salvati per l'uso offline.</li>
      </ol>
      <p class="muted">Le notifiche su iPhone richiedono iOS 16.4 o successivo e funzionano solo nell'app aperta dalla schermata Home.</p>`
  });
}

function viewNotFound(_arg, v) {
  setNav({ title: 'Pagina non trovata', back: { label: 'Oggi', fallback: '#/oggi' } });
  v.innerHTML = emptyState({ ic: 'info', title: 'Pagina non trovata', text: 'L’indirizzo non corrisponde a nessuna sezione dell’app.', action: '<a class="btn btn-primary" href="#/oggi">Vai a Oggi</a>' });
}

function notificationMessage() {
  const e = daily.todayEntry(store.state);
  const p = e && app.db.byId.get(e.id);
  return p
    ? { title: 'La pillola di oggi è pronta', body: `${p.title} · ${branchOf(p).name}` }
    : { title: 'PiMate Daily', body: 'La pillola di oggi è pronta.' };
}

// ====================================================================
// Eventi globali
// ====================================================================
function onDocClick(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const back = e.target.closest('[data-back]');
  if (back) { e.preventDefault(); goBack(back.dataset.back); return; }
  const term = e.target.closest('a[data-term]');
  if (term && app.db) {
    e.preventDefault();
    openTerm(term.dataset.term);
    return;
  }
  const a = e.target.closest('a[href^="#/"]');
  if (a) {
    e.preventDefault();
    const href = a.getAttribute('href');
    const tab = a.closest('.tab');
    if (tab) {
      if (location.hash === href || (href === '#/oggi' && !location.hash)) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      history.replaceState({ d: 0 }, '', href);
      onRoute({ fresh: false });
      return;
    }
    navigate(href);
  }
}

function onKey(e) {
  if (e.key === 'Escape') {
    if (closeTopSheet()) return;
    exitFocus();
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!secure) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('È disponibile una nuova versione di PiMate Daily.', { action: { label: 'Aggiorna', fn: () => nw.postMessage({ type: 'SKIP_WAITING' }) } });
        }
      });
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch((err) => console.warn('Service worker non registrato:', err));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
}

function showFatal(err) {
  setNav({ title: 'PiMate Daily' });
  view().innerHTML = emptyState({
    ic: 'info',
    title: 'Impossibile caricare i contenuti',
    text: `Controlla la connessione e riprova. Al primo avvio serve Internet; dopo, l'app funziona anche offline. (${err.message})`,
    action: '<button type="button" class="btn btn-primary" id="retry">Riprova</button>'
  });
  $('#retry').addEventListener('click', () => location.reload());
}

// ====================================================================
// Avvio
// ====================================================================
async function boot() {
  history.scrollRestoration = 'manual';
  store.load();
  applyTheme();
  applyTextScale();
  renderTabbar();
  darkQuery.addEventListener?.('change', () => { if (store.state.settings.theme === 'auto') applyTheme(); });
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKey);
  $('#focus-exit').addEventListener('click', exitFocus);
  registerServiceWorker();

  try {
    app.db = await loadData();
  } catch (err) {
    console.error(err);
    showFatal(err);
    return;
  }
  setResolvers({
    term: (id) => app.db.termById.get(id)?.term,
    pill: (id) => app.db.byId.get(id)?.title
  });
  app.index = buildIndex(app.db);
  refreshDaily();
  app.timer = createStudyTimer(store, () => app.today);

  window.addEventListener('popstate', () => onRoute());
  window.addEventListener('hashchange', () => onRoute());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { tickClock(); notify.scheduleLocal(store, notificationMessage); } else { app.timer.flush(); store.flush(); }
  });
  window.addEventListener('pagehide', () => { app.timer.flush(); store.flush(); });
  setInterval(tickClock, 1000);

  if (!history.state) history.replaceState({ d: 0 }, '', location.hash || '#/oggi');
  onRoute();
  notify.scheduleLocal(store, notificationMessage);
  if (!store.available) toast('Il salvataggio locale non è disponibile: i progressi non verranno conservati.');
  document.documentElement.classList.add('ready');
}

boot();
