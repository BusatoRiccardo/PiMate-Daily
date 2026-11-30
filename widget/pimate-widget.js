// PiMate Daily — widget per Scriptable (https://scriptable.app), schermata Home e di blocco.
//
// Installazione:
//  1. In PiMate apri Impostazioni → Widget e tocca "Copia lo script".
//     In Scriptable tocca "+", incolla e chiama lo script "PiMate".
//  2. In PiMate tocca "Copia il codice".
//  3. Aggiungi un widget Scriptable (Home o schermata di blocco), poi "Modifica widget":
//     Script = PiMate, Parameter = il codice copiato.
//     In alternativa esegui lo script una volta dentro Scriptable: chiede il codice e lo ricorda.
//
// Il widget scarica dal sito dell'app data/pills.json e js/daily.js e calcola la pillola del giorno
// con lo stesso algoritmo dell'app: mostra quindi la stessa pillola. Senza connessione usa
// l'ultima copia salvata.

const C = { bg1: '#26135a', bg2: '#000000', accent: '#b69cff', text: '#f5f5f7', muted: '#b4b4be', dim: '#7c7c88' };
const fm = FileManager.local();
const dir = fm.joinPath(fm.documentsDirectory(), 'pimate-daily');
if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
const codePath = fm.joinPath(dir, 'codice.txt');

function decodeCode(code) {
  const raw = String(code || '').trim().replace(/^PM1\./, '');
  if (!raw) return null;
  let b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const data = Data.fromBase64String(b64);
  if (!data) throw new Error('Codice non valido.');
  return JSON.parse(data.toRawString());
}

async function loadCached(url, name) {
  const path = fm.joinPath(dir, name);
  try {
    const req = new Request(url);
    req.timeoutInterval = 15;
    const text = await req.loadString();
    if (req.response && req.response.statusCode === 200 && text) {
      fm.writeString(path, text);
      return text;
    }
  } catch (e) { /* senza rete: si usa la copia salvata */ }
  if (fm.fileExists(path)) return fm.readString(path);
  throw new Error('Nessuna connessione e nessun dato salvato. Apri il widget con Internet attivo.');
}

// Carica js/daily.js dell'app (modulo senza import) come normale script.
function loadDaily(src) {
  const body = src.replace(/^export\s+/gm, '');
  // eslint-disable-next-line no-new-func
  return new Function(`${body}\nreturn { computeSchedule, dateKey, diffDays, nextMidnight, decodeWidgetPayload };`)();
}

const TEX = {
  R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', F: '𝔽', E: '𝔼', PP: 'ℙ', in: '∈', notin: '∉', to: '→', mapsto: '↦',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', infty: '∞', sum: '∑', prod: '∏', int: '∫', oint: '∮',
  partial: '∂', nabla: '∇', cdot: '·', times: '×', subseteq: '⊆', subset: '⊂', supseteq: '⊇', cup: '∪', cap: '∩',
  forall: '∀', exists: '∃', emptyset: '∅', varnothing: '∅', approx: '≈', equiv: '≡', sim: '∼', cong: '≅', pm: '±',
  circ: '∘', otimes: '⊗', oplus: '⊕', langle: '⟨', rangle: '⟩', ldots: '…', dots: '…', cdots: '⋯', Rightarrow: '⇒',
  Leftrightarrow: '⇔', iff: '⇔', implies: '⇒', lVert: '‖', rVert: '‖', mid: '|', vert: '|', setminus: '∖', neg: '¬',
  wedge: '∧', vee: '∨', vdash: '⊢', models: '⊨', aleph: 'ℵ', ell: 'ℓ', hbar: 'ℏ', perp: '⊥', parallel: '∥',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ',
  vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ',
  tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ',
  Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω'
};
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', n: 'ⁿ', '-': '⁻', '+': '⁺' };
const BB = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', P: 'ℙ' };

