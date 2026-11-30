# PiMate Daily

**Una pillola di matematica universitaria al giorno.** PiMate Daily è una Progressive Web App pensata per iPhone: ogni giorno, alla mezzanotte locale, sblocca una nuova pillola rigorosa (definizioni, enunciati con tutte le ipotesi, dimostrazioni, esempi svolti, controesempi, esercizi) e conserva tutte le precedenti in un archivio consultabile anche offline.

L'app funziona interamente su hosting statico gratuito (GitHub Pages). Non serve alcun servizio a pagamento. Solo le notifiche **ad app chiusa** richiedono un piccolo server, facoltativo (vedi [Notifiche](#notifiche-giornaliere)).

---

## Funzionalità

| Sezione | Contenuto |
|---|---|
| **Oggi** | La pillola del giorno, conto alla rovescia per la prossima, serie di studio, avviso delle pillole da recuperare. |
| **Archivio** | Tutte le pillole sbloccate in ordine cronologico, ricerca matematica (pillole e glossario), filtri per materia, difficoltà e stato, vista **calendario**. |
| **Esplora** | Le 27 branche, ciascuna con descrizione, pillole in ordine di difficoltà e termini del glossario. |
| **Preferiti** | Le pillole salvate. |
| **Glossario** | Dizionario dei termini, con definizioni in LaTeX, voci correlate e pillole che li citano. |
| **Statistiche** | Pillole lette, serie attuale e record, tempo di studio, materie esplorate, percentuale di completamento, calendario delle attività, esercizi completati. |
| **Impostazioni** | Tema scuro, chiaro o di sistema; dimensione del testo; orario delle notifiche; difficoltà e materie preferite; modalità enciclopedia; esportazione e importazione dei progressi. |

Ogni pillola contiene: titolo, branca, difficoltà (1–5), prerequisiti, intuizione, definizione formale, enunciato rigoroso, spiegazione approfondita, dimostrazione espandibile, esempio svolto, controesempio, interpretazione geometrica, applicazioni, collegamenti ad altre pillole, esercizio con soluzione nascosta, riferimenti bibliografici e tempo di lettura. Alcune pillole includono un **grafico interattivo** (cursore per il parametro, lettura dei valori al tocco, tabella numerica).

Altre funzioni: formule KaTeX (incluse nel progetto, funzionano offline), collegamenti ipertestuali ai termini del glossario (si aprono in un foglio senza lasciare la pillola), condivisione tramite il foglio di condivisione di iOS, modalità di lettura senza distrazioni, salvataggio automatico, conteggio del tempo di studio effettivo.

### Il sistema giornaliero

- La data si calcola nell'**ora locale** del dispositivo: la nuova pillola compare alle 00:00 e resta la stessa per tutta la giornata.
- Il percorso parte dal primo avvio. Ogni giorno, anche quelli in cui l'app non viene aperta, riceve la sua pillola: le pillole perse restano **da recuperare** nell'archivio.
- Nessuna pillola si ripete finché il database non è esaurito. Dopo inizia un nuovo ciclo.
- Le branche si alternano: viene proposta quella usata meno di recente. Le materie preferite ricevono un vantaggio. Dentro una branca si parte dalla pillola più semplice (o da quella più vicina alla difficoltà preferita).
- Le assegnazioni passate sono salvate e non cambiano più. Le pillole aggiunte in futuro entrano automaticamente nel ciclo in corso.
- Le pillole non ancora sbloccate si possono vedere in **anteprima** (pulsante dedicato) o tutte insieme con la **modalità enciclopedia**.

---

## Struttura del progetto

```
index.html              pagina dell'app
manifest.json           Web App Manifest (installazione su Home)
sw.js                   service worker: offline e notifiche push
.nojekyll               disattiva l'elaborazione Jekyll di GitHub Pages
css/style.css           stile (scuro OLED predefinito, accenti viola, safe area iPhone)
js/app.js               avvio, navigazione, viste
js/daily.js             sistema giornaliero (sblocco, alternanza, recupero)
js/storage.js           salvataggio dei progressi in LocalStorage
js/statistics.js        statistiche e cronometro dello studio
js/search.js            ricerca matematica
js/render.js            markup dei contenuti e formule KaTeX
js/plot.js              grafici interattivi
js/notifications.js     notifiche locali e Web Push
js/icons.js, js/ui.js   icone e componenti di interfaccia
js/config.js            versione e configurazione Web Push
data/pills.json         database delle pillole e delle branche
data/glossary.json      glossario
icons/                  icona π (SVG e PNG)
vendor/katex/           KaTeX 0.16.22 (licenza MIT in vendor/katex/LICENSE)
docs/GUIDA-CONTENUTI.md formato dei contenuti e procedura per i nuovi gruppi
tools/validate.html     validatore dei contenuti (formule, link, schema)
push-server/            server Web Push facoltativo (Python)
```

