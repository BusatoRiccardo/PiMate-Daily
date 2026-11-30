# Guida alla redazione dei contenuti di PiMate Daily

Questo documento definisce il formato di `data/pills.json` e `data/glossary.json`.
Va seguito per ogni nuovo gruppo di pillole. Ogni gruppo si verifica con
`tools/validate.html` prima della pubblicazione.

## 1. Principi editoriali (vincolanti)

1. **Rigore.** Lingua italiana, registro universitario. Ogni teorema riporta *tutte* le ipotesi
   necessarie (spazio, regolarità, finitezza, caratteristica del campo, ecc.).
2. **Niente invenzioni.** Non inventare teoremi, attribuzioni, dimostrazioni, dati storici o
   riferimenti. In caso di dubbio su un dettaglio, omettilo.
3. **Dimostrazioni.** Se la dimostrazione completa sta in circa 400 parole, scrivila per intero.
   Altrimenti scrivi uno schema dichiarato apertamente, che inizia con
   `**Schema di dimostrazione.**` e indica dove trovare la dimostrazione completa (uno dei riferimenti).
   Per le pillole che sono definizioni pure, `proof` può contenere la verifica di una proprietà
   enunciata in `statement`, oppure valere `null`.
4. **Esempi ed esercizi verificati.** Ricontrolla a mano ogni calcolo numerico e ogni passaggio.
5. **Riferimenti verificabili.** Usa solo testi reali e noti (manuali classici). Indica autore, titolo,
   editore, anno ed edizione solo se ne sei certo. Indica `location` (capitolo, paragrafo,
   teorema) **solo se ne sei sicuro**: altrimenti ometti il campo. Non indicare ISBN né URL.
6. **Niente toni infantili.** Niente emoji, niente esclamativi gratuiti.

## 2. Schema di una pillola (`data/pills.json → pills[]`)

```json
{
  "id": "an1-zeri",
  "group": 1,
  "title": "Teorema degli zeri e dei valori intermedi",
  "branch": "analisi-1",
  "difficulty": 1,
  "readingTime": 9,
  "prerequisites": ["Assioma di completezza di $\\R$", "Funzioni continue su un intervallo"],
  "tags": ["continuità", "Bolzano", "bisezione"],
  "intro": "testo",
  "definition": "testo",
  "statement": "testo",
  "explanation": "testo",
  "proof": "testo oppure null",
  "example": "testo",
  "counterexample": "testo oppure null",
  "geometric": "testo oppure null",
  "applications": "testo",
  "connections": [
    { "pill": "an1-lagrange", "note": "testo breve" },
    { "label": "Teorema di Weierstrass", "note": "testo breve" }
  ],
  "exercise": { "question": "testo", "solution": "testo" },
  "references": [
    { "author": "W. Rudin", "title": "Principles of Mathematical Analysis",
      "publisher": "McGraw-Hill", "year": 1976, "edition": "3ª ed.", "location": "Cap. 4" }
  ],
  "plot": { "...": "facoltativo, vedi §5" }
}
```

| Campo | Contenuto | Lunghezza indicativa |
|---|---|---|
| `id` | minuscolo, trattini, stabile per sempre (usato da preferiti e statistiche) | — |
| `group` | numero del gruppo di rilascio (fase 1 = 1) | — |
| `title` | testo semplice, **senza `$`** (sono ammessi simboli Unicode come ℝⁿ, π₁) | ≤ 70 caratteri |
| `branch` | id della branca (§6) | — |
| `difficulty` | intero 1–5 (1 = primo anno, 5 = magistrale/dottorato) | — |
| `readingTime` | minuti realistici di lettura attenta, intero 5–20 | — |
| `prerequisites` | 2–4 voci brevi, LaTeX inline ammesso | — |
| `tags` | 3–6 parole chiave per la ricerca | — |
| `intro` | introduzione intuitiva, motivazione | 60–130 parole |
| `definition` | definizioni formali necessarie | 50–200 parole |
| `statement` | formulazione rigorosa (teorema con ipotesi, o assiomi) | 40–200 parole |
| `explanation` | spiegazione approfondita: ruolo delle ipotesi, idee chiave | 150–350 parole |
| `proof` | dimostrazione o schema dichiarato (vedi §1.3) | fino a ~450 parole |
| `example` | esempio svolto passo per passo | 80–250 parole |
| `counterexample` | controesempio che mostra la necessità di un'ipotesi, o `null` | 40–150 parole |
| `geometric` | interpretazione geometrica, o `null` | 40–150 parole |
| `applications` | applicazioni matematiche e pratiche | 60–180 parole |
| `connections` | 2–5 collegamenti; almeno uno con `pill` verso un id esistente | `note` ≤ 30 parole |
| `exercise` | esercizio facoltativo con soluzione completa | — |
| `references` | 2–3 testi verificabili | — |

