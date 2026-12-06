"""A stand-in for the OpenRing server, for the kiosk tests.

Serves /start, /board and /favicon.ico, each page with a title that names
it, so the test can see which page each window ended up on.
Usage: python3 fake-server.py PORT [LOG]

With a second argument, every page asked for is noted in that file.
Environment, for the secure address tests:
  FAKE_CA_PEM        a file served as /certificate/openring-ca.pem
  FAKE_TLS_CERT and FAKE_TLS_KEY
                     answer over https with this certificate and key
  FAKE_DATE_OFFSET   seconds added to the time in each answer's Date line
And for the ring station update tests:
  FAKE_STATION_DIR   a folder whose manifest, manifest.sig and kiosk.tar.gz
                     are served at /station-update/...
  FAKE_BUSY          "yes" to say a match is running on the station
And for the station's settings (POST /api/station/poll):
  FAKE_POLL_LOG      a file where each ask's body is noted
  FAKE_POLL_ANSWER   a file of JSON given as the answer once
  FAKE_UPDATE_VERSION  the ring station update version named in the usual
                     answer (updateVersion), when there is no FAKE_POLL_ANSWER
  FAKE_BUSY_FILE     a file: while it holds "yes", a match is running on
                     the station (for tests that end the match part way)
  FAKE_POLL_STATUS   answer each ask with this status (404, or 503 as a
                     proxy does when the server behind it is down) instead
And for diagnostics (POST /api/station/diagnostics):
  FAKE_DIAGNOSTICS_LOG  a file where the report sent is kept
"""
import base64
import email.utils
import http.server
import os
import ssl
import sys
import time

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


class Handler(http.server.BaseHTTPRequestHandler):
    def date_time_string(self, timestamp=None):
        offset = int(os.environ.get("FAKE_DATE_OFFSET", "0"))
        return email.utils.formatdate((timestamp or time.time()) + offset, usegmt=True)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/favicon.ico":
            body, kind = PNG, "image/png"
        elif path in ("/start", "/board"):
            name = path.strip("/")
            body = f"<!doctype html><title>fake {name} page</title><h1>{name}</h1>".encode()
            kind = "text/html"
        elif path.startswith("/station-update/") and os.environ.get("FAKE_STATION_DIR"):
            name = path[len("/station-update/"):]
            file = os.path.join(os.environ["FAKE_STATION_DIR"], name)
            if name not in ("manifest", "manifest.sig", "kiosk.tar.gz") or not os.path.isfile(file):
                self.send_error(404)
                return
            with open(file, "rb") as source:
                body = source.read()
            kind = "application/octet-stream"
        elif path == "/certificate/openring-ca.pem" and os.environ.get("FAKE_CA_PEM"):
            with open(os.environ["FAKE_CA_PEM"], "rb") as source:
                body = source.read()
            kind = "application/x-pem-file"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        if path == "/station-update/manifest":
            busy = os.environ.get("FAKE_BUSY") == "yes"
            busy_file = os.environ.get("FAKE_BUSY_FILE")
            if busy_file and os.path.isfile(busy_file):
                with open(busy_file) as source:
                    busy = source.read().strip() == "yes"
            self.send_header("X-OpenRing-Busy", "yes" if busy else "no")
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self):
        self.send_response(200)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        # A station's helper asking for its settings: each body is noted, one
        # JSON line each, in FAKE_POLL_LOG, and answered with FAKE_POLL_ANSWER
        # once (the file is then renamed .sent), else with nothing to do.
        path = self.path.split("?")[0]
        if path not in ("/api/station/poll", "/api/station/diagnostics"):
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length") or "0")
        asked = self.rfile.read(length).decode("utf-8", "replace")
        if path == "/api/station/diagnostics":
            if os.environ.get("FAKE_DIAGNOSTICS_LOG"):
                with open(os.environ["FAKE_DIAGNOSTICS_LOG"], "w") as log:
                    log.write(asked)
            body = b'{"saved": true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if os.environ.get("FAKE_POLL_STATUS"):
            self.send_error(int(os.environ["FAKE_POLL_STATUS"]))
            return
        if os.environ.get("FAKE_POLL_LOG"):
            with open(os.environ["FAKE_POLL_LOG"], "a") as log:
                log.write(asked.replace("\n", " ") + "\n")
        answer = os.environ.get("FAKE_POLL_ANSWER", "")
        if answer and os.path.isfile(answer):
            with open(answer, "rb") as source:
                body = source.read()
            os.replace(answer, answer + ".sent")
        else:
            offered = os.environ.get("FAKE_UPDATE_VERSION")
            body = ('{"pollSeconds": 2, "settings": null, "eventCode": null, "openSettings": false, "updateVersion": %s}' % (f'"{offered}"' if offered else "null")).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        if len(sys.argv) > 2:
            with open(sys.argv[2], "a") as log:
                # The station's own report (?station=...&version=...) is kept.
                full = self.path.startswith("/station-update/manifest?")
                log.write((self.path if full else self.path.split("?")[0]) + "\n")


server = http.server.ThreadingHTTPServer(("0.0.0.0", int(sys.argv[1])), Handler)
if os.environ.get("FAKE_TLS_CERT"):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(os.environ["FAKE_TLS_CERT"], os.environ["FAKE_TLS_KEY"])
    server.socket = context.wrap_socket(server.socket, server_side=True)
server.serve_forever()