---

## Provarla sul computer

Serve un server locale: aprendo `index.html` con doppio clic il browser blocca il caricamento dei dati. Con Python 3 installato, apri un terminale nella cartella del progetto ed esegui:

```powershell
python -m http.server 8765
```

Poi visita <http://localhost:8765/>. Per controllare i contenuti apri <http://localhost:8765/tools/validate.html>.

---

## Pubblicazione gratuita su GitHub Pages

### Metodo 1 — dal browser, senza installare nulla

1. Crea un account gratuito su [github.com](https://github.com) e accedi.
2. In alto a destra scegli **+ → New repository**. Nome, ad esempio, `pimate-daily`. Visibilità **Public** (GitHub Pages gratuito richiede un repository pubblico). Premi **Create repository**.
3. Nella pagina del repository vuoto clicca **uploading an existing file**.
4. Trascina nella pagina **il contenuto** della cartella del progetto: `index.html`, `manifest.json`, `sw.js`, `.nojekyll`, `README.md` e le cartelle `css`, `js`, `data`, `icons`, `vendor`, `docs`, `tools`, `push-server`. Non serve caricare la cartella `.claude` (configurazione locale di sviluppo). Il trascinamento delle cartelle funziona in Chrome, Edge e Safari recenti. Controlla nell'elenco che compaiano anche i file dentro `vendor/katex/fonts`.
5. In fondo alla pagina premi **Commit changes**.
6. Apri **Settings → Pages**. In *Build and deployment* scegli **Source: Deploy from a branch**, poi **Branch: main** e cartella **/ (root)**. Premi **Save**.
7. Dopo uno o due minuti, in cima alla stessa pagina compare l'indirizzo pubblico, nel formato `https://NOME-UTENTE.github.io/pimate-daily/`. Lo stato della pubblicazione si vede nella scheda **Actions**.

### Metodo 2 — con Git

```powershell
git init
git add .
git commit -m "PiMate Daily"
git branch -M main
git remote add origin https://github.com/NOME-UTENTE/pimate-daily.git
git push -u origin main
```

Poi esegui il passo 6 del metodo 1.

### Aggiornamenti

Quando modifichi o aggiungi file, **incrementa `CACHE_VERSION` in `sw.js`** (es. da `v1.0.0` a `v1.1.0`) e carica di nuovo i file modificati. Al successivo avvio l'app scarica la nuova versione e mostra il pulsante **Aggiorna**. Tutti i percorsi sono relativi, quindi l'app funziona anche nella sottocartella `/pimate-daily/`.

---

## Installazione su iPhone

1. Apri **Safari** e visita l'indirizzo pubblicato (`https://NOME-UTENTE.github.io/pimate-daily/`).
2. Tocca il pulsante **Condividi** (il quadrato con la freccia verso l'alto).
3. Scorri e scegli **Aggiungi alla schermata Home**. Se compare l'opzione **Apri come app web**, lasciala attiva.
4. Conferma il nome **PiMate** e tocca **Aggiungi**: sulla schermata Home compare l'icona π.
5. Apri l'app dall'icona con la connessione attiva: interfaccia, pillole, glossario e font delle formule vengono salvati per l'uso **offline**.

Note:
- L'app installata ha uno spazio dati separato da Safari: i progressi fatti in Safari non compaiono nell'app installata e viceversa. Per trasferirli usa **Impostazioni → Esporta / Importa i progressi**.
- I dati restano solo sul dispositivo. Esporta periodicamente un backup, soprattutto prima di cambiare telefono.

---

## Notifiche giornaliere

Sono disponibili due livelli.

**1. Promemoria locale (nessun server).** Attivalo in **Impostazioni → Notifiche**. Su iPhone richiede iOS 16.4 o successivo e l'app aperta dall'icona sulla schermata Home. Il promemoria viene mostrato all'orario scelto **solo se l'app è aperta** in quel momento: iOS non consente a una web app di programmare notifiche future senza un server.

**2. Notifiche Web Push (ad app chiusa), con server esterno.** La cartella `push-server/` contiene un piccolo server in Python. Riceve le sottoscrizioni dei dispositivi e invia ogni giorno, all'orario locale scelto da ciascuno, la notifica "La pillola di oggi è pronta". Requisiti:

- un computer o server sempre acceso, con Python 3.9 o successivo;
- un indirizzo **HTTPS** che punti al server. GitHub Pages usa HTTPS, quindi il browser blocca le chiamate verso indirizzi `http://`.

Configurazione:

1. Installa le dipendenze e genera le chiavi VAPID (conserva il file `.pem` in una cartella privata, fuori dal sito pubblicato):

   ```powershell
   cd push-server
   python -m pip install -r requirements.txt
   python genera_chiavi.py C:\percorso\privato\vapid.pem
   ```

2. Copia la chiave pubblica stampata in `js/config.js` → `PUSH_CONFIG.vapidPublicKey`, e l'indirizzo HTTPS del server in `PUSH_CONFIG.endpoint` (senza barra finale). Incrementa `CACHE_VERSION` in `sw.js` e ripubblica l'app.
3. Avvia il server con le variabili d'ambiente (esempio PowerShell):

   ```powershell
   $env:PIMATE_ORIGIN = "https://NOME-UTENTE.github.io"
   $env:VAPID_PRIVATE_KEY = "C:\percorso\privato\vapid.pem"
   $env:VAPID_SUBJECT = "mailto:tuo-indirizzo@example.org"
   python server.py
   ```

   L'origine è solo schema e dominio, senza `/pimate-daily`. Il server ascolta su `127.0.0.1:8787`.
4. Rendi il server raggiungibile in HTTPS con un proxy inverso. Ad esempio, con [Caddy](https://caddyserver.com) e un dominio che punta al server, basta un `Caddyfile` con `promemoria.tuodominio.it { reverse_proxy 127.0.0.1:8787 }`. In alternativa puoi usare un tunnel HTTPS (ad esempio Cloudflare Tunnel).
5. Sull'iPhone apri l'app dalla Home, vai in **Impostazioni → Notifiche**, scegli l'orario e attiva il promemoria. Lo stato sotto l'interruttore conferma la sottoscrizione push.

Endpoint del server: `POST /subscribe`, `POST /unsubscribe`, `GET /health`. Il server conserva solo la sottoscrizione push, l'orario, il fuso orario e la data dell'ultimo invio, nel file `subscriptions.json`. I progressi di studio restano sul telefono.

---

## Fasi di sviluppo e crescita del database

**Fase 1 — versione funzionante (questa).** App completa e **gruppo 1** di contenuti: 54 pillole (due per ciascuna delle 27 branche) e il glossario delle stesse branche. Ogni pillola è stata controllata con `tools/validate.html`: schema, collegamenti, compilazione KaTeX rigorosa di ogni formula, grafici.

**Fasi successive — gruppi verificabili fino a 365 pillole.** Il database cresce per gruppi di circa 50 pillole, bilanciati tra branche e livelli, fino a 365 (gruppi 2–8). Per ogni gruppo:

1. redazione secondo [`docs/GUIDA-CONTENUTI.md`](docs/GUIDA-CONTENUTI.md): ipotesi complete, dimostrazioni non inventate (o schemi dichiarati con riferimento), riferimenti a testi reali;
2. aggiunta in coda a `data/pills.json` e `data/glossary.json`, senza modificare gli id esistenti (preferiti e statistiche dipendono da essi);
3. validazione con `tools/validate.html` (zero errori) e rilettura nell'app;
4. incremento di `CACHE_VERSION` in `sw.js` e pubblicazione.

Le nuove pillole entrano automaticamente nel ciclo giornaliero di chi usa già l'app, senza alterare le pillole già sbloccate.

---

## Privacy

Nessun tracciamento, nessun account, nessuna richiesta a servizi esterni: font e librerie sono inclusi nel progetto. I progressi restano nel LocalStorage del dispositivo. Il server push facoltativo riceve solo i dati tecnici necessari all'invio.

## Licenze

Codice e contenuti: del proprietario del repository. KaTeX: licenza MIT (`vendor/katex/LICENSE`).
