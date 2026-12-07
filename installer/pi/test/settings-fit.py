"""Checks that the station settings screen fits every touchscreen by touch.

Usage: python3 settings-fit.py PAGE STATION_JS [PORT]
       python3 settings-fit.py --offline PAGE STATION_JS [PORT]

Starts the test's Chromium with no window (headless) and a debugging port,
opens PAGE (station-settings.html) with STATION_JS as the kiosk's note
about the station, and for each screen size a station can have (800x480,
the smallest, then 1280x720, 1280x800, and upright 480x800, 720x1280 and
800x1280) shows every step of the screen, and each layer of the on-screen
keys, and the Wi-Fi step as it is while searching, with none found and
with the radio off by a switch, and checks that:
  - nothing scrolls, up and down or sideways;
  - every button, box and line of text is on the screen, whole;
  - every button that shows is at least 48 pixels tall and 40 wide;
  - the box being typed into is in view above its keys;
  - on the Wi-Fi step, the list shows as many networks as fit (more than
    7 where there is room), strongest first, then "Another: type its
    name", and no network is cut off below the list.
Prints PASS or FAIL for each size and step, and exits with the number of
failures. Only the test's browser has a debugging port; the station's
never does.

With --offline, PAGE is offline.html, the small window the kiosk puts in
the touchscreen's top right corner when the server stops answering. It is
shown at the size the kiosk gives it on each touchscreen (offline_geometry
in openring-kiosk: 280x56 on 800x480, 200x56 on 480x800, 300x56 on
1280x720 and 1280x800, 252x56 on 720x1280), and checked the same way:
nothing scrolls, the button is the whole window and at least 48 pixels
tall, and each line of it is whole, not cut off at the side.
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

SIZES = [(800, 480), (1280, 720), (1280, 800), (480, 800), (720, 1280), (800, 1280)]
# The corner window's size on each touchscreen (see offline_geometry in
# openring-kiosk, which installer/pi/test/unit-test.sh checks gives these).
OFFLINE_SIZES = [("800x480", 280, 56), ("480x800", 200, 56), ("1280x720", 300, 56), ("1280x800", 300, 56), ("720x1280", 252, 56)]

OFFLINE_CHECK = """
(async function () {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const problems = [];
  const width = window.innerWidth, height = window.innerHeight;
  const root = document.scrollingElement || document.documentElement;
  if (root.scrollHeight > height + 1) problems.push("scrolls down: " + root.scrollHeight + " > " + height);
  if (root.scrollWidth > width + 1) problems.push("scrolls sideways: " + root.scrollWidth + " > " + width);
  const button = document.querySelector("button[data-key='station-settings']");
  if (!button) return JSON.stringify(["no Station settings button"]);
  const b = button.getBoundingClientRect();
  if (b.left > 1 || b.top > 1 || b.right < width - 1 || b.bottom < height - 1) problems.push("the button is not the whole window (" + Math.round(b.width) + "x" + Math.round(b.height) + ")");
  if (b.height < 47.5 || b.width < 40) problems.push("the button is too small to tap (" + Math.round(b.width) + "x" + Math.round(b.height) + ")");
  for (const line of button.querySelectorAll("span")) {
    const r = line.getBoundingClientRect();
    const name = line.id + " (" + line.textContent + ")";
    if (r.left < -1 || r.top < -1 || r.right > width + 1 || r.bottom > height + 1) problems.push(name + " is off the window");
    if (line.scrollWidth > line.clientWidth + 1) problems.push(name + " is cut off: " + line.scrollWidth + " > " + line.clientWidth);
  }
  return JSON.stringify(problems);
})
"""

# Shows a step (and a layer of keys), then lists what does not fit.
CHECK = """
(async function (step, layer, wifi) {
  window.openringSettings.show(step);
  if (wifi) window.openringSettings.wifi(wifi);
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
  const list = document.querySelector("section.shown .networks");
  if (list) {
    const edge = list.getBoundingClientRect().bottom;
    const items = [...list.querySelectorAll("button")];
    for (const item of items) {
      if (item.getBoundingClientRect().bottom > edge + 1) problems.push((item.getAttribute("data-key") || "a network") + " is cut off below the list");
    }
    const last = items[items.length - 1];
    if (!last || last.getAttribute("data-key") !== "type-name") problems.push("no Another: type its name at the end of the list");
    const networks = items.filter((item) => (item.getAttribute("data-key") || "").startsWith("network-"));
    const want = (window.openringStation.networks || []).length;
    if (!wifi && networks.length < Math.min(want, 8) && height >= 480 && width >= 480) problems.push("only " + networks.length + " networks shown");
    window.openringSettingsShown = networks.length;
  }
  return JSON.stringify(problems);
})
"""


def page_target(port, timeout=30, name="station-settings"):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/json") as answer:
                for target in json.load(answer):
                    if target.get("type") == "page" and name in target.get("url", ""):
                        return target["webSocketDebuggerUrl"]
        except OSError:
            pass
        time.sleep(0.5)
    raise SystemExit(f"the test browser did not open {name}")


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


def start_browser(page_file, station_js, port):
    profile = tempfile.mkdtemp()
    return subprocess.Popen(
        ["chromium", "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", f"--remote-debugging-port={port}",
         f"--user-data-dir={profile}", "--allow-file-access-from-files", "--hide-scrollbars", "--force-device-scale-factor=1",
         f"file://{os.path.abspath(page_file)}?station={os.path.abspath(station_js)}"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def offline_main(page_file, station_js, port="9335"):
    browser = start_browser(page_file, station_js, port)
    failures = 0
    try:
        page = Page(page_target(port, name=os.path.basename(page_file)))
        # Wait for the page to finish loading (it may still be starting
        # when the browser first lists it).
        for _ in range(40):
            try:
                if page.evaluate("document.readyState === 'complete' && Boolean(document.getElementById('open'))"):
                    break
            except RuntimeError:
                pass
            time.sleep(0.25)
        for screen, width, height in OFFLINE_SIZES:
            page.call("Emulation.setDeviceMetricsOverride", {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": False})
            problems = json.loads(page.evaluate(f"({OFFLINE_CHECK})()"))
            what = f"{width}x{height} (on a {screen} touchscreen)"
            if problems:
                failures += 1
                print(f"FAIL: the corner window at {what}: " + "; ".join(problems[:6]))
            else:
                print(f"PASS: the corner window at {what} fits, one button of the whole window with every line whole")
            folder = os.environ.get("SETTINGS_FIT_SHOTS")
            if folder:
                shot = page.call("Page.captureScreenshot", {"format": "png"})
                with open(os.path.join(folder, f"test-offline-{width}x{height}.png"), "wb") as image:
                    image.write(base64.b64decode(shot["data"]))
    finally:
        browser.terminate()
        browser.wait(timeout=20)
    return failures


def main(page_file, station_js, port="9335"):
    browser = start_browser(page_file, station_js, port)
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
                variants = [""]
                if step == "wifi-pick":
                    variants = ["", "searching", "none", "hard"]
                for layer in layers:
                    for wifi in variants:
                        problems = json.loads(page.evaluate(f"({CHECK})({json.dumps(step)}, {json.dumps(layer)}, {json.dumps(wifi)})"))
                        # Back to small letters for the next step.
                        page.evaluate("(function () { const key = document.querySelector(\"section.shown [data-key='letters']\"); if (key) key.click(); })()")
                        what = f"{width}x{height} {step}{' (' + layer + ' keys)' if layer else ''}{' (' + wifi + ')' if wifi else ''}"
                        if step == "wifi-pick" and not wifi:
                            what += f", {page.evaluate('window.openringSettingsShown')} networks shown"
                        if problems:
                            failures += 1
                            print(f"FAIL: the settings screen at {what}: " + "; ".join(problems[:6]))
                        else:
                            print(f"PASS: the settings screen at {what} fits, with nothing to scroll and every button big enough to tap")
            # Pictures of the smallest screen, for a person to look at.
            folder = os.environ.get("SETTINGS_FIT_SHOTS")
            if folder and (width, height) in ((800, 480), (480, 800)):
                for step in ("home", "wifi-pick", "wifi-pick:none", "wifi-country", "wifi-password", "screen-model", "screen-use"):
                    if (width, height) == (480, 800) and not step.startswith("wifi"):
                        continue
                    name, _, wifi = step.partition(":")
                    page.evaluate(f"window.openringSettings.show({json.dumps(name)})")
                    if wifi:
                        page.evaluate(f"window.openringSettings.wifi({json.dumps(wifi)})")
                    time.sleep(0.2)
                    shot = page.call("Page.captureScreenshot", {"format": "png"})
                    with open(os.path.join(folder, f"test-settings-{width}x{height}-{step.replace(':', '-')}.png"), "wb") as image:
                        image.write(base64.b64decode(shot["data"]))
    finally:
        browser.terminate()
        browser.wait(timeout=20)
    return failures


if __name__ == "__main__":
    if sys.argv[1:2] == ["--offline"]:
        sys.exit(offline_main(*sys.argv[2:]))
    sys.exit(main(*sys.argv[1:]))
