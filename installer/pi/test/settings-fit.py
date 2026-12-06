"""Checks that the station settings screen fits every touchscreen by touch.

Usage: python3 settings-fit.py PAGE STATION_JS [PORT]

Starts the test's Chromium with no window (headless) and a debugging port,
opens PAGE (station-settings.html) with STATION_JS as the kiosk's note
about the station, and for each screen size a station can have (800x480,
the smallest, then 1280x720, 1280x800, and upright 720x1280 and 800x1280)
shows every step of the screen, and each layer of the on-screen keys, and
checks that:
  - nothing scrolls, up and down or sideways;
  - every button, box and line of text is on the screen, whole;
  - every button that shows is at least 48 pixels tall and 40 wide;
  - the box being typed into is in view above its keys.
Prints PASS or FAIL for each size and step, and exits with the number of
failures. Only the test's browser has a debugging port; the station's
never does.
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket

SIZES = [(800, 480), (1280, 720), (1280, 800), (720, 1280), (800, 1280)]

# Shows a step (and a layer of keys), then lists what does not fit.
CHECK = """
(async function (step, layer) {
  window.openringSettings.show(step);
  if (layer) {
    const key = document.querySelector("section.shown [data-key='" + layer + "']");
    if (key) key.click();
  }
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const problems = [];
  const width = window.innerWidth, height = window.innerHeight;
  const root = document.scrollingElement || document.documentElement;
  if (root.scrollHeight > height + 1) problems.push("scrolls down: " + root.scrollHeight + " > " + height);
  if (root.scrollWidth > width + 1) problems.push("scrolls sideways: " + root.scrollWidth + " > " + width);
  const shown = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0; };
  const things = document.querySelectorAll("header button, header h1, section.shown button, section.shown input, section.shown p, section.shown dt, section.shown dd, section.shown li, section.shown .label");
  for (const el of things) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    const name = (el.getAttribute("data-key") || el.id || el.tagName.toLowerCase() + ":" + (el.textContent || "").trim().slice(0, 20));
    if (r.left < -1 || r.top < -1 || r.right > width + 1 || r.bottom > height + 1) problems.push(name + " is off the screen (" + Math.round(r.left) + "," + Math.round(r.top) + " to " + Math.round(r.right) + "," + Math.round(r.bottom) + ")");
    if (el.tagName === "BUTTON" && (r.height < 47.5 || r.width < 40)) problems.push(name + " is too small to tap (" + Math.round(r.width) + "x" + Math.round(r.height) + ")");
    if ((el.tagName === "P" || el.tagName === "DD" || el.tagName === "LI") && el.scrollHeight > el.clientHeight + 2) problems.push(name + " is cut off");
  }
  const box = document.querySelector("section.shown input");
  const keys = document.querySelector("section.shown .keys");
  if (box && keys && box.getBoundingClientRect().bottom > keys.getBoundingClientRect().top + 1) problems.push("the box is under its keys");
  return JSON.stringify(problems);
})
"""


def page_target(port, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/json") as answer:
                for target in json.load(answer):
                    if target.get("type") == "page" and "station-settings" in target.get("url", ""):
                        return target["webSocketDebuggerUrl"]
        except OSError:
            pass
        time.sleep(0.5)
    raise SystemExit("the test browser did not open the settings screen")


class Page:
    def __init__(self, url):
        self.socket = websocket.create_connection(url, timeout=20, suppress_origin=True)
        self.number = 0

    def call(self, method, params=None):
        self.number += 1
        self.socket.send(json.dumps({"id": self.number, "method": method, "params": params or {}}))
        while True:
            message = json.loads(self.socket.recv())
            if message.get("id") == self.number:
                if "error" in message:
                    raise RuntimeError(message["error"])
                return message.get("result", {})

    def evaluate(self, expression):
        result = self.call("Runtime.evaluate", {"expression": expression, "awaitPromise": True, "returnByValue": True})
        return result.get("result", {}).get("value")


def main(page_file, station_js, port="9335"):
    profile = tempfile.mkdtemp()
    browser = subprocess.Popen(
        ["chromium", "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", f"--remote-debugging-port={port}",
         f"--user-data-dir={profile}", "--allow-file-access-from-files", "--hide-scrollbars", "--force-device-scale-factor=1",
         f"file://{os.path.abspath(page_file)}?station={os.path.abspath(station_js)}"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    failures = 0
    try:
        page = Page(page_target(port))
        # Wait for the page to read the note about the station.
        for _ in range(40):
            if page.evaluate("Boolean(window.openringSettings && window.openringStation)"):
                break
            time.sleep(0.25)
        steps = page.evaluate("JSON.stringify(window.openringSettings.steps)")
        steps = json.loads(steps)
        for width, height in SIZES:
            page.call("Emulation.setDeviceMetricsOverride", {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": False})
            for step in steps:
                layers = [""]
                if step in ("wifi-name", "wifi-password", "server"):
                    layers = ["", "shift", "symbols"]
                for layer in layers:
                    problems = json.loads(page.evaluate(f"({CHECK})({json.dumps(step)}, {json.dumps(layer)})"))
                    # Back to small letters for the next step.
                    page.evaluate("(function () { const key = document.querySelector(\"section.shown [data-key='letters']\"); if (key) key.click(); })()")
                    what = f"{width}x{height} {step}{' (' + layer + ' keys)' if layer else ''}"
                    if problems:
                        failures += 1
                        print(f"FAIL: the settings screen at {what}: " + "; ".join(problems[:6]))
                    else:
                        print(f"PASS: the settings screen at {what} fits, with nothing to scroll and every button big enough to tap")
            # Pictures of the smallest screen, for a person to look at.
            folder = os.environ.get("SETTINGS_FIT_SHOTS")
            if folder and (width, height) == (800, 480):
                for step in ("home", "wifi-pick", "wifi-password", "screen-model", "screen-use", "code"):
                    page.evaluate(f"window.openringSettings.show({json.dumps(step)})")
                    time.sleep(0.2)
                    shot = page.call("Page.captureScreenshot", {"format": "png"})
                    with open(os.path.join(folder, f"test-settings-800x480-{step}.png"), "wb") as image:
                        image.write(base64.b64decode(shot["data"]))
    finally:
        browser.terminate()
        browser.wait(timeout=20)
    return failures


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
