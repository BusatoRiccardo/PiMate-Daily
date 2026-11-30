"""PiMate Daily — server Web Push facoltativo.

Riceve le sottoscrizioni dall'app (POST /subscribe, POST /unsubscribe) e ogni giorno,
all'orario locale scelto da ciascun dispositivo, invia la notifica "La pillola di oggi è pronta".

Variabili d'ambiente:
  PIMATE_ORIGIN      origine dell'app autorizzata (CORS), es. https://nomeutente.github.io  [obbligatoria]
  VAPID_PRIVATE_KEY  percorso del file PEM generato da genera_chiavi.py                  [obbligatoria]
  VAPID_SUBJECT      contatto per i servizi push, es. mailto:tuo-indirizzo@example.org    [obbligatoria]
  PIMATE_DATA        file JSON delle sottoscrizioni (predefinito: subscriptions.json)
  HOST / PORT        indirizzo di ascolto (predefiniti: 127.0.0.1 / 8787)

Avvio:  python server.py
"""
from __future__ import annotations

import json
import os
import re
import sys
import threading
import time
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

try:
    from pywebpush import WebPushException, webpush
except ImportError:  # pragma: no cover
    sys.exit("Manca la libreria pywebpush: esegui  pip install -r requirements.txt")

ORIGIN = os.environ.get("PIMATE_ORIGIN", "").rstrip("/")
KEY_FILE = os.environ.get("VAPID_PRIVATE_KEY", "")
SUBJECT = os.environ.get("VAPID_SUBJECT", "")
DATA_FILE = os.environ.get("PIMATE_DATA", os.path.join(os.path.dirname(os.path.abspath(__file__)), "subscriptions.json"))
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8787"))

MAX_BODY = 16 * 1024
MAX_SUBS = 10000
SEND_WINDOW_MIN = 180          # invia entro 3 ore dall'orario scelto (es. dopo un riavvio del server)
CHECK_EVERY_S = 30
TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
PAYLOAD = {
    "title": "La pillola di oggi è pronta",
    "body": "Apri PiMate Daily per la nuova pillola di matematica universitaria.",
    "url": "./#/oggi",
}

lock = threading.Lock()


def load() -> dict:
    try:
        with open(DATA_FILE, encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except FileNotFoundError:
        return {}
    except (OSError, json.JSONDecodeError) as exc:
        print(f"[avviso] impossibile leggere {DATA_FILE}: {exc}", file=sys.stderr)
        return {}


def save(subs: dict) -> None:
    tmp = DATA_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(subs, f, ensure_ascii=False, indent=1)
    os.replace(tmp, DATA_FILE)


SUBS = load()


def valid_subscription(sub) -> bool:
    if not isinstance(sub, dict):
        return False
    endpoint = sub.get("endpoint")
    keys = sub.get("keys") or {}
    if not isinstance(endpoint, str) or len(endpoint) > 1024 or urlparse(endpoint).scheme != "https":
        return False
    return isinstance(keys.get("p256dh"), str) and isinstance(keys.get("auth"), str)


class Handler(BaseHTTPRequestHandler):
    server_version = "PiMatePush/1.0"

    def _cors(self) -> None:
        if ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ORIGIN)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "86400")

    def _reply(self, status: int, body: dict) -> None:
        raw = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        return origin is None or origin.rstrip("/") == ORIGIN

    def _json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            return None
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None

    def do_OPTIONS(self):  # noqa: N802
        self.send_response(204 if self._origin_ok() else 403)
        self._cors()
        self.end_headers()

    def do_GET(self):  # noqa: N802
        if self.path.rstrip("/") == "/health":
            with lock:
                n = len(SUBS)
            self._reply(200, {"ok": True, "subscriptions": n})
        else:
            self._reply(404, {"error": "not found"})

    def do_POST(self):  # noqa: N802
        if not self._origin_ok():
            self._reply(403, {"error": "origin not allowed"})
            return
        body = self._json()
        if body is None:
            self._reply(400, {"error": "invalid json"})
            return
        path = self.path.rstrip("/")
        if path == "/subscribe":
            sub, at, tz = body.get("subscription"), body.get("time"), body.get("timeZone")
            if not valid_subscription(sub) or not isinstance(at, str) or not TIME_RE.match(at):
                self._reply(400, {"error": "invalid subscription or time"})
                return
            try:
                ZoneInfo(str(tz))
            except (ZoneInfoNotFoundError, ValueError):
                self._reply(400, {"error": "invalid time zone"})
                return
            with lock:
                if sub["endpoint"] not in SUBS and len(SUBS) >= MAX_SUBS:
                    self._reply(507, {"error": "too many subscriptions"})
                    return
                prev = SUBS.get(sub["endpoint"], {})
                SUBS[sub["endpoint"]] = {
                    "subscription": {"endpoint": sub["endpoint"], "keys": {"p256dh": sub["keys"]["p256dh"], "auth": sub["keys"]["auth"]}},
                    "time": at,
                    "timeZone": str(tz),
                    "lastSent": prev.get("lastSent"),
                }
                save(SUBS)
            self._reply(200, {"ok": True})
        elif path == "/unsubscribe":
            endpoint = body.get("endpoint")
            with lock:
                if isinstance(endpoint, str) and SUBS.pop(endpoint, None) is not None:
                    save(SUBS)
            self._reply(200, {"ok": True})
        else:
            self._reply(404, {"error": "not found"})

    def log_message(self, fmt, *args):  # meno rumore, nessun dato personale nei log
        sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))


