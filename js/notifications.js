// Notifiche giornaliere.
// - Con server Web Push configurato (js/config.js): notifiche anche ad app chiusa.
// - Senza server: promemoria locale, recapitato solo se l'app è aperta all'orario scelto.
import { PUSH_CONFIG } from './config.js';
import { dateKey } from './daily.js';

export function support() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return {
    notification: 'Notification' in window,
    sw: 'serviceWorker' in navigator,
    push: 'PushManager' in window,
    standalone,
    ios,
    permission: 'Notification' in window ? Notification.permission : 'unsupported',
    serverConfigured: Boolean(PUSH_CONFIG.vapidPublicKey && PUSH_CONFIG.endpoint)
  };
}

export function statusText(state) {
  const s = support();
  if (!s.notification) {
    return s.ios && !s.standalone
      ? 'Su iPhone le notifiche sono disponibili da iOS 16.4 solo per l\'app aggiunta alla schermata Home: aprila dall\'icona π.'
      : 'Questo browser non supporta le notifiche.';
  }
  if (s.permission === 'denied') return 'Permesso negato: riattiva le notifiche per PiMate dalle impostazioni di sistema.';
  if (!state.settings.notifyEnabled) return 'Promemoria disattivato.';
  if (state.push && s.serverConfigured) return `Notifiche push attive alle ${state.settings.notifyTime} (fuso ${state.push.timeZone}), anche ad app chiusa.`;
  if (s.serverConfigured) return 'Server push configurato: riattiva il promemoria per completare la sottoscrizione.';
  return `Promemoria locale alle ${state.settings.notifyTime}: arriva solo se l'app è aperta. Per ricevere notifiche ad app chiusa serve il server Web Push descritto nel README.`;
}

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const endpointUrl = (path) => `${PUSH_CONFIG.endpoint.replace(/\/+$/, '')}${path}`;

export async function subscribePush(store) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(PUSH_CONFIG.vapidPublicKey) });
  }
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const payload = { subscription: sub.toJSON(), time: store.state.settings.notifyTime, timeZone };
  const res = await fetch(endpointUrl('/subscribe'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(`Il server delle notifiche ha risposto con l'errore ${res.status}.`);
  store.update((st) => { st.push = { endpoint: sub.endpoint, time: payload.time, timeZone }; });
}

// Chiede il permesso e attiva il promemoria. Restituisce 'push' o 'local'.
export async function enable(store) {
  const s = support();
  if (!s.notification) throw new Error(statusText(store.state));
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Permesso non concesso. Puoi abilitarlo dalle impostazioni di sistema.');
  store.update((st) => { st.settings.notifyEnabled = true; });
  if (s.serverConfigured && s.push && s.sw) {
    await subscribePush(store);
    return 'push';
  }
  return 'local';
}

export async function disable(store) {
  store.update((st) => { st.settings.notifyEnabled = false; });
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        if (PUSH_CONFIG.endpoint) {
          await fetch(endpointUrl('/unsubscribe'), {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint })
          }).catch(() => {});
        }
        await sub.unsubscribe().catch(() => {});
      }
    }
  } finally {
    store.update((st) => { st.push = null; });
  }
}

// Comunica al server il nuovo orario (se la sottoscrizione push è attiva).
export async function syncTime(store) {
  const s = support();
  if (store.state.settings.notifyEnabled && s.serverConfigured && s.push && Notification.permission === 'granted') {
    await subscribePush(store);
  }
}

export async function showNotification(title, body, url = './#/oggi') {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  const opts = { body, icon: 'icons/icon-192.png', tag: 'pimate-daily', data: { url } };
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
  if (reg) { await reg.showNotification(title, opts); return true; }
  // eslint-disable-next-line no-new
  new Notification(title, opts);
  return true;
}

let localTimer = null;
// Programma il promemoria locale per il prossimo orario utile (solo ad app aperta).
export function scheduleLocal(store, getMessage) {
  clearTimeout(localTimer);
  const st = store.state.settings;
  const s = support();
  if (!st.notifyEnabled || s.permission !== 'granted') return;
  if (store.state.push && s.serverConfigured) return; // se ne occupa il server
  const [h, m] = st.notifyTime.split(':').map(Number);
  const now = new Date();
  let target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
  if (target <= now) target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, h, m, 0, 0);
  localTimer = setTimeout(async () => {
    const today = dateKey(new Date());
    if (store.state.lastNotified !== today) {
      const msg = getMessage();
      await showNotification(msg.title, msg.body).catch(() => {});
      store.update((x) => { x.lastNotified = today; }, { silent: true });
    }
    scheduleLocal(store, getMessage);
  }, Math.min(target - now, 2147483000));
}
