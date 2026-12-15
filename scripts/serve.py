"""Petit serveur local pour essayer dist/, avec une politique de sécurité proche de celle d'un artefact Claude.

Usage : python3 scripts/serve.py [port] [dossier]    (par défaut 8766 et dist/, adresse http://127.0.0.1:8766)
"""
import functools
import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
DIST = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist")

POLICY = (
    "default-src 'none'; "
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; "
    "style-src 'self' 'unsafe-inline'; font-src 'self' data:; "
    "img-src 'self' data: blob:; media-src 'self' data: blob:; "
    "connect-src 'self' blob: data:; worker-src 'self' blob:"
)


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Content-Security-Policy", POLICY)
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if not os.path.isdir(DIST):
    sys.exit("dist/ n'existe pas : lancez d'abord « npm run build ».")

handler = functools.partial(Handler, directory=DIST)
print(f"Studio vidéo vertical : http://127.0.0.1:{PORT}  (Ctrl+C pour arrêter)")
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()
