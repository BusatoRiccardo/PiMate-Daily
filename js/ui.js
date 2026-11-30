// Utilità di interfaccia: escape, formattazione, toast, fogli modali, conferme.
import { icon } from './icons.js';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Date e durate ----------
const fmtCache = new Map();
function fmt(opts) {
  const k = JSON.stringify(opts);
  if (!fmtCache.has(k)) fmtCache.set(k, new Intl.DateTimeFormat('it-IT', opts));
  return fmtCache.get(k);
}
export function keyDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export const formatLong = (key) => cap(fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(keyDate(key)));
export const formatFull = (key) => cap(fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(keyDate(key)));
export const formatShort = (key) => fmt({ day: 'numeric', month: 'short' }).format(keyDate(key));
export const formatMonth = (date) => cap(fmt({ month: 'long', year: 'numeric' }).format(date));
export const weekdayShort = (key) => cap(fmt({ weekday: 'short' }).format(keyDate(key)).replace('.', ''));
export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function formatDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  if (sec < 60) return `${sec} s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function pad2(n) { return String(n).padStart(2, '0'); }

export function difficultyDots(n) {
  let s = '';
  for (let i = 1; i <= 5; i++) s += `<i class="${i <= n ? 'on' : ''}"></i>`;
  return `<span class="dots" role="img" aria-label="Difficoltà ${n} su 5">${s}</span>`;
}

// ---------- Toast ----------
let toastTimer = null;
export function toast(message, { action = null, duration = 2800 } = {}) {
  const el = document.getElementById('toast');
  if (!el) return;
  clearTimeout(toastTimer);
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button" class="toast-btn">${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').addEventListener('click', () => { hide(); action.fn(); });
  el.classList.add('show');
  function hide() { el.classList.remove('show'); }
  toastTimer = setTimeout(hide, action ? Math.max(duration, 8000) : duration);
}

// ---------- Fogli modali (bottom sheet) ----------
const sheetStack = [];
export function openSheet({ title = '', html = '', onMount = null, onClose = null, label = '' } = {}) {
  const root = document.getElementById('sheet-root');
  const lastFocus = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-backdrop" data-close></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label || title)}" tabindex="-1">
      <div class="sheet-grabber" aria-hidden="true"></div>
      <header class="sheet-head">
        <h2 class="sheet-title">${esc(title)}</h2>
        <button type="button" class="icon-btn sheet-close" data-close aria-label="Chiudi">${icon('chiudi')}</button>
      </header>
      <div class="sheet-body">${html}</div>
    </section>`;
  root.appendChild(wrap);
  document.body.classList.add('sheet-open');
  const sheet = wrap.querySelector('.sheet');
  requestAnimationFrame(() => wrap.classList.add('open'));
  setTimeout(() => sheet.focus({ preventScroll: true }), 30);

  let closed = false;
  const api = {
    el: sheet,
    body: wrap.querySelector('.sheet-body'),
    setTitle(t) { wrap.querySelector('.sheet-title').textContent = t; },
    close() {
      if (closed) return;
      closed = true;
      wrap.classList.remove('open');
      const idx = sheetStack.indexOf(api);
      if (idx >= 0) sheetStack.splice(idx, 1);
      if (!sheetStack.length) document.body.classList.remove('sheet-open');
      setTimeout(() => wrap.remove(), reduceMotion() ? 0 : 320);
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
      if (onClose) onClose();
    }
  };
  sheetStack.push(api);
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) api.close(); });

  // Trascinamento verso il basso per chiudere (dalla maniglia o dall'intestazione).
  let startY = null;
  let dy = 0;
  const head = wrap.querySelector('.sheet-head');
  const grab = wrap.querySelector('.sheet-grabber');
  const onStart = (e) => { startY = e.touches ? e.touches[0].clientY : e.clientY; dy = 0; sheet.style.transition = 'none'; };
  const onMove = (e) => {
    if (startY === null) return;
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    dy = Math.max(0, y - startY);
    sheet.style.transform = `translateY(${dy}px)`;
  };
  const onEnd = () => {
    if (startY === null) return;
    startY = null;
    sheet.style.transition = '';
    sheet.style.transform = '';
    if (dy > 110) api.close();
  };
  [head, grab].forEach((el) => {
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd);
  });
  if (onMount) onMount(api);
  return api;
}

export function closeTopSheet() {
  const top = sheetStack[sheetStack.length - 1];
  if (top) { top.close(); return true; }
  return false;
}
export function closeAllSheets() {
  while (sheetStack.length) sheetStack[sheetStack.length - 1].close();
}

// ---------- Conferma ----------
export function confirmDialog({ title, message, confirmLabel, cancelLabel = 'Annulla', destructive = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const s = openSheet({
      title,
      html: `<p class="confirm-msg">${esc(message)}</p>
        <div class="confirm-actions">
          <button type="button" class="btn ${destructive ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmLabel)}</button>
          <button type="button" class="btn btn-plain" data-cancel>${esc(cancelLabel)}</button>
        </div>`,
      onClose: () => { if (!answered) resolve(false); },
      onMount: (api) => {
        api.body.querySelector('[data-ok]').addEventListener('click', () => { answered = true; resolve(true); api.close(); });
        api.body.querySelector('[data-cancel]').addEventListener('click', () => { answered = true; resolve(false); api.close(); });
      }
    });
    return s;
  });
}

// Scarica un file generato nel browser (su iPhone apre il foglio di salvataggio).
export async function downloadText(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const file = typeof File === 'function' ? new File([blob], filename, { type: mime }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file], title: filename }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'aborted'; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