Nell'app la fine di ogni dimostrazione riceve automaticamente il simbolo ∎: **non** scrivere `\qed`,
`\blacksquare` o "c.v.d." alla fine.

## 3. Markup dei campi di testo

I campi di testo usano un markup leggero:

- Paragrafi separati da una riga vuota: nel JSON `\n\n`.
- `**grassetto**` e `*corsivo*`.
- Elenchi: righe che iniziano con `- ` (puntato) o `1. ` (numerato), separate da `\n`.
- Formule inline: `$...$`. Formule in display: `$$...$$`, di norma in un paragrafo a sé.
- Collegamento a un termine del glossario: `[[g:id-termine|testo visibile]]`.
- Collegamento a un'altra pillola: `[[p:id-pillola|testo visibile]]`.
- Il carattere dollaro non va usato per le valute: scrivi "euro" o "€".

**Escape JSON.** Ogni backslash LaTeX va raddoppiato nel JSON: `"$\\int_a^b f(x)\\,\\dd x$"`.
Il ritorno a capo LaTeX `\\` dentro `aligned`/`cases`/`pmatrix` diventa `\\\\` nel JSON.
Le virgolette doppie dentro il testo vanno scritte `\"` oppure sostituite da « ».

### LaTeX supportato (KaTeX 0.16)

- Ambienti ammessi solo dentro `$$...$$`: `aligned`, `cases`, `pmatrix`, `bmatrix`, `vmatrix`,
  `matrix`, `array`, `CD` (diagrammi commutativi, sintassi amscd: `@>f>>`, `@VVgV`, ecc.).
- **Non** usare: `align`, `equation`, `\label`, `\eqref`, `\newcommand`, `\DeclareMathOperator`,
  `\usepackage`, TikZ, `\qed`.
- Ammessi: `\operatorname{}`, `\text{}`, `\mathbb{}`, `\mathcal{}`, `\mathfrak{}`, `\mathscr{}`,
  `\xrightarrow{}`, `\hookrightarrow`, `\twoheadrightarrow`, `\lVert \rVert`, `\langle \rangle`,
  `\coloneqq`, `\overline{}`, `\widehat{}`, `\binom{}{}`, `\pmod{}`, `\bmod`.
- Macro predefinite dall'app: `\R` ℝ, `\N` ℕ, `\Z` ℤ, `\Q` ℚ, `\C` ℂ, `\F` 𝔽, `\E` 𝔼, `\PP` ℙ,
  `\Var`, `\Cov`, `\dd` (d diritta dei differenziali).
- Nei titoli non si usa LaTeX.

## 4. Glossario (`data/glossary.json → terms[]`)

```json
{
  "id": "spazio-metrico",
  "term": "Spazio metrico",
  "branch": "topologia",
  "definition": "Coppia $(X,d)$ dove ... (40–120 parole, stesso markup delle pillole)",
  "see": ["compattezza", "spazio-normato"]
}
```

- `id`: minuscolo con trattini, senza accenti (es. `continuita`).
- `see`: 0–4 id di altri termini del glossario.
- Le pillole correlate a un termine sono calcolate automaticamente dai link `[[g:...]]`.

## 5. Grafici interattivi (campo facoltativo `plot`)

Da usare solo quando un grafico aiuta davvero (circa una pillola su tre).

```json
"plot": {
  "caption": "Somme parziali della serie di Fourier dell'onda quadra",
  "x": [-6.3, 6.3],
  "y": [-1.6, 1.6],
  "param": { "name": "N", "label": "Numero di armoniche $N$", "min": 1, "max": 40, "step": 1, "value": 3 },
  "functions": [
    { "expr": "sign(sin(x))", "label": "onda quadra", "muted": true },
    { "expr": "sum(1, N, k => 4/(PI*(2*k-1))*sin((2*k-1)*x))", "label": "$S_N(x)$" }
  ],
  "points": [ { "x": "0", "y": "0", "label": "origine" } ]
}
```

