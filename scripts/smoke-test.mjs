// A scripted pass through a running copy of the app, the way browsers would
// use it: first-run setup, a ring device entering the event code, a match
// scored with the same batch sent twice (as after a dropped connection), a
// clock adjustment, the result, and what the scoreboard is told.
//
// Run it only against a freshly started server with an EMPTY data folder:
// it sets the event up and then changes the event code. Never point it at a
// real event.
//
//   npm run smoke                          (expects http://localhost:3400)
//   node scripts/smoke-test.mjs http://some-host:3400
const base = process.argv[2] ?? "http://localhost:3400";
const origin = new URL(base).origin;

function jar() {
  let cookie = "";
  return async (path, body) => {
    const response = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text.slice(0, 80);
    }
    return { status: response.status, json, location: response.headers.get("location") };
  };
}

const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  " + detail : ""}`);
  if (!ok) process.exitCode = 1;
};

const organiser = jar();
const device = jar();
const stranger = jar();

let r = await stranger("/");
check("a fresh server sends you to the setup page", r.status === 307 && (r.location ?? "").endsWith("/setup"), `${r.status} ${r.location}`);

r = await organiser("/api/setup", { eventName: "Scripted Open", organiserName: "organiser", password: "smoke-test-only-password", eventCode: "E2E777", loadDemo: true });
check("setup works once", r.status === 200);
r = await stranger("/api/setup", { eventName: "Again", organiserName: "x", password: "smoke-test-only-password", eventCode: "E2E778" });
check("setup is refused a second time", r.status === 409, r.json.error);

r = await organiser("/api/desk", { action: "loadDemo" });
const matchesAfterSecondLoad = r.json.data.rings[0].matches.length;
check("loading the made-up tournament twice adds nothing", matchesAfterSecondLoad === 4, `${matchesAfterSecondLoad} matches`);

r = await stranger("/api/desk");
check("the desk needs the organiser sign-in", r.status === 401);
r = await stranger("/api/rings/1/exchanges", { sentAt: Date.now(), entries: [] });
check("scoring needs a device that entered the code", r.status === 401, r.json.error);
r = await stranger("/api/device/register", { code: "WRONG1" });
check("a wrong event code is refused", r.status === 401, r.json.error);

r = await device("/api/device/register", { code: "e2e777" });
check("the right event code admits the device", r.status === 200 && r.json.admitted === true, r.json.device?.label);
r = await device("/api/rings/1/score");
check("an admitted device still cannot score a ring it has not claimed", r.status === 403, r.json.error);
r = await device("/api/device/claim", { role: "ring", ringNumber: 1 });
check("the device claims ring 1", r.status === 200 && r.json.ringNumber === 1);

r = await stranger("/api/rings/1/board");
check("the scoreboard is open to anyone, and shows the ring number just after the claim", r.status === 200 && r.json.splashUntil > r.json.serverNow);
check("before the match it shows who is up", r.json.current.started === false && r.json.current.red.name === "Aldous Venn");

let n = 0;
const id = () => `e2e-entry-${String(++n).padStart(4, "0")}`;
const now = Date.now();
const e = (kind, extra = {}) => ({ id: id(), matchId: "demo-match-1", kind, clockMs: 0, createdAt: now, ...extra });
const firstBatch = [
  e("clock_start"),
  e("hit", { side: "red", categoryId: "high", clockMs: 8000 }),
  e("hit", { side: "blue", points: 1, clockMs: 15000 }),
  e("hit", { side: "blue", targetId: "head", clockMs: 21000 }),
];
r = await device("/api/rings/1/exchanges", { sentAt: now, entries: firstBatch });
check("a batch of entries is stored", r.status === 200 && r.json.results.every((v) => v.status === "accepted"));

// The connection "drops": the device sends the same batch again plus more.
const secondBatch = [
  ...firstBatch,
  e("hit", { side: "red", categoryId: "high", clockMs: 30000, afterblow: { categoryId: "low" } }),
  e("penalty", { side: "blue", typeId: "penalty", clockMs: 33000 }),
  e("hit", { side: "red", categoryId: "low", clockMs: 40000 }),
];
const mistake = secondBatch[secondBatch.length - 1];
r = await device("/api/rings/1/exchanges", { sentAt: now, entries: secondBatch });
check(
  "a resend stores nothing twice",
  r.json.results.slice(0, 4).every((v) => v.status === "duplicate") && r.json.results.slice(4).every((v) => v.status === "accepted"),
  r.json.results.map((v) => v.status).join(","),
);

r = await stranger("/api/rings/1/board");
check("the scoreboard follows: Red 5, Blue 4", r.json.current.score.red === 5 && r.json.current.score.blue === 4, JSON.stringify(r.json.current.score));
check("the last exchange is in plain words", r.json.current.lastExchange === "Red: low priority, 1 point", r.json.current.lastExchange);
check("penalties are counted", r.json.current.penalties.blue.calls === 1 && r.json.current.penalties.blue.lastLabel === "Warning");

r = await device("/api/rings/1/exchanges", { sentAt: now, entries: [e("undo", { undoesId: mistake.id, clockMs: 41000 })] });
r = await stranger("/api/rings/1/board");
check("undo takes the last exchange back", r.json.current.score.red === 4 && r.json.current.lastExchange === "Penalty against Blue: warning", r.json.current.lastExchange);

r = await device("/api/rings/1/exchanges", {
  sentAt: now,
  entries: [e("clock_stop", { clockMs: 120000 }), e("clock_set", { fromMs: 120000, clockMs: 110000, reason: "scripted" })],
});
r = await stranger("/api/rings/1/board");
check("the clock can be put back after time ran out", r.json.current.finishText === null && r.json.current.clockNotice?.text === "Clock set to 0:10", r.json.current.clockNotice?.text);

r = await device("/api/rings/1/exchanges", {
  sentAt: now,
  entries: [e("hit", { side: "red", categoryId: "high", clockMs: 115000 }), e("clock_stop", { clockMs: 120000 }), e("result", { clockMs: 120000 })],
});
check("the result is confirmed and the next match loads", r.json.snapshot.matches[0].id === "demo-match-2");
r = await stranger("/api/rings/1/board");
check(
  "the scoreboard has the winner to show",
  r.json.lastResult.winner === "red" && r.json.lastResult.score.red === 7 && r.json.lastResult.reason === "time",
  r.json.lastResult.text,
);

r = await device("/api/rings/1/exchanges", { sentAt: now, entries: [{ ...e("hit", { side: "blue", categoryId: "high" }) }] });
check("nothing more is accepted for a confirmed match", r.json.results[0].status === "rejected", r.json.results[0].reason);

r = await organiser("/api/desk");
const finished = r.json.rings[0].matches[0];
check("the desk shows how it ended", finished.status === "finished" && finished.ending.includes("Time is up"), finished.ending);
check("the desk lists the device as connected on ring 1", r.json.devices.length === 1 && r.json.devices[0].connected && r.json.devices[0].ringNumber === 1);

r = await organiser("/api/desk", { action: "updateSettings", eventCode: "NEWCODE9" });
r = await device("/api/rings/1/score");
check("changing the event code signs every device out", r.status === 401, r.json.error);

r = await organiser("/api/desk", { action: "clearDemo" });
check("the made-up tournament clears completely", r.json.data.fighters.length === 0 && r.json.data.rings[0].matches.length === 0 && r.json.data.demoLoaded === false);
console.log(process.exitCode ? "\nSome checks failed." : "\nAll checks passed.");
