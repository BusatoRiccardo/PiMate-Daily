// Grafici matematici interattivi su canvas: parametro con cursore, mirino con lettura dei valori,
// legenda, tabella numerica accessibile. Le espressioni provengono da data/pills.json.
import { rich, plain } from './render.js';
import { esc } from './ui.js';

const SCOPE = 'const {sin,cos,tan,asin,acos,atan,atan2,sinh,cosh,tanh,exp,log,log2,log10,sqrt,cbrt,abs,pow,floor,ceil,round,sign,min,max,hypot,PI,E} = Math;';
const EXPR_OK = /^[0-9a-zA-Z_+\-*/%().,<>=!?:&|\s]+$/;
const LIMIT = 100000;

const helpers = {
  sum(a, b, f) { let s = 0; a = Math.ceil(a); b = Math.min(Math.floor(b), a + LIMIT); for (let k = a; k <= b; k++) s += f(k); return s; },
  prod(a, b, f) { let s = 1; a = Math.ceil(a); b = Math.min(Math.floor(b), a + LIMIT); for (let k = a; k <= b; k++) s *= f(k); return s; },
  iter(n, x0, f) { let y = x0; n = Math.min(Math.floor(n), LIMIT); for (let i = 0; i < n; i++) y = f(y); return y; },
  fact(n) { n = Math.round(n); if (n < 0) return NaN; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; },
  binom(n, k) { n = Math.round(n); k = Math.round(k); if (k < 0 || k > n) return 0; k = Math.min(k, n - k); let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; }
};

export function compileExpr(expr, paramName) {
  if (typeof expr !== 'string' || !EXPR_OK.test(expr)) throw new Error(`Espressione non ammessa: ${expr}`);
  const args = ['x', 'p', 'sum', 'prod', 'iter', 'fact', 'binom'];
  const extra = paramName && !args.includes(paramName) && /^[A-Za-z_]\w*$/.test(paramName);
  if (extra) args.push(paramName);
  // eslint-disable-next-line no-new-func
  const fn = new Function(...args, `"use strict"; ${SCOPE} return (${expr});`);
  return (x, p) => {
    const v = extra ? fn(x, p, helpers.sum, helpers.prod, helpers.iter, helpers.fact, helpers.binom, p)
      : fn(x, p, helpers.sum, helpers.prod, helpers.iter, helpers.fact, helpers.binom);
    return typeof v === 'boolean' ? Number(v) : v;
  };
}

function niceStep(span, count) {
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}
const num = (v, d = 3) => (Number.isFinite(v) ? v.toLocaleString('it-IT', { maximumFractionDigits: d }) : '—');
function piLabel(k) { // k multipli di π/2
  if (k === 0) return '0';
  const sgn = k < 0 ? '−' : '';
  const a = Math.abs(k);
  if (a % 2 === 0) return `${sgn}${a / 2 === 1 ? '' : a / 2}π`;
  return `${sgn}${a === 1 ? '' : a}π/2`;
}