- Le espressioni sono in sintassi JavaScript. Sono disponibili senza prefisso: `sin cos tan asin acos
  atan atan2 sinh cosh tanh exp log log2 log10 sqrt cbrt abs pow floor ceil round sign min max hypot
  PI E`.
- Aiuti: `sum(a, b, k => espr)` somma per k = a..b; `prod(a, b, k => espr)`;
  `iter(n, x0, y => espr)` applica n volte la funzione a partire da x0;
  `fact(n)`, `binom(n, k)`.
- Variabili: `x`, il nome del parametro (es. `N`) e il suo alias `p`. Il parametro è facoltativo.
- `functions`: 1–4 curve. `muted: true` disegna la curva in grigio (riferimento).
- `points`: facoltativi; `x` e `y` sono espressioni che possono dipendere dal parametro.
- `label` e `caption` possono contenere LaTeX inline.
- `log` è il logaritmo naturale.

## 6. Branche (id)

| id | Nome |
|---|---|
| analisi-1 | Analisi matematica 1 |
| analisi-2 | Analisi matematica 2 |
| analisi-3 | Analisi matematica 3 |
| algebra-lineare | Algebra lineare |
| algebra-astratta | Algebra astratta |
| geometria-analitica | Geometria analitica |
| geometria-differenziale | Geometria differenziale |
| geometria-algebrica | Geometria algebrica |
| topologia | Topologia |
| analisi-funzionale | Analisi funzionale |
| analisi-complessa | Analisi complessa |
| analisi-numerica | Analisi numerica |
| teoria-numeri | Teoria dei numeri |
| teoria-insiemi | Teoria degli insiemi |
| teoria-misura | Teoria della misura |
| teoria-gruppi | Teoria dei gruppi |
| teoria-categorie | Teoria delle categorie |
| teoria-grafi | Teoria dei grafi |
| logica | Logica matematica |
| probabilita | Calcolo delle probabilità |
| statistica | Statistica matematica |
| equazioni-differenziali | Equazioni differenziali |
| matematica-discreta | Matematica discreta |
| matematica-computazionale | Matematica computazionale |
| sistemi-dinamici | Sistemi dinamici |
| calcolo-tensoriale | Calcolo tensoriale |
| matematica-finanziaria | Matematica finanziaria |

## 7. Gruppo 1 — elenco delle pillole (id, branca, titolo, difficoltà)

Questi id sono validi come destinazione di `[[p:...]]` e di `connections[].pill`.

