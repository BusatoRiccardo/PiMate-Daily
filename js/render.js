// Markup leggero dei contenuti + formule LaTeX con KaTeX.
// Sintassi: paragrafi separati da riga vuota, **grassetto**, *corsivo*, elenchi "- " e "1. ",
// $inline$, $$display$$, [[g:termine|testo]] e [[p:pillola|testo]].
import { esc } from './ui.js';

export const MACROS = {
  '\\R': '\\mathbb{R}', '\\N': '\\mathbb{N}', '\\Z': '\\mathbb{Z}', '\\Q': '\\mathbb{Q}',
  '\\C': '\\mathbb{C}', '\\F': '\\mathbb{F}', '\\E': '\\mathbb{E}', '\\PP': '\\mathbb{P}',
  '\\Var': '\\operatorname{Var}', '\\Cov': '\\operatorname{Cov}', '\\dd': '\\mathrm{d}'
};

let resolvers = { term: () => null, pill: () => null };
export function setResolvers(r) { resolvers = { ...resolvers, ...r }; }

export function tex(src, display = false, { strictErrors = false } = {}) {
  if (!window.katex) return `<code class="tex-fallback">${esc(src)}</code>`;
  try {
    return window.katex.renderToString(src, {
      displayMode: display,
      throwOnError: strictErrors,
      strict: 'ignore',
      output: 'htmlAndMathml',
      macros: { ...MACROS },
      trust: false
    });
  } catch (e) {
    if (strictErrors) throw e;
    return `<code class="tex-fallback">${esc(src)}</code>`;
  }
}

const MATH_OPEN = '\u0000';
const DOLLAR = '\u0001';

// Estrae le formule sostituendole con segnaposto. Restituisce {text, math}.
export function extractMath(text) {
  const math = [];
  let s = String(text).replace(/\\\$/g, DOLLAR);
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => { math.push({ src: m.trim(), display: true }); return `${MATH_OPEN}${math.length - 1}${MATH_OPEN}`; });
  s = s.replace(/\$([^$]+?)\$/g, (_, m) => { math.push({ src: m, display: false }); return `${MATH_OPEN}${math.length - 1}${MATH_OPEN}`; });
  return { text: s, math };
}

function inlineFormat(s) {
  // s è già HTML-escaped; i segnaposto delle formule non contengono * né [.
  s = s.replace(/\[\[(g|p):([a-z0-9-]+)(?:\|([^\]]*))?\]\]/g, (_, kind, id, label) => {
    if (kind === 'g') {
      const name = label || esc(resolvers.term(id) || id);
      return `<a class="concept" href="#/glossario/${id}" data-term="${id}">${name}</a>`;
    }
    const name = label || esc(resolvers.pill(id) || id);
    return `<a class="xref" href="#/pillola/${id}" data-pill="${id}">${name}</a>`;
  });
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\w)/g, '$1<em>$2</em>');
  return s;
}

function restoreMath(html, math) {
  return html
    .replace(new RegExp(`${MATH_OPEN}(\\d+)${MATH_OPEN}`, 'g'), (_, i) => {
      const m = math[Number(i)];
      return m ? tex(m.src, m.display) : '';
    })
    .replace(new RegExp(DOLLAR, 'g'), '$');
}

// Converte il markup in HTML. Con inline:true non crea paragrafi.
export function rich(text, { inline = false } = {}) {
  if (text === null || text === undefined || text === '') return '';
  const { text: s, math } = extractMath(text);
  if (inline) return restoreMath(inlineFormat(esc(s).replace(/\n+/g, ' ')), math);

  const blocks = s.split(/\n\s*\n/).map((b) => b.replace(/^\n+|\n+$/g, '')).filter((b) => b.trim());
  const html = blocks.map((block) => {
    const trimmed = block.trim();
    const only = trimmed.match(new RegExp(`^${MATH_OPEN}(\\d+)${MATH_OPEN}$`));
    if (only && math[Number(only[1])] && math[Number(only[1])].display) {
      return `<div class="math-block">${trimmed}</div>`;
    }
    // Analisi riga per riga: un elenco può seguire una riga di testo anche senza riga vuota.
    let out = '';
    let para = [];
    let list = null;
    const flushPara = () => {
      if (para.length) out += `<p>${para.map((l) => inlineFormat(esc(l))).join('<br>')}</p>`;
      para = [];
    };
    const flushList = () => {
      if (list) {
        const start = list.type === 'ol' && list.start > 1 ? ` start="${list.start}"` : '';
        out += `<${list.type}${start}>${list.items.map((i) => `<li>${inlineFormat(esc(i))}</li>`).join('')}</${list.type}>`;
      }
      list = null;
    };
    for (const line of block.split('\n')) {
      let m;
      if ((m = line.match(/^\s*[-•]\s+(.*)$/))) {
        flushPara();
        if (!list || list.type !== 'ul') { flushList(); list = { type: 'ul', items: [] }; }
        list.items.push(m[1]);
      } else if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) {
        flushPara();
        if (!list || list.type !== 'ol') { flushList(); list = { type: 'ol', items: [], start: Number(m[1]) }; }
        list.items.push(m[2]);
      } else if (list && /^\s{2,}\S/.test(line)) {
        list.items[list.items.length - 1] += ` ${line.trim()}`; // continuazione indentata della voce
      } else {
        flushList();
        para.push(line);
      }
    }
    flushPara();
    flushList();
    return out;
  }).join('');
  return restoreMath(html, math);
}

// Testo semplice (per ricerca, condivisione, aria-label).
export function plain(text) {
  if (!text) return '';
  return String(text)
    .replace(/\[\[(?:g|p):[a-z0-9-]+\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[(?:g|p):([a-z0-9-]+)\]\]/g, '$1')
    .replace(/\$\$?([^$]+)\$\$?/g, (_, m) => m)
    .replace(/\\(mathbb|mathcal|mathrm|operatorname|text|mathfrak|mathscr|boldsymbol)\{([^}]*)\}/g, '$2')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/[{}^_]/g, ' ')
    .replace(/\*\*?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Prima frase (o prime parole) del testo, senza spezzare le formule.
export function excerpt(text, maxWords = 32) {
  if (!text) return '';
  const { text: s, math } = extractMath(text.split(/\n\s*\n/)[0]);
  const words = s.split(/\s+/);
  let out = words.slice(0, maxWords).join(' ');
  if (words.length > maxWords) out = out.replace(/[,;:.]?$/, '…');
  return restoreMath(inlineFormat(esc(out)), math);
}