function texToText(s) {
  return s
    .replace(/\\(?:frac|dfrac|tfrac)\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
    .replace(/\\mathbb\{(\w)\}/g, (_, l) => BB[l] || l)
    .replace(/\\(?:operatorname|text|mathrm|mathcal|mathfrak|mathscr|mathbf|boldsymbol|mathit)\{([^{}]*)\}/g, '$1')
    .replace(/\\([A-Za-z]+)/g, (m, n) => (Object.prototype.hasOwnProperty.call(TEX, n) ? TEX[n] : ''))
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\^\{?([0-9n+-])\}?/g, (_, c) => SUP[c] || `^${c}`)
    .replace(/[{}]/g, '')
    .replace(/\\/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function plain(markup) {
  if (!markup) return '';
  return String(markup)
    .split(/\n\s*\n/)[0]
    .replace(/\[\[(?:g|p):[a-z0-9-]+\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[(?:g|p):([a-z0-9-]+)\]\]/g, '$1')
    .replace(/\$\$([^$]+)\$\$/g, (_, m) => texToText(m))
    .replace(/\$([^$]+)\$/g, (_, m) => texToText(m))
    .replace(/\*\*?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function shorten(s, max) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 12))}…`;
}

const dots = (n) => '●'.repeat(n) + '○'.repeat(5 - n);

function addText(stack, s, font, color, lines) {
  const t = stack.addText(s);
  t.font = font;
  t.textColor = new Color(color);
  if (lines) t.lineLimit = lines;
  t.minimumScaleFactor = 0.7;
  return t;
}

function background(w) {
  const g = new LinearGradient();
  g.colors = [new Color(C.bg1), new Color(C.bg2)];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
}

function messageWidget(title, body) {
  const w = new ListWidget();
  background(w);
  addText(w, 'π PiMate', Font.semiboldSystemFont(12), C.accent);
  w.addSpacer(6);
  addText(w, title, Font.boldSystemFont(14), C.text, 2);
  w.addSpacer(4);
  addText(w, body, Font.systemFont(11), C.muted, 5);
  return w;
}

function buildWidget(family, info) {
  const { pill, branch, dayNo, url, midnight } = info;
  const w = new ListWidget();
  w.url = url;
  w.refreshAfterDate = new Date(midnight.getTime() + 60 * 1000);

  if (family === 'accessoryInline') {
    w.addText(`π ${pill.title}`);
    return w;
  }
  if (family === 'accessoryCircular') {
    const s = w.addStack();
    s.layoutVertically();
    s.centerAlignContent();
    addText(s, branch.symbol, Font.semiboldSystemFont(18), '#ffffff', 1);
    addText(s, `G${dayNo}`, Font.mediumSystemFont(10), '#ffffff', 1);
    return w;
  }
  if (family === 'accessoryRectangular') {
    addText(w, `π ${branch.name}`, Font.semiboldSystemFont(12), '#ffffff', 1);
    addText(w, pill.title, Font.boldSystemFont(14), '#ffffff', 2);
    return w;
  }

  background(w);
  const large = family === 'large' || family === 'extraLarge';
  const small = family === 'small';
  w.setPadding(small ? 12 : 14, 14, small ? 12 : 14, 14);

  const head = w.addStack();
  head.centerAlignContent();
  addText(head, small ? 'π PiMate' : 'π PiMate Daily', Font.semiboldSystemFont(11), C.accent, 1);
  head.addSpacer();
  addText(head, `Giorno ${dayNo}`, Font.mediumSystemFont(11), C.dim, 1);

  w.addSpacer(small ? 6 : 8);
  addText(w, `${branch.symbol}  ${branch.name}`, Font.semiboldSystemFont(small ? 10 : 11), C.accent, 1);
  w.addSpacer(3);
  addText(w, pill.title, new Font('Georgia-Bold', small ? 15 : large ? 21 : 17), C.text, small ? 4 : large ? 3 : 2);

  if (!small) {
    w.addSpacer(5);
    addText(w, shorten(plain(pill.intro), large ? 420 : 150), Font.systemFont(large ? 13 : 12), C.muted, large ? 7 : 2);
  }
  if (large) {
    w.addSpacer(8);
    const pre = (pill.prerequisites || []).map(plain).join(' · ');
    if (pre) addText(w, `Prerequisiti: ${pre}`, Font.systemFont(11), C.dim, 2);
    w.addSpacer(4);
    const parts = ['Definizione', 'Enunciato', pill.proof ? 'Dimostrazione' : null, 'Esempio', pill.exercise ? 'Esercizio' : null].filter(Boolean);
    addText(w, parts.join(' · '), Font.mediumSystemFont(11), C.accent, 1);
  }

  w.addSpacer();
  const foot = w.addStack();
  foot.centerAlignContent();
  addText(foot, dots(pill.difficulty), Font.systemFont(small ? 9 : 10), C.accent, 1);
  addText(foot, `  ${pill.readingTime} min`, Font.mediumSystemFont(small ? 10 : 11), C.dim, 1);
  foot.addSpacer();
  if (!small) {
    addText(foot, 'Nuova tra ', Font.systemFont(11), C.dim, 1);
    const d = foot.addDate(midnight);
    d.applyTimerStyle();
    d.font = Font.mediumMonospacedSystemFont(11);
    d.textColor = new Color(C.muted);
    d.lineLimit = 1;
  }
  return w;
}

async function askCode() {
  const a = new Alert();
  a.title = 'Codice di PiMate';
  a.message = 'Incolla il codice copiato da PiMate → Impostazioni → Widget.';
  a.addTextField('PM1.…', fm.fileExists(codePath) ? fm.readString(codePath) : '');
  a.addAction('Salva');
  a.addCancelAction('Annulla');
  const i = await a.presentAlert();
  if (i === 0) {
    const v = a.textFieldValue(0).trim();
    if (v) fm.writeString(codePath, v);
    return v;
  }
  return null;
}

async function main() {
  const family = config.widgetFamily || 'medium';
  let code = (args.widgetParameter || '').trim();
  if (!code && config.runsInApp) code = (await askCode()) || '';
  if (!code && fm.fileExists(codePath)) code = fm.readString(codePath).trim();
  if (!code) {
    return messageWidget('Manca il codice', 'Tieni premuto il widget → Modifica widget → Parameter e incolla il codice da PiMate → Impostazioni → Widget.');
  }
  let payload;
  try { payload = decodeCode(code); } catch (e) { return messageWidget('Codice non valido', 'Copia di nuovo il codice da PiMate → Impostazioni → Widget.'); }
  if (!payload || !payload.u) return messageWidget('Codice non valido', 'Copia di nuovo il codice da PiMate → Impostazioni → Widget.');

  const base = payload.u.endsWith('/') ? payload.u : `${payload.u}/`;
  const [dbText, dailySrc] = await Promise.all([loadCached(`${base}data/pills.json`, 'pills.json'), loadCached(`${base}js/daily.js`, 'daily.js')]);
  const db = JSON.parse(dbText);
  const lib = loadDaily(dailySrc);
  const { params } = lib.decodeWidgetPayload(payload);
  const now = new Date();
  const real = lib.dateKey(now);
  const today = real < params.start ? params.start : real;
  const { assignments } = lib.computeSchedule(params, { pills: db.pills, groups: db.groups }, today);
  const pill = db.pills.find((p) => p.id === assignments[today]);
  if (!pill) return messageWidget('Nessuna pillola', 'Il database non contiene pillole disponibili per oggi.');
  const branch = (db.branches || []).find((b) => b.id === pill.branch) || { name: pill.branch, symbol: 'π' };
  return buildWidget(family, {
    pill,
    branch,
    dayNo: lib.diffDays(params.start, today) + 1,
    url: `${base}#/pillola/${pill.id}`,
    midnight: lib.nextMidnight(now)
  });
}

let widget;
try {
  widget = await main();
} catch (e) {
  widget = messageWidget('Widget non aggiornato', String(e && e.message ? e.message : e));
}
if (config.runsInWidget || config.runsInAccessoryWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();