| id | branca | titolo | diff. |
|---|---|---|---|
| an1-zeri | analisi-1 | Teorema degli zeri e dei valori intermedi | 1 |
| an1-lagrange | analisi-1 | Teorema di Lagrange (del valor medio) | 2 |
| an2-differenziabilita | analisi-2 | Differenziabilità in ℝⁿ e teorema del differenziale totale | 2 |
| an2-moltiplicatori | analisi-2 | Moltiplicatori di Lagrange | 3 |
| an3-fourier | analisi-3 | Serie di Fourier e teorema di convergenza puntuale | 3 |
| an3-green | analisi-3 | Teorema di Green nel piano | 3 |
| acx-cauchy-riemann | analisi-complessa | Funzioni olomorfe ed equazioni di Cauchy–Riemann | 2 |
| acx-residui | analisi-complessa | Teorema dei residui | 4 |
| afu-contrazioni | analisi-funzionale | Teorema delle contrazioni di Banach–Caccioppoli | 2 |
| afu-riesz | analisi-funzionale | Teorema di rappresentazione di Riesz negli spazi di Hilbert | 4 |
| mis-vitali | teoria-misura | Insiemi non misurabili: la costruzione di Vitali | 3 |
| mis-convergenza-dominata | teoria-misura | Teorema della convergenza dominata di Lebesgue | 3 |
| al-rango | algebra-lineare | Teorema del rango (nullità + rango) | 1 |
| al-spettrale | algebra-lineare | Teorema spettrale per matrici simmetriche reali | 3 |
| aa-ideali | algebra-astratta | Ideali, anelli quoziente e primo teorema di isomorfismo | 2 |
| aa-campi-finiti | algebra-astratta | Campi finiti di ordine pⁿ: esistenza e unicità | 4 |
| grp-lagrange | teoria-gruppi | Teorema di Lagrange per i gruppi finiti | 1 |
| grp-sylow | teoria-gruppi | Teoremi di Sylow | 4 |
| tn-fermat-eulero | teoria-numeri | Piccolo teorema di Fermat e teorema di Eulero | 1 |
| tn-reciprocita | teoria-numeri | Legge di reciprocità quadratica | 4 |
| cat-funtori | teoria-categorie | Categorie, funtori e trasformazioni naturali | 3 |
| cat-yoneda | teoria-categorie | Lemma di Yoneda | 5 |
| ten-trasformazione | calcolo-tensoriale | Tensori e leggi di trasformazione: covarianza e controvarianza | 3 |
| ten-metrica | calcolo-tensoriale | Tensore metrico, innalzamento e abbassamento degli indici | 3 |
| ga-distanza-piano | geometria-analitica | Distanza punto–piano e proiezione ortogonale in ℝ³ | 1 |
| ga-coniche | geometria-analitica | Classificazione delle coniche mediante invarianti | 2 |
| gd-frenet | geometria-differenziale | Curvatura, torsione e formule di Frenet–Serret | 3 |
| gd-egregium | geometria-differenziale | Curvatura gaussiana e Theorema Egregium | 4 |
| galg-zariski | geometria-algebrica | Insiemi algebrici affini e topologia di Zariski | 3 |
| galg-nullstellensatz | geometria-algebrica | Nullstellensatz di Hilbert | 4 |
| top-heine-borel | topologia | Compattezza e teorema di Heine–Borel | 2 |
| top-pi1-cerchio | topologia | Il gruppo fondamentale della circonferenza | 4 |
| sd-lyapunov | sistemi-dinamici | Stabilità degli equilibri e metodo di Lyapunov | 3 |
| sd-logistica | sistemi-dinamici | La mappa logistica e il raddoppio del periodo | 3 |
| ins-cantor | teoria-insiemi | Teorema di Cantor e non numerabilità di ℝ | 1 |
| ins-zorn | teoria-insiemi | Lemma di Zorn ed esistenza di una base in ogni spazio vettoriale | 3 |
| log-compattezza | logica | Teorema di compattezza della logica del primo ordine | 3 |
| log-incompletezza | logica | Teoremi di incompletezza di Gödel | 5 |
| gr-euleriani | teoria-grafi | Cammini e circuiti euleriani | 1 |
| gr-planari | teoria-grafi | Grafi planari e formula di Eulero | 2 |
| md-inclusione-esclusione | matematica-discreta | Principio di inclusione–esclusione e dismutazioni | 2 |
| md-ricorrenze | matematica-discreta | Ricorrenze lineari e funzioni generatrici | 2 |
| mc-euclide | matematica-computazionale | Algoritmo di Euclide esteso e teorema di Lamé | 2 |
| mc-fft | matematica-computazionale | La trasformata di Fourier veloce (FFT) | 3 |
| pr-grandi-numeri | probabilita | Legge debole dei grandi numeri | 2 |
| pr-limite-centrale | probabilita | Teorema del limite centrale | 4 |
| st-max-verosimiglianza | statistica | Stimatori di massima verosimiglianza | 3 |
| st-cramer-rao | statistica | Disuguaglianza di Cramér–Rao | 4 |
| ed-coefficienti-costanti | equazioni-differenziali | Equazioni lineari a coefficienti costanti | 2 |
| ed-cauchy-lipschitz | equazioni-differenziali | Teorema di esistenza e unicità di Cauchy–Lipschitz | 3 |
| num-newton | analisi-numerica | Metodo di Newton e convergenza quadratica | 2 |
| num-condizionamento | analisi-numerica | Numero di condizionamento e stabilità dei sistemi lineari | 3 |
| mf-capitalizzazione | matematica-finanziaria | Capitalizzazione composta, continua e valore attuale | 1 |
| mf-binomiale | matematica-finanziaria | Il modello binomiale e la valutazione neutrale al rischio | 3 |

## 8. Glossario — id previsti per branca

Questi id sono validi come destinazione di `[[g:...]]`. Ogni termine è redatto da chi cura la sua branca.

