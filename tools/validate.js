// Validatore dei contenuti di PiMate Daily (da aprire tramite un server locale).
import { tex, extractMath } from '../js/render.js';
import { compileExpr } from '../js/plot.js';

const REQUIRED = ['id', 'group', 'title', 'branch', 'difficulty', 'readingTime', 'prerequisites', 'tags', 'intro', 'definition',
  'statement', 'explanation', 'proof', 'example', 'counterexample', 'geometric', 'applications', 'connections', 'exercise', 'references'];
const TEXT = ['intro', 'definition', 'statement', 'explanation', 'proof', 'example', 'counterexample', 'geometric', 'applications'];
const NULLABLE = new Set(['proof', 'counterexample', 'geometric']);

const errors = [];
const warnings = [];
let formulas = 0;
const err = (where, msg) => errors.push({ where, msg });
const warn = (where, msg) => warnings.push({ where, msg });

function checkText(where, text, ctx) {
  if (typeof text !== 'string') { err(where, 'deve essere una stringa'); return; }
  const { text: rest, math } = extractMath(text);
  if (rest.includes('$')) err(where, 'carattere $ spaiato (formula non chiusa o simbolo di valuta)');
  for (const m of math) {
    formulas++;
    try { tex(m.src, m.display, { strictErrors: true }); } catch (e) { err(where, `formula non valida: <code>${escapeHtml(m.src)}</code> — ${escapeHtml(e.message)}`); }
  }
  for (const m of text.matchAll(/\[\[(g|p):([^|\]]+)(?:\|[^\]]*)?\]\]/g)) {
    if (m[1] === 'g' && !ctx.terms.has(m[2])) err(where, `link al glossario inesistente: <code>${escapeHtml(m[2])}</code>`);
    if (m[1] === 'p' && !ctx.pills.has(m[2])) err(where, `link a pillola inesistente: <code>${escapeHtml(m[2])}</code>`);
  }
  if (/\[\[/.test(text.replace(/\[\[(g|p):[a-z0-9-]+(?:\|[^\]]*)?\]\]/g, ''))) err(where, 'link [[...]] malformato');
}

function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