export function mountPlot(container, spec) {
  const param = spec.param || null;
  let pval = param ? Number(param.value) : 0;
  const fns = spec.functions.map((f, i) => ({
    ...f,
    fn: compileExpr(f.expr, param && param.name),
    labelHtml: f.label ? rich(f.label, { inline: true }) : esc(f.expr),
    slot: f.muted ? 0 : 1 + (spec.functions.slice(0, i).filter((g) => !g.muted).length % 4)
  }));
  const pts = (spec.points || []).map((pt) => ({ ...pt, fx: compileExpr(String(pt.x), param && param.name), fy: compileExpr(String(pt.y), param && param.name) }));
  const id = `pl${Math.random().toString(36).slice(2, 8)}`;
  const desc = plain(spec.caption || fns.map((f) => f.label || f.expr).join(', '));

  container.innerHTML = `
    <figure class="plot">
      <div class="plot-stage">
        <canvas role="img" aria-label="${esc(`Grafico: ${desc}`)}"></canvas>
        <div class="plot-tip" aria-hidden="true"></div>
      </div>
      ${param ? `
      <div class="plot-param">
        <label for="${id}">${rich(param.label || param.name, { inline: true })}</label>
        <div class="plot-param-row">
          <input id="${id}" type="range" min="${param.min}" max="${param.max}" step="${param.step}" value="${pval}">
          <output for="${id}">${num(pval)}</output>
        </div>
      </div>` : ''}
      ${fns.length > 1 ? `<ul class="plot-legend">${fns.map((f) => `<li><i class="sw s${f.slot}${f.muted ? ' muted' : ''}"></i>${f.labelHtml}</li>`).join('')}</ul>` : ''}
      ${spec.caption ? `<figcaption>${rich(spec.caption, { inline: true })}</figcaption>` : ''}
      <p class="plot-hint">Tocca o scorri orizzontalmente sul grafico per leggere i valori.</p>
      <details class="plot-table"><summary>Tabella dei valori</summary><div class="table-wrap"></div></details>
    </figure>`;

  const canvas = container.querySelector('canvas');
  const stage = container.querySelector('.plot-stage');
  const tip = container.querySelector('.plot-tip');
  const ctx = canvas.getContext('2d');
  const tableWrap = container.querySelector('.table-wrap');
  let hoverX = null;
  let geom = null;
  let hideTimer = null;

  const [x0, x1] = spec.x;
  const [y0, y1] = spec.y;
  const piMode = (() => {
    const h = Math.PI / 2;
    const near = (v) => Math.abs(v / h - Math.round(v / h)) < 0.02;
    return x1 - x0 >= 2 * Math.PI - 0.2 && near(x0) && near(x1);
  })();

  function evalSafe(f, x) {
    try { const v = f(x, pval); return Number.isFinite(v) ? v : NaN; } catch { return NaN; }
  }

  function draw() {
    const css = getComputedStyle(document.documentElement);
    const color = (name) => css.getPropertyValue(name).trim();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const W = stage.clientWidth;
    if (!W) return;
    const H = Math.round(Math.min(340, Math.max(210, W * 0.62)));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const padL = 40; const padR = 10; const padT = 10; const padB = 24;
    const pw = W - padL - padR; const ph = H - padT - padB;
    const sx = (x) => padL + ((x - x0) / (x1 - x0)) * pw;
    const sy = (y) => padT + ((y1 - y) / (y1 - y0)) * ph;
    geom = { padL, padR, padT, padB, pw, ph, W, H, sx, sy };

    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.lineWidth = 1;
    // Griglia e tacche.
    const xs = []; const ys = [];
    if (piMode) {
      const h = Math.PI / 2;
      const span = Math.round((x1 - x0) / h);
      const every = span > 8 ? 2 : 1;
      for (let k = Math.ceil(x0 / h); k * h <= x1 + 1e-9; k++) if (k % every === 0) xs.push({ v: k * h, t: piLabel(k) });
    } else {
      const st = niceStep(x1 - x0, Math.max(3, Math.round(pw / 70)));
      for (let v = Math.ceil(x0 / st) * st; v <= x1 + st * 1e-6; v += st) xs.push({ v, t: num(Math.abs(v) < st * 1e-6 ? 0 : v) });
    }
    const sty = niceStep(y1 - y0, Math.max(3, Math.round(ph / 48)));
    for (let v = Math.ceil(y0 / sty) * sty; v <= y1 + sty * 1e-6; v += sty) ys.push({ v, t: num(Math.abs(v) < sty * 1e-6 ? 0 : v) });

    ctx.strokeStyle = color('--plot-grid');
    ctx.fillStyle = color('--text-3');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const t of xs) {
      const X = Math.round(sx(t.v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(X, padT); ctx.lineTo(X, padT + ph); ctx.stroke();
      ctx.fillText(t.t.replace('-', '−'), X, padT + ph + 6);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const t of ys) {
      const Y = Math.round(sy(t.v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, Y); ctx.lineTo(padL + pw, Y); ctx.stroke();
      ctx.fillText(t.t.replace('-', '−'), padL - 6, Y);
    }
    // Assi.
    ctx.strokeStyle = color('--plot-axis');
    ctx.lineWidth = 1.2;
    if (y0 <= 0 && y1 >= 0) { const Y = Math.round(sy(0)) + 0.5; ctx.beginPath(); ctx.moveTo(padL, Y); ctx.lineTo(padL + pw, Y); ctx.stroke(); }
    if (x0 <= 0 && x1 >= 0) { const X = Math.round(sx(0)) + 0.5; ctx.beginPath(); ctx.moveTo(X, padT); ctx.lineTo(X, padT + ph); ctx.stroke(); }

    // Curve.
    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, pw, ph); ctx.clip();
    const n = Math.max(200, Math.round(pw * 2));
    const ySpan = y1 - y0;
    const order = fns.slice().sort((a, b) => (a.muted === b.muted ? 0 : a.muted ? -1 : 1));
    for (const f of order) {
      ctx.strokeStyle = color(f.muted ? '--plot-muted' : `--plot-${f.slot}`);
      ctx.lineWidth = f.muted ? 1.5 : 2;
      ctx.lineJoin = 'round';
      ctx.setLineDash(f.muted ? [5, 4] : []);
      ctx.beginPath();
      let pen = false; let prevY = null;
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n;
        let y = evalSafe(f.fn, x);
        if (Number.isNaN(y)) { pen = false; prevY = null; continue; }
        y = Math.max(y0 - 8 * ySpan, Math.min(y1 + 8 * ySpan, y));
        const Y = sy(y);
        if (pen && prevY !== null && Math.abs(Y - prevY) > ph * 1.2) pen = false;
        if (pen) ctx.lineTo(sx(x), Y); else ctx.moveTo(sx(x), Y);
        pen = true; prevY = Y;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // Punti notevoli.
    for (const pt of pts) {
      const px = evalSafe(pt.fx, 0); const py = evalSafe(pt.fy, 0);
      if (Number.isNaN(px) || Number.isNaN(py) || px < x0 || px > x1 || py < y0 || py > y1) continue;
      ctx.beginPath(); ctx.arc(sx(px), sy(py), 6, 0, Math.PI * 2); ctx.fillStyle = color('--card'); ctx.fill();
      ctx.beginPath(); ctx.arc(sx(px), sy(py), 4, 0, Math.PI * 2); ctx.fillStyle = color('--plot-1'); ctx.fill();
      if (pt.label) {
        ctx.fillStyle = color('--text-2'); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText(plain(pt.label), Math.min(sx(px) + 8, padL + pw - 60), sy(py) - 6);
      }
    }

    // Mirino.
    if (hoverX !== null) {
      const X = sx(hoverX);
      ctx.strokeStyle = color('--text-3'); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(X) + 0.5, padT); ctx.lineTo(Math.round(X) + 0.5, padT + ph); ctx.stroke();
      for (const f of fns) {
        const y = evalSafe(f.fn, hoverX);
        if (Number.isNaN(y) || y < y0 || y > y1) continue;
        ctx.beginPath(); ctx.arc(X, sy(y), 6, 0, Math.PI * 2); ctx.fillStyle = color('--card'); ctx.fill();
        ctx.beginPath(); ctx.arc(X, sy(y), 4, 0, Math.PI * 2); ctx.fillStyle = color(f.muted ? '--plot-muted' : `--plot-${f.slot}`); ctx.fill();
      }
    }
  }

  function updateTip() {
    if (hoverX === null || !geom) { tip.classList.remove('show'); return; }
    const rows = fns.map((f) => `<div class="tip-row"><i class="sw s${f.slot}${f.muted ? ' muted' : ''}"></i><span class="tip-lab">${f.labelHtml}</span><b>${num(evalSafe(f.fn, hoverX), 4)}</b></div>`).join('');
    tip.innerHTML = `<div class="tip-x">x = ${num(hoverX, 3)}</div>${rows}`;
    tip.classList.add('show');
    const X = geom.sx(hoverX);
    const tw = tip.offsetWidth;
    const left = X + 14 + tw > geom.W ? X - 14 - tw : X + 14;
    tip.style.transform = `translate(${Math.max(0, left)}px, ${geom.padT + 4}px)`;
  }

  function updateTable() {
    const k = 9;
    const head = `<tr><th scope="col">x</th>${fns.map((f) => `<th scope="col">${f.labelHtml}</th>`).join('')}</tr>`;
    let body = '';
    for (let i = 0; i < k; i++) {
      const x = x0 + ((x1 - x0) * i) / (k - 1);
      body += `<tr><th scope="row">${num(x, 3)}</th>${fns.map((f) => `<td>${num(evalSafe(f.fn, x), 4)}</td>`).join('')}</tr>`;
    }
    tableWrap.innerHTML = `<table>${param ? `<caption>${esc(param.name)} = ${num(pval)}</caption>` : ''}<thead>${head}</thead><tbody>${body}</tbody></table>`;
  }

  function setHover(clientX) {
    if (!geom) return;
    const r = canvas.getBoundingClientRect();
    const px = clientX - r.left;
    if (px < geom.padL || px > geom.padL + geom.pw) { hoverX = null; } else {
      hoverX = x0 + ((px - geom.padL) / geom.pw) * (x1 - x0);
    }
    draw();
    updateTip();
  }
  canvas.addEventListener('pointermove', (e) => { clearTimeout(hideTimer); setHover(e.clientX); });
  canvas.addEventListener('pointerdown', (e) => { clearTimeout(hideTimer); setHover(e.clientX); });
  const scheduleHide = (delay) => { clearTimeout(hideTimer); hideTimer = setTimeout(() => { hoverX = null; draw(); updateTip(); }, delay); };
  canvas.addEventListener('pointerleave', (e) => scheduleHide(e.pointerType === 'mouse' ? 0 : 1800));
  canvas.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') scheduleHide(1800); });
  canvas.addEventListener('pointercancel', () => scheduleHide(0));

  if (param) {
    const input = container.querySelector('input[type=range]');
    const out = container.querySelector('output');
    input.addEventListener('input', () => {
      pval = Number(input.value);
      out.textContent = num(pval);
      draw();
      updateTip();
      updateTable();
    });
  }

  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => draw()) : null;
  if (ro) ro.observe(stage); else window.addEventListener('resize', draw);
  const onTheme = () => draw();
  document.addEventListener('pimate:theme', onTheme);
  draw();
  updateTable();
  return {
    destroy() { if (ro) ro.disconnect(); document.removeEventListener('pimate:theme', onTheme); }
  };
}
