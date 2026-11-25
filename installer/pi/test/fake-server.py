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
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self):
        self.send_response(200)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *args):
        if len(sys.argv) > 2:
            with open(sys.argv[2], "a") as log:
                log.write(self.path.split("?")[0] + "\n")


server = http.server.ThreadingHTTPServer(("0.0.0.0", int(sys.argv[1])), Handler)
if os.environ.get("FAKE_TLS_CERT"):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(os.environ["FAKE_TLS_CERT"], os.environ["FAKE_TLS_KEY"])
    server.socket = context.wrap_socket(server.socket, server_side=True)
server.serve_forever()
