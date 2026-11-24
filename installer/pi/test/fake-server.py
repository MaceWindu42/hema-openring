"""A stand-in for the OpenRing server, for the kiosk placement test.

Serves /start, /board and /favicon.ico, each page with a title that names
it, so the test can see which page each window ended up on.
Usage: python3 fake-server.py PORT
"""
import base64
import http.server
import sys

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/favicon.ico":
            body, kind = PNG, "image/png"
        elif path in ("/start", "/board"):
            name = path.strip("/")
            body = f"<!doctype html><title>fake {name} page</title><h1>{name}</h1>".encode()
            kind = "text/html"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        # With a second argument, note every page asked for in that file.
        if len(sys.argv) > 2:
            with open(sys.argv[2], "a") as log:
                log.write(self.path.split("?")[0] + "\n")


http.server.ThreadingHTTPServer(("0.0.0.0", int(sys.argv[1])), Handler).serve_forever()
