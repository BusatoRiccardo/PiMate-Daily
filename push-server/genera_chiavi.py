"""Genera la coppia di chiavi VAPID per le notifiche Web Push di PiMate Daily.

Uso:  python genera_chiavi.py <percorso-file-privato.pem>

Salva la chiave privata in formato PEM (da tenere segreta, solo sul server) e stampa la
chiave pubblica in base64url da copiare in js/config.js (PUSH_CONFIG.vapidPublicKey).
"""
import base64
import os
import sys

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("Uso: python genera_chiavi.py <percorso-file-privato.pem>")
    path = sys.argv[1]
    if os.path.exists(path):
        sys.exit(f"Il file {path} esiste già: non lo sovrascrivo.")
    key = ec.generate_private_key(ec.SECP256R1())
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(pem)
    raw = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    public = base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")
    print(f"Chiave privata salvata in: {path}")
    print("Chiave pubblica (copiala in js/config.js → PUSH_CONFIG.vapidPublicKey):")
    print(public)


if __name__ == "__main__":
    main()
