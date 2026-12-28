"""A page on this machine, for the person who opened it.

It listens on 127.0.0.1 only. The address it prints holds a key made for this run, which the browser swaps for a cookie.
Requests without it, from another site, or under another host name are refused, so another page open in the same browser
cannot read the mind or act in it.
"""

from __future__ import annotations

import json
import secrets
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib.resources import files
from urllib.parse import parse_qsl, urlsplit

from noah.provider import ACTS, Providers, Refused, Unreachable

READS = {"understanding": {"about": str, "limit": int}, "work": {}, "look": {"ref": str, "limit": int},
         "around": {"ref": str, "depth": int, "limit": int},
         "graph": {"ref": str, "find": str, "as_of": str}, "mind_itself": {"part": str, "since": str, "until": str},
         "thinking": {},
         "exchange": {}, "brief": {"about": str, "to": str, "changes": str}}
WRITES = {"answer": {"task", "answer", "words"}, "correct": {"ref", "words"}, "report": {"kind", "words", "ref"},
          "take_in": set(), "send": {"about", "digest", "to", "changes"}, "steer": {"action", "state"}, "arrange": {"settings"}}
# A report need not be about one thing.
MAY_BE_EMPTY = {("report", "ref"), ("send", "to"), ("send", "changes"), ("steer", "state")}
PAGES = {"/": ("index.html", "text/html"), "/noah.js": ("noah.js", "text/javascript"), "/noah.css": ("noah.css", "text/css")}
LARGEST = 20000
assert set(WRITES) == set(ACTS)


class Handler(BaseHTTPRequestHandler):
    """The page, reads with GET, and the person's own answers with POST."""

    server: Server
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        """Say nothing: addresses hold what someone looked at."""

    def _send(self, status, body: bytes, kind="application/json", **headers):
        self.send_response(status)
        for name, value in {
            "Content-Type": f"{kind}; charset=utf-8", "Content-Length": str(len(body)), "Cache-Control": "no-store",
            "Content-Security-Policy": "default-src 'none'; img-src data:; script-src 'self'; style-src 'self'; "
                                       "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
            **{name.replace("_", "-"): value for name, value in headers.items()},
        }.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def _say(self, status, data):
        self._send(status, json.dumps(data, ensure_ascii=False).encode())

    def _known(self) -> bool:
        held = dict(part.strip().partition("=")[::2] for part in (self.headers.get("Cookie") or "").split(";"))
        return secrets.compare_digest(held.get(self.server.cookie, "").encode(), self.server.key.encode())

    def _here(self) -> bool:
        port = self.server.server_address[1]
        return self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}")

    def do_GET(self):
        asked = urlsplit(self.path)
        given = dict(parse_qsl(asked.query))
        if not self._here():
            return self._say(403, {"error": "Noah answers only on this machine."})
        if asked.path == "/" and secrets.compare_digest(given.get("key", "").encode(), self.server.key.encode()):
            return self._send(303, b"", "text/plain", Location="/",
                              Set_Cookie=f"{self.server.cookie}={self.server.key}; HttpOnly; SameSite=Strict; Path=/")
        if not self._known():
            return self._send(403, b"Open the address that Noah printed when it started.", "text/plain")
        if asked.path in PAGES:
            name, kind = PAGES[asked.path]
            return self._send(200, files("noah").joinpath("static", name).read_bytes(), kind)
        operation = asked.path.removeprefix("/api/")
        if operation == "hello":
            return self._ask(self.server.providers.hello)
        if operation not in READS:
            return self._say(404, {"error": "There is nothing here."})
        try:
            arguments = {name: READS[operation][name](value) for name, value in given.items()}
        except (KeyError, ValueError):
            return self._say(400, {"error": f"{operation} takes {', '.join(READS[operation]) or 'nothing'}."})
        return self._ask(lambda: self.server.providers.ask(operation, arguments))

    def do_POST(self):
        size = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(min(size, LARGEST + 1))
        operation, origin = self.path.removeprefix("/api/"), self.headers.get("Origin")
        if not self._here() or not self._known() or self.headers.get("X-Noah") != "1" or (
                origin and urlsplit(origin).netloc != self.headers["Host"]):
            self.close_connection = True
            return self._say(403, {"error": "Only the page that Noah opened can do that."})
        if operation not in WRITES or size > LARGEST:
            self.close_connection = True
            return self._say(404 if operation not in WRITES else 413, {"error": "That cannot be done here."})
        try:
            arguments = json.loads(body)
        except ValueError:
            arguments = None
        if not isinstance(arguments, dict) or set(arguments) != WRITES[operation] or not all(
                isinstance(value, str) and (value.strip() or (operation, name) in MAY_BE_EMPTY)
                for name, value in arguments.items()):
            return self._say(400, {"error": f"{operation} needs {', '.join(sorted(WRITES[operation]))}, each as words."})
        return self._ask(lambda: self.server.providers.ask(operation, arguments))

    def _ask(self, question):
        try:
            return self._say(200, question())
        except Refused as error:
            return self._say(422, {"error": str(error)})
        except Unreachable as error:
            return self._say(502, {"error": str(error)})


class Server(ThreadingHTTPServer):
    """Noah on one port of this machine."""

    daemon_threads = True
    allow_reuse_address = sys.platform != "win32"  # on Windows it would let two programs share one port

    def __init__(self, providers: Providers, port: int = 0):
        super().__init__(("127.0.0.1", port), Handler)
        self.providers, self.key = providers, secrets.token_urlsafe(24)
        self.cookie = f"noah-{self.server_address[1]}"

    @property
    def address(self) -> str:
        return f"http://localhost:{self.server_address[1]}/?key={self.key}"