- **analisi-1**: limite, continuita, derivata, estremo-superiore, successione-di-cauchy
- **analisi-2**: differenziabilita, gradiente, matrice-hessiana, punto-critico
- **analisi-3**: serie-di-fourier, campo-vettoriale, forma-differenziale, convergenza-uniforme
- **analisi-complessa**: funzione-olomorfa, residuo, singolarita-isolata, serie-di-laurent
- **analisi-funzionale**: spazio-normato, spazio-di-banach, spazio-di-hilbert, contrazione, spazio-duale
- **teoria-misura**: sigma-algebra, misura, funzione-misurabile, integrale-di-lebesgue, quasi-ovunque
- **algebra-lineare**: spazio-vettoriale, applicazione-lineare, base, nucleo, rango, autovalore, polinomio-caratteristico
- **algebra-astratta**: anello, ideale, campo, omomorfismo, polinomio-irriducibile
- **teoria-gruppi**: gruppo, sottogruppo, sottogruppo-normale, ordine-di-un-gruppo, azione-di-gruppo
- **teoria-numeri**: congruenza, numero-primo, funzione-phi-di-eulero, residuo-quadratico, simbolo-di-legendre
- **teoria-categorie**: categoria, funtore, trasformazione-naturale, funtore-rappresentabile
- **calcolo-tensoriale**: tensore, convenzione-di-einstein, tensore-metrico, delta-di-kronecker
- **geometria-analitica**: prodotto-scalare, proiezione-ortogonale, conica, forma-quadratica
- **geometria-differenziale**: curvatura, torsione, superficie-regolare, curvatura-gaussiana, prima-forma-fondamentale
- **geometria-algebrica**: insieme-algebrico, topologia-di-zariski, radicale-di-un-ideale, varieta-affine
- **topologia**: spazio-topologico, spazio-metrico, compattezza, connessione, omotopia, gruppo-fondamentale
- **sistemi-dinamici**: punto-di-equilibrio, funzione-di-lyapunov, orbita, biforcazione, caos
- **teoria-insiemi**: cardinalita, insieme-numerabile, assioma-della-scelta, ordine-parziale
- **logica**: formula, struttura-e-modello, teoria-coerente, conseguenza-logica, aritmetica-di-peano
- **teoria-grafi**: grafo, grado-di-un-vertice, cammino, grafo-connesso, grafo-planare, albero
- **matematica-discreta**: coefficiente-binomiale, permutazione, funzione-generatrice, relazione-di-ricorrenza
- **matematica-computazionale**: algoritmo, complessita-computazionale, notazione-o-grande, massimo-comun-divisore
- **probabilita**: spazio-di-probabilita, variabile-aleatoria, valore-atteso, varianza, indipendenza, convergenza-in-distribuzione
- **statistica**: stimatore, verosimiglianza, informazione-di-fisher, stimatore-corretto
- **equazioni-differenziali**: problema-di-cauchy, funzione-lipschitziana, equazione-caratteristica, soluzione-massimale
- **analisi-numerica**: ordine-di-convergenza, norma-matriciale, numero-di-condizionamento, errore-di-arrotondamento
- **matematica-finanziaria**: tasso-di-interesse, valore-attuale, arbitraggio, misura-neutrale-al-rischio

## 9. Procedura per un nuovo gruppo

1. Scegli gli argomenti, bilanciando le branche e i livelli. Assegna id nuovi e stabili.
2. Redigi le pillole e gli eventuali nuovi termini del glossario secondo questa guida.
3. Aggiungili in coda a `data/pills.json` e `data/glossary.json` con `"group": N`, e aggiungi in
   `groups` la voce `{ "id": N, "released": "AAAA-MM-GG" }` con una data **uguale o successiva**
   al giorno di pubblicazione. Il calendario è riproducibile: le pillole del gruppo entrano nel
   percorso solo da quella data, così i giorni passati non cambiano, né nell'app né nel widget.
   Non modificare, rimuovere o riordinare le pillole esistenti e non cambiarne branca o difficoltà.
4. Avvia un server locale e apri `tools/validate.html`: correggi tutti gli errori segnalati
   (JSON, campi, link, formule KaTeX, grafici).
5. Rileggi ogni pillola nell'app, con particolare attenzione a ipotesi, calcoli e riferimenti.
6. Incrementa `CACHE_VERSION` in `sw.js` e `version` in `data/pills.json`, poi pubblica.