async function run() {
  const [pj, gj] = await Promise.all([
    fetch('../data/pills.json', { cache: 'no-store' }).then((r) => r.json()),
    fetch('../data/glossary.json', { cache: 'no-store' }).then((r) => r.json())
  ]);
  const branches = new Set(pj.branches.map((b) => b.id));
  const ctx = { pills: new Set(pj.pills.map((p) => p.id)), terms: new Set(gj.terms.map((t) => t.id)) };
  const seen = new Set();
  const perBranch = {};

  for (const p of pj.pills) {
    const w = `Pillola <code>${escapeHtml(p.id)}</code>`;
    for (const k of REQUIRED) if (!(k in p)) err(w, `campo mancante: ${k}`);
    if (seen.has(p.id)) err(w, 'id duplicato');
    seen.add(p.id);
    if (!/^[a-z0-9-]+$/.test(p.id || '')) err(w, 'id non valido');
    if (!branches.has(p.branch)) err(w, `branca sconosciuta: ${escapeHtml(p.branch)}`);
    perBranch[p.branch] = (perBranch[p.branch] || 0) + 1;
    if (!Number.isInteger(p.difficulty) || p.difficulty < 1 || p.difficulty > 5) err(w, 'difficoltà deve essere un intero 1–5');
    if (!Number.isInteger(p.readingTime) || p.readingTime < 3 || p.readingTime > 30) err(w, 'readingTime non plausibile');
    if (/\$/.test(p.title || '')) err(w, 'il titolo non deve contenere LaTeX');
    (p.prerequisites || []).forEach((x) => checkText(`${w} · prerequisiti`, x, ctx));
    for (const k of TEXT) {
      if (p[k] === null || p[k] === undefined) { if (!NULLABLE.has(k)) err(w, `${k} non può essere vuoto`); continue; }
      checkText(`${w} · ${k}`, p[k], ctx);
    }
    if (!Array.isArray(p.connections) || p.connections.length < 1) err(w, 'servono collegamenti');
    else for (const c of p.connections) {
      if (c.pill && !ctx.pills.has(c.pill)) err(w, `collegamento a pillola inesistente: ${escapeHtml(c.pill)}`);
      if (!c.pill && !c.label) err(w, 'collegamento senza destinazione né etichetta');
      if (c.note) checkText(`${w} · collegamenti`, c.note, ctx);
    }
    if (!p.exercise || !p.exercise.question || !p.exercise.solution) err(w, 'esercizio incompleto');
    else { checkText(`${w} · esercizio`, p.exercise.question, ctx); checkText(`${w} · soluzione`, p.exercise.solution, ctx); }
    if (!Array.isArray(p.references) || !p.references.length) err(w, 'servono riferimenti bibliografici');
    else for (const r of p.references) if (!r.author || !r.title) err(w, 'riferimento senza autore o titolo');
    if (p.plot) {
      const pl = p.plot;
      try {
        if (!Array.isArray(pl.x) || pl.x[0] >= pl.x[1] || !Array.isArray(pl.y) || pl.y[0] >= pl.y[1]) throw new Error('intervalli x/y non validi');
        const pv = pl.param ? Number(pl.param.value) : 0;
        for (const f of pl.functions) {
          const fn = compileExpr(f.expr, pl.param && pl.param.name);
          let finite = 0;
          for (let i = 0; i <= 50; i++) { const x = pl.x[0] + (pl.x[1] - pl.x[0]) * i / 50; const v = fn(x, pv); if (Number.isFinite(v)) finite++; }
          if (finite < 10) warn(w, `grafico: la curva <code>${escapeHtml(f.expr)}</code> è quasi ovunque non finita`);
          if (f.label) checkText(`${w} · grafico`, f.label, ctx);
          if (pl.param) {
            for (const v of [pl.param.min, pl.param.max]) { try { fn((pl.x[0] + pl.x[1]) / 2, v); } catch (e) { err(w, `grafico: errore con parametro = ${v}: ${escapeHtml(e.message)}`); } }
          }
        }
        if (pl.caption) checkText(`${w} · didascalia`, pl.caption, ctx);
        if (pl.param && pl.param.label) checkText(`${w} · parametro`, pl.param.label, ctx);
      } catch (e) { err(w, `grafico non valido: ${escapeHtml(e.message)}`); }
    }
  }
  const gseen = new Set();
  for (const t of gj.terms) {
    const w = `Glossario <code>${escapeHtml(t.id)}</code>`;
    if (!t.id || !t.term || !t.definition) err(w, 'campi mancanti');
    if (gseen.has(t.id)) err(w, 'id duplicato');
    gseen.add(t.id);
    if (!branches.has(t.branch)) warn(w, `branca sconosciuta: ${escapeHtml(t.branch)}`);
    checkText(`${w} · definizione`, t.definition || '', ctx);
    for (const s of t.see || []) if (!ctx.terms.has(s)) err(w, `"vedi anche" verso termine inesistente: ${escapeHtml(s)}`);
  }
  for (const b of pj.branches) if (!perBranch[b.id]) warn(`Branca <code>${b.id}</code>`, 'nessuna pillola');

  document.getElementById('status').textContent = errors.length ? 'Correggi gli errori prima di pubblicare.' : 'Nessun errore: i contenuti sono pronti per la pubblicazione.';
  document.getElementById('summary').innerHTML = [
    ['Pillole', pj.pills.length, ''], ['Termini', gj.terms.length, ''], ['Formule', formulas, ''],
    ['Errori', errors.length, errors.length ? 'bad' : 'ok'], ['Avvisi', warnings.length, warnings.length ? 'warn' : 'ok']
  ].map(([l, v, c]) => `<div class="kpi ${c}"><b>${v}</b>${l}</div>`).join('');
  document.getElementById('report').innerHTML = errors.map((e) => `<li class="err">${e.where}: ${e.msg}</li>`).join('')
    + warnings.map((e) => `<li class="warn">${e.where}: ${e.msg}</li>`).join('');
  window.__validation = { errors: errors.length, warnings: warnings.length, formulas, pills: pj.pills.length, terms: gj.terms.length, details: errors.map((e) => `${e.where}: ${e.msg}`.replace(/<[^>]+>/g, '')) };
}

run().catch((e) => {
  document.getElementById('status').textContent = `Impossibile leggere i file: ${e.message}`;
  window.__validation = { fatal: e.message };
});