def due(entry: dict, now_utc: datetime) -> str | None:
    """Restituisce la data locale (YYYY-MM-DD) se la notifica va inviata ora, altrimenti None."""
    local = now_utc.astimezone(ZoneInfo(entry["timeZone"]))
    h, m = map(int, entry["time"].split(":"))
    target = local.replace(hour=h, minute=m, second=0, microsecond=0)
    today = local.strftime("%Y-%m-%d")
    if entry.get("lastSent") == today:
        return None
    if target <= local <= target + timedelta(minutes=SEND_WINDOW_MIN):
        return today
    return None


def scheduler() -> None:
    while True:
        now = datetime.now().astimezone()
        with lock:
            items = list(SUBS.items())
        for endpoint, entry in items:
            try:
                day = due(entry, now)
            except (ZoneInfoNotFoundError, ValueError, KeyError):
                continue
            if not day:
                continue
            gone = False
            try:
                webpush(
                    subscription_info=entry["subscription"],
                    data=json.dumps(PAYLOAD),
                    vapid_private_key=KEY_FILE,
                    vapid_claims={"sub": SUBJECT},
                    ttl=6 * 3600,
                )
                print(f"[push] inviata ({entry['timeZone']} {entry['time']})")
            except WebPushException as exc:
                status = getattr(getattr(exc, "response", None), "status_code", None)
                gone = status in (404, 410)
                print(f"[push] errore {status}: {'sottoscrizione scaduta, rimossa' if gone else exc}", file=sys.stderr)
            with lock:
                if gone:
                    SUBS.pop(endpoint, None)
                elif endpoint in SUBS:
                    SUBS[endpoint]["lastSent"] = day
                save(SUBS)
        time.sleep(CHECK_EVERY_S)


def main() -> None:
    missing = [n for n, v in (("PIMATE_ORIGIN", ORIGIN), ("VAPID_PRIVATE_KEY", KEY_FILE), ("VAPID_SUBJECT", SUBJECT)) if not v]
    if missing:
        sys.exit("Variabili d'ambiente mancanti: " + ", ".join(missing))
    if not os.path.isfile(KEY_FILE):
        sys.exit(f"File della chiave VAPID non trovato: {KEY_FILE}")
    threading.Thread(target=scheduler, daemon=True).start()
    httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"PiMate push server in ascolto su http://{HOST}:{PORT} (origine autorizzata: {ORIGIN})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
