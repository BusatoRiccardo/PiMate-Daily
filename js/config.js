// Configurazione dell'app.
export const APP_VERSION = '1.1.0';

// Notifiche Web Push (facoltative): richiedono il server in push-server/ (vedi README).
// Lascia i campi vuoti per usare solo i promemoria locali (attivi mentre l'app è aperta).
export const PUSH_CONFIG = {
  // Chiave pubblica VAPID in base64url, stampata da push-server/genera_chiavi.py
  vapidPublicKey: '',
  // Indirizzo HTTPS del server, senza barra finale, es. 'https://promemoria.example.org'
  endpoint: ''
};
