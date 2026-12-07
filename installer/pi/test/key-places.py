"""Where the on-screen keys are, for the placement test.

Usage: python3 key-places.py PORT TITLE
       python3 key-places.py PORT TITLE --text

Asks the test browser (started with --remote-debugging-port=PORT) for the
page whose title contains TITLE, and prints one line per key on it:
"KEY X Y", the middle of the key in screen pixels. The test then presses
each key with a real click (xdotool), as a finger on the touchscreen would.
With --text it prints the page's visible text instead.
Only the test's browser has a debugging port; the station's never does.
"""
import json
import sys
import urllib.request

import websocket

# The page may start below a bar at the top of the window (in the test, the
# browser's note about --no-sandbox), so the window's own top and left
# edges are added: the outer size less the page's size.
SCRIPT = """
JSON.stringify([...document.querySelectorAll("[data-key]")].map((key) => {
  const r = key.getBoundingClientRect();
  const left = window.screenX + (window.outerWidth - window.innerWidth);
  const top = window.screenY + (window.outerHeight - window.innerHeight);
  return [key.dataset.key, Math.round(left + r.left + r.width / 2), Math.round(top + r.top + r.height / 2), r.width > 0];
}))
"""


def main(port, title, what="keys"):
    with urllib.request.urlopen(f"http://127.0.0.1:{port}/json") as answer:
        targets = json.load(answer)
    pages = [t for t in targets if t.get("type") == "page" and title in t.get("title", "")]
    if not pages:
        print(f"no page titled {title!r}", file=sys.stderr)
        return 1
    socket = websocket.create_connection(pages[0]["webSocketDebuggerUrl"], timeout=10, suppress_origin=True)
    expression = "document.body.innerText" if what == "--text" else SCRIPT
    socket.send(json.dumps({"id": 1, "method": "Runtime.evaluate", "params": {"expression": expression, "returnByValue": True}}))
    while True:
        message = json.loads(socket.recv())
        if message.get("id") == 1:
            break
    socket.close()
    if what == "--text":
        print(message["result"]["result"]["value"])
        return 0
    for key, x, y, shown in json.loads(message["result"]["result"]["value"]):
        if shown:
            print(key, x, y)
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:4]))
