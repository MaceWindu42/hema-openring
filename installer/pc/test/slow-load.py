"""A day at a small event, squeezed into a few minutes, for the slow stick test.

Usage: python3 slow-load.py BASE_URL MINUTES [--follow-hints] [--label NAME]

Sets the event up with the made-up tournament (or signs in when it already
is), then runs, all at once, what a hall with three ring stations does:

  - 3 scorekeepers, each asking for its ring every 2 seconds and sending a
    score entry every 6 seconds or so (clock start and stop, which the server
    stores like any other entry);
  - 3 scoreboards (the ring stations' TVs), each asking every second, and
    each station's TV window asking who it is every 1.5 seconds;
  - 1 overview screen asking for the public picture every second;
  - the organiser desk asking every 3 seconds.

With --follow-hints each screen waits as long as the server's X-Poll-Ms
answer header suggests, within the same bounds the real pages use. Score
entries are always sent at once.

Every request's time is recorded. At the end it prints a table per address
and one line starting with RESULT, as JSON, for vm-test.sh to read.
"""
import http.cookiejar
import json
import random
import sys
import threading
import time
import urllib.error
import urllib.request

base = sys.argv[1].rstrip("/")
minutes = float(sys.argv[2])
follow = "--follow-hints" in sys.argv
label = sys.argv[sys.argv.index("--label") + 1] if "--label" in sys.argv else "load"

# The bounds the real pages keep to (see src/lib/poll-hint.ts).
BOUNDS = {
    "score": (2000, 3000),
    "board": (1000, 3000),
    "me": (1500, 3000),
    "live": (1000, 3000),
    "desk": (3000, 12000),
}
TIMEOUT = 30

lock = threading.Lock()
times = {}
errors = {}
# Requests that took more than 2 seconds: (seconds into the run, address, seconds taken).
slow_ones = []
started_at = time.monotonic()
hints = []
stop_at = 0.0


class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def call(self, path, body=None, headers=None, timeout=TIMEOUT):
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(base + path, data=data, method="GET" if body is None else "POST")
        request.add_header("Origin", base)
        if body is not None:
            request.add_header("Content-Type", "application/json")
        for key, value in (headers or {}).items():
            request.add_header(key, value)
        try:
            with self.opener.open(request, timeout=timeout) as response:
                return response.status, response.read(), dict(response.headers)
        except urllib.error.HTTPError as problem:
            return problem.code, problem.read(), dict(problem.headers)


def record(kind, seconds, ok):
    with lock:
        times.setdefault(kind, []).append(seconds)
        if seconds > 2:
            slow_ones.append((time.monotonic() - started_at - seconds, kind, seconds))
        if not ok:
            errors[kind] = errors.get(kind, 0) + 1


def timed(client, kind, path, body=None, headers=None):
    started = time.monotonic()
    try:
        status, raw, answer_headers = client.call(path, body, headers)
        ok = status < 500
    except Exception:  # noqa: BLE001 - a timeout or a dropped connection
        status, raw, answer_headers, ok = 0, b"", {}, False
    record(kind, time.monotonic() - started, ok)
    return status, raw, answer_headers


def wait_after(kind, answer_headers, plain_ms):
    """Sleeps until the next poll: the plain interval, or the server's hint."""
    ms = plain_ms
    if follow:
        hint = answer_headers.get("X-Poll-Ms") or answer_headers.get("x-poll-ms")
        if hint and hint.isdigit():
            low, high = BOUNDS[kind]
            ms = min(high, max(low, int(hint)))
            with lock:
                hints.append(int(hint))
    time.sleep(ms / 1000)


def setup():
    organiser = Client()
    body = {"eventName": "Slow Stick Open", "organiserName": "organiser", "password": "vm-test-only-password",
            "eventCode": "SLOW77", "loadDemo": True}
    status, raw, _ = organiser.call("/api/setup", body, timeout=600)
    if status == 409:
        status, raw, _ = organiser.call("/api/auth/sign-in", {"name": "organiser", "password": "vm-test-only-password"}, timeout=120)
    if status != 200:
        sys.exit(f"setup or sign-in answered {status}: {raw[:200]!r}")
    # Rings take their matches strictly in order, as in the smoke test.
    organiser.call("/api/desk", {"action": "updateSettings", "restSeconds": 0}, timeout=120)
    return organiser


def station(ring):
    """A ring station's browser: one sign-in shared by its two windows."""
    client = Client()
    status, raw, _ = client.call("/api/device/register", {"code": "SLOW77"}, timeout=120)
    if status != 200:
        sys.exit(f"ring {ring}: register answered {status}")
    client.call("/api/device/claim", {"role": "ring", "ringNumber": ring}, timeout=120)
    return client


