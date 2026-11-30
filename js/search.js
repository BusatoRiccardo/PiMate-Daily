// Ricerca matematica su pillole e glossario: normalizzazione di accenti e comandi LaTeX,
// tutte le parole della query devono comparire; punteggio pesato per campo.
import { plain } from './render.js';

const SYNONYMS = {
  integrale: ['integrazione', 'int'], derivata: ['derivabile', 'differenziale'],
  matrice: ['matrici', 'matriciale'], gruppo: ['gruppi'], serie: ['successione'],
  probabilita: ['probabilistico', 'aleatoria'], primo: ['primi'], grafo: ['grafi'],
  topologia: ['topologico'], limite: ['limiti', 'convergenza'], autovalore: ['autovalori', 'spettrale']
};

export function normalize(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\\(mathbb|mathcal|mathrm|operatorname|text|mathfrak|mathscr)\{([^}]*)\}/g, ' $2 ')
    .replace(/\\([a-z]+)/g, ' $1 ')
    .replace(/[^a-z0-9ℝℕℤℚℂπ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(q) {
  return normalize(q).split(' ').filter((t) => t.length > 0);
}

export function buildIndex(db) {
  const pills = db.pills.map((p) => {
    const branch = db.branchById.get(p.branch);
    return {
      id: p.id,
      title: normalize(p.title),
      tags: normalize((p.tags || []).join(' ')),
      branch: normalize(branch ? branch.name : p.branch),
      prereq: normalize(plain((p.prerequisites || []).join(' '))),
      head: normalize(plain([p.intro, p.definition, p.statement].join(' '))),
      body: normalize(plain([p.explanation, p.proof, p.example, p.counterexample, p.geometric, p.applications].join(' ')))
    };
  });
  const terms = db.glossary.map((t) => ({
    id: t.id,
    term: normalize(t.term),
    def: normalize(plain(t.definition))
  }));
  return { pills, terms };
}

function expand(tok) {
  const alts = [tok];
  for (const [k, list] of Object.entries(SYNONYMS)) {
    if (k === tok || list.includes(tok)) alts.push(k, ...list);
  }
  return [...new Set(alts)];
}

function fieldScore(field, alts, weight) {
  let best = 0;
  for (const a of alts) {
    if (!a) continue;
    const re = new RegExp(`(^| )${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    if (re.test(field)) best = Math.max(best, weight * (a.length > 2 ? 1 : 0.6));
    else if (a.length >= 4 && field.includes(a)) best = Math.max(best, weight * 0.5);
  }
  return best;
}

// allowed: Set di id consentiti per le pillole (null = tutte).
export function search(index, query, { allowed = null, limit = 60 } = {}) {
  const toks = tokens(query);
  if (!toks.length) return { pills: [], terms: [], tokens: [] };
  const groups = toks.map(expand);
  const pills = [];
  for (const d of index.pills) {
    if (allowed && !allowed.has(d.id)) continue;
    let total = 0;
    let ok = true;
    for (const alts of groups) {
      const s = fieldScore(d.title, alts, 12) + fieldScore(d.tags, alts, 7) + fieldScore(d.branch, alts, 5)
        + fieldScore(d.prereq, alts, 2) + fieldScore(d.head, alts, 2) + fieldScore(d.body, alts, 1);
      if (s === 0) { ok = false; break; }
      total += s;
    }
    if (ok) pills.push({ id: d.id, score: total });
  }
  const terms = [];
  for (const t of index.terms) {
    let total = 0;
    let ok = true;
    for (const alts of groups) {
      const s = fieldScore(t.term, alts, 10) + fieldScore(t.def, alts, 1);
      if (s === 0) { ok = false; break; }
      total += s;
    }
    if (ok) terms.push({ id: t.id, score: total });
  }
  pills.sort((a, b) => b.score - a.score);
  terms.sort((a, b) => b.score - a.score);
  return { pills: pills.slice(0, limit), terms: terms.slice(0, 20), tokens: toks };
}