def scorekeeper(ring, client):
    turn = 0
    running = False
    serial = 0
    match_index = 0
    while time.time() < stop_at:
        status, raw, answer_headers = timed(client, "score", f"/api/rings/{ring}/score")
        turn += 1
        if status == 200 and turn % 3 == 0:
            try:
                matches = json.loads(raw)["matches"]
            except Exception:  # noqa: BLE001
                matches = []
            if matches:
                match = matches[min(match_index, len(matches) - 1)]
                serial += 1
                entry = {"id": f"slow-{ring}-{serial}-{random.randrange(10**9)}", "matchId": match["id"],
                         "kind": "clock_stop" if running else "clock_start", "clockMs": 1000 * serial,
                         "createdAt": int(time.time() * 1000)}
                status, raw, _ = timed(client, "send", f"/api/rings/{ring}/exchanges",
                                       {"sentAt": int(time.time() * 1000), "entries": [entry]})
                try:
                    verdict = json.loads(raw)["results"][0]["status"]
                except Exception:  # noqa: BLE001
                    verdict = "none"
                if verdict == "accepted":
                    running = not running
                    record("accepted", 0, True)
                elif verdict == "rejected":
                    # A fighter busy on another ring: try the next match.
                    match_index += 1
                    running = False
        wait_after("score", answer_headers, 2000)


def poller(kind, path, plain_ms, client=None, etag=False):
    client = client or Client()
    tag = None
    time.sleep(random.random())
    while time.time() < stop_at:
        headers = {"If-None-Match": tag} if etag and tag else None
        status, _, answer_headers = timed(client, kind, path, headers=headers)
        if etag and status == 200:
            tag = answer_headers.get("ETag") or answer_headers.get("etag")
        wait_after(kind, answer_headers, plain_ms)


def percentile(values, share):
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(share * len(ordered)))] if ordered else 0.0


def main():
    global stop_at
    organiser = setup()
    stations = {ring: station(ring) for ring in (1, 2, 3)}
    stop_at = time.time() + minutes * 60
    threads = [threading.Thread(target=scorekeeper, args=(ring, stations[ring])) for ring in (1, 2, 3)]
    threads += [threading.Thread(target=poller, args=("board", f"/api/rings/{ring}/board", 1000)) for ring in (1, 2, 3)]
    threads += [threading.Thread(target=poller, args=("me", "/api/device/me", 1500, stations[ring])) for ring in (1, 2, 3)]
    threads.append(threading.Thread(target=poller, args=("live", "/api/live?for=overview", 1000), kwargs={"etag": True}))
    threads.append(threading.Thread(target=poller, args=("desk", "/api/desk", 3000, organiser)))
    for thread in threads:
        thread.daemon = True
        thread.start()
    for thread in threads:
        thread.join(timeout=minutes * 60 + 120)

    every = [value for kind, values in times.items() if kind != "accepted" for value in values]
    print(f"{label}: {'following' if follow else 'ignoring'} the server's poll hints")
    print(f"{'address':8} {'count':>6} {'p50 ms':>8} {'p99 ms':>8} {'max ms':>8} {'over 1 s':>9} {'over 3 s':>9} {'errors':>7}")
    for kind in sorted(k for k in times if k != "accepted"):
        values = times[kind]
        print(f"{kind:8} {len(values):6d} {percentile(values, 0.5) * 1000:8.0f} {percentile(values, 0.99) * 1000:8.0f} "
              f"{max(values) * 1000:8.0f} {sum(v > 1 for v in values):9d} {sum(v > 3 for v in values):9d} {errors.get(kind, 0):7d}")
    if slow_ones:
        # When the slow requests were sent: several at once means the whole
        # server was held up, not one address.
        print("requests over 2 s, by when they were sent (seconds into the run):")
        for at, kind, took in sorted(slow_ones):
            print(f"  {at:7.1f}  {kind:6} {took * 1000:6.0f} ms")
    result = {
        "label": label,
        "follow": follow,
        "requests": len(every),
        "accepted_entries": len(times.get("accepted", [])),
        "p50_ms": round(percentile(every, 0.5) * 1000),
        "p99_ms": round(percentile(every, 0.99) * 1000),
        "max_ms": round(max(every) * 1000) if every else 0,
        "over_1s": sum(v > 1 for v in every),
        "over_3s": sum(v > 3 for v in every),
        "errors": sum(errors.values()),
        "hints_ms": sorted(set(hints)),
    }
    print("RESULT " + json.dumps(result))


main()
