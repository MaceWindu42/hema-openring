// A scripted pass through a running copy of the app, the way browsers would
// use it: first-run setup, ring devices entering the event code, a match
// scored with the same batch sent twice (as after a dropped connection), a
// clock adjustment, the result, and what the scoreboard is told. Then several
// rings at once: a second ring scoring at the same time, a match passed over
// because its fighter is busy, the overview and live page data, a final call
// for a missing fighter, and moving matches from the desk. Then a whole
// division: pools drawn, scored, who advances confirmed, and a bracket played
// to the final and the placings, with the bracket shared by rings 2 and 3
// and a semi-final level at time that goes to sudden death. Then an
// overview screen told from the desk what to show, and a scorecard in the
// public data. Then a double elimination division from the first round to
// the placings, with the grand final won by the losers bracket champion so
// that a second grand final is played. Then the look: corner names and
// colours, a logo, and a saved look put on a division.
//
// Along the way: check-in at the door with a gear check that fails and then
// passes, gear stickers checked at a ring (one missing, the fighter sent to
// the gear table and the desk told, then passed again), the draw leaving out people who are not ready, a withdrawal in the
// middle of the pools (forfeits, and the reason kept private), rest time
// holding a match back until the organiser puts it on now, and the day
// planner's data with its clash table and predicted bracket matches.
// Then a rule set's plain words page and two compared, 64 made-up
// fighters drawn into eight pools, a division renamed, and the Next step
// guide's ticks and skips.
// Then two days: a division on each, the second day's match not offered on
// the first day, check-in and the planner by day, and the second day made
// the running day (at the very end).
// Then the website link: set up, tested, entrants fetched and saved, a
// match played and sent. That part needs the made-up website running
// (node scripts/fake-website.mjs, on port 3401); without it, it is skipped
// with a note, after checking that the desk carries on when the website
// cannot be reached.
// Last, the event report for the developers: organiser only, and with no
// name, code, address or date in it.
//
// Run it only against a freshly started server with an EMPTY data folder:
// it sets the event up and then changes the event code. Never point it at a
// real event.
//
//   npm run smoke                          (expects http://localhost:3400)
//   node scripts/smoke-test.mjs http://some-host:3400
import { FAKE_CODE } from "./fake-website.mjs";

const base = process.argv[2] ?? "http://localhost:3400";
const origin = new URL(base).origin;

function jar() {
  let cookie = "";
  return async (path, body, extraHeaders = {}) => {
    const response = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        Origin: origin,
        ...(cookie ? { Cookie: cookie } : {}),
        ...extraHeaders,
      },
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
    return { status: response.status, json, text, location: response.headers.get("location"), headers: response.headers };
  };
}

const check = (label, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  " + detail : ""}`);
  if (!ok) process.exitCode = 1;
};

const organiser = jar();
const device = jar();
const deviceTwo = jar();
const stranger = jar();

// ---------------------------------------------------------------------------
// Setup and who may do what
// ---------------------------------------------------------------------------

let r = await stranger("/");
check("a fresh server sends you to the setup page", r.status === 307 && (r.location ?? "").endsWith("/setup"), `${r.status} ${r.location}`);

r = await stranger("/api/live");
check("the public address says so before the event is set up", r.status === 200 && r.json?.notSetUp === true, JSON.stringify(r.json));

r = await organiser("/api/setup", { eventName: "Scripted Open", organiserName: "organiser", password: "smoke-test-only-password", eventCode: "E2E777", loadDemo: true });
check("setup works once", r.status === 200);
r = await stranger("/api/setup", { eventName: "Again", organiserName: "x", password: "smoke-test-only-password", eventCode: "E2E778" });
check("setup is refused a second time", r.status === 409, r.json.error);

r = await organiser("/api/desk", { action: "loadDemo" });
const perRing = r.json.data.rings.map((ring) => ring.matches.length);
check("the made-up tournament is spread over three rings", r.json.data.tournament.ringCount === 3 && perRing.join(",") === "4,4,3", perRing.join(","));
check("loading the made-up tournament twice adds nothing", r.json.data.fighters.length === 12 && perRing.reduce((a, b) => a + b, 0) === 11, `${r.json.data.fighters.length} fighters`);
const inTwo = r.json.data.fighters.filter((fighter) => fighter.divisions.length === 2).map((fighter) => fighter.name);
check("at least one invented fighter is entered in two divisions", inTwo.length >= 1, inTwo.join(", "));
check("a new event rests people 5 minutes between fights", r.json.data.tournament.restSeconds === 300, `${r.json.data.tournament.restSeconds}`);
// Rest is tried on its own further down. Until then it is off, so the
// rings take their matches strictly in order.
r = await organiser("/api/desk", { action: "updateSettings", restSeconds: 0 });
check("rest can be switched off on the desk", r.status === 200 && r.json.data.tournament.restSeconds === 0);

// ---------------------------------------------------------------------------
// Check-in at the door, and the day planner
// ---------------------------------------------------------------------------

r = await organiser("/api/desk/check-in");
const atTheDoor = r.json;
const countsOf = (data, name) => data.divisions.find((division) => division.name === name);
check(
  "the check-in page counts entered, checked in and gear passed per division",
  r.status === 200 && JSON.stringify(countsOf(atTheDoor, "Try-it longsword")) .includes('"entered":8,"checkedIn":7,"gearPassed":6'),
  JSON.stringify(countsOf(atTheDoor, "Try-it longsword")),
);
check("some made-up people have not arrived yet", atTheDoor.people.filter((person) => !person.checkedIn).map((person) => person.name).sort().join(", ") === "Oscar Whitlow, Yuki Tanabe");
r = await stranger("/api/desk/check-in");
check("the check-in page needs the organiser sign-in", r.status === 401);
r = await organiser("/api/desk/divisions/demo-division");
check("the draw leaves out people who are not ready, and says why", r.json.checkIn.leftOut.map((item) => `${item.name}: ${item.reason}`).join("; ") === "Oscar Whitlow: Not checked in; Rowan Pike: Gear needs fixing: Mask back strap worn through", JSON.stringify(r.json.checkIn.leftOut));
r = await organiser("/api/desk/check-in", { action: "checkIn", personId: "demo-fighter-8", checkedIn: true });
check("one tap checks a person in", r.status === 200 && r.json.message === "Oscar Whitlow is checked in." && r.json.data.people.find((person) => person.id === "demo-fighter-8").checkedIn === true, r.json.message);
r = await organiser("/api/desk/check-in", { action: "gear", personId: "demo-fighter-8", divisionId: "demo-division", status: "needsFixing", note: "Gorget missing" });
check("a gear check can fail, with a short note", r.status === 200 && r.json.data.people.find((person) => person.id === "demo-fighter-8").entries[0].gear === "needsFixing", r.json.message);
r = await organiser("/api/desk/divisions/demo-division");
check("and the draw says so", r.json.checkIn.leftOut.some((item) => item.name === "Oscar Whitlow" && item.reason === "Gear needs fixing: Gorget missing"));
for (const [personId, divisionId] of [["demo-fighter-8", "demo-division"], ["demo-fighter-5", "demo-division"]]) {
  r = await organiser("/api/desk/check-in", { action: "gear", personId, divisionId, status: "passed" });
}
r = await organiser("/api/desk/check-in", { action: "checkIn", personId: "demo-fighter-12", checkedIn: true });
r = await organiser("/api/desk/check-in", { action: "gear", personId: "demo-fighter-12", divisionId: "demo-division-2", status: "passed" });
check("then passes once it is fixed", r.status === 200 && countsOf(r.json.data, "Try-it longsword").gearPassed === 8 && countsOf(r.json.data, "Try-it women's longsword").gearPassed === 7, JSON.stringify(countsOf(r.json.data, "Try-it longsword")));
r = await organiser("/api/desk/divisions/demo-division");
check("so nobody is left out of the longsword draw now", r.json.checkIn.leftOut.length === 0);
r = await organiser("/api/desk");
check("the desk shows the same counts", r.json.divisions.find((division) => division.name === "Try-it longsword").checkIn.checkedIn === 8);
r = await organiser("/api/desk/check-in", { action: "checkIn", personId: "demo-fighter-1", checkedIn: false });
r = await organiser("/api/desk/check-in", { action: "checkIn", personId: "demo-fighter-1", checkedIn: true });
check("a check-in can be undone before the person's first match", r.status === 200 && r.json.message === "Aldous Venn is checked in.");

r = await organiser("/api/desk/planner");
const planner = r.json;
check(
  "the day planner lists every ring's matches with expected start times",
  r.status === 200 && planner.rings.map((ring) => ring.matches.length).join(",") === "4,4,3" && planner.rings.every((ring) => ring.matches.every((match) => typeof match.start === "number")),
  planner.rings?.map((ring) => ring.matches.length).join(","),
);
check(
  "and the people entered in both divisions, with where and when each is due",
  planner.clashes.map((person) => person.name).sort().join(", ") === "Ines Carvalho, Linnea Storm, Marit Solberg" && planner.clashes.every((person) => person.due.length >= 2),
  planner.clashes?.map((person) => person.name).join(", "),
);
check("with a warning when one is due on two rings close together", planner.clashes.find((person) => person.name === "Marit Solberg").warnings.length > 0, JSON.stringify(planner.clashes.find((person) => person.name === "Marit Solberg")?.warnings));
r = await stranger("/api/desk/planner");
check("the planner needs the organiser sign-in", r.status === 401);
for (const page of ["/desk", "/desk/rings", "/desk/matches", "/desk/matches?ring=2", "/desk/fighters", "/desk/divisions", "/desk/settings", "/desk/check-in", "/desk/check-in?division=demo-division-2&show=gearToCheck", "/desk/planner", "/desk/brackets", "/desk/brackets?division=demo-division"]) {
  r = await organiser(page);
  check(`${page} opens for the organiser`, r.status === 200 && r.text.includes("<html"), `${r.status}`);
}

r = await stranger("/api/desk");
check("the desk needs the organiser sign-in", r.status === 401);
r = await stranger("/api/desk", { action: "moveMatch", matchId: "demo-match-2", ringNumber: 2 });
check("moving a match needs the organiser sign-in", r.status === 401);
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

// ---------------------------------------------------------------------------
// One ring, start to finish
// ---------------------------------------------------------------------------

let n = 0;
const id = () => `e2e-entry-${String(++n).padStart(4, "0")}`;
const now = Date.now();
const on = (matchId) => (kind, extra = {}) => ({ id: id(), matchId, kind, clockMs: 0, createdAt: now, ...extra });
const e = on("demo-match-1");
const PRIVATE_REASON = "smoke-private-penalty-reason";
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
  e("penalty", { side: "blue", typeId: "penalty", clockMs: 33000, reason: PRIVATE_REASON }),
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

// ---------------------------------------------------------------------------
// A second ring at the same time, and the busy rule
// ---------------------------------------------------------------------------

r = await deviceTwo("/api/device/register", { code: "E2E777" });
r = await deviceTwo("/api/device/claim", { role: "ring", ringNumber: 2 });
check("a second device claims ring 2", r.status === 200 && r.json.ringNumber === 2);
r = await deviceTwo("/api/rings/1/score");
check("ring 2's device cannot read or score ring 1", r.status === 403, r.json.error);

// ---------------------------------------------------------------------------
// Gear checked at the ring: the made-up women's division checks the sticker
// ---------------------------------------------------------------------------

r = await deviceTwo("/api/rings/2/score");
const stickerMatch = r.json.matches.find((match) => match.id === "demo-match-6");
const round = r.json.gearRound?.[0];
check(
  "ring 2's scorekeeper is given a gear check round: everyone due to fight there, once each",
  round?.mode === "sticker" && round.people.length === 7 && new Set(round.people.map((person) => person.personId)).size === 7 && round.people.every((person) => person.needed),
  JSON.stringify(round?.people?.map((person) => person.name)),
);
check("and each match says both fighters still need their sticker checked", stickerMatch?.gear?.mode === "sticker" && stickerMatch.gear.red.needed && stickerMatch.gear.blue.needed, JSON.stringify(stickerMatch?.gear));
r = await stranger("/api/rings/2/board");
check("its scoreboard says gear check while nothing can start", r.json.current === null && r.json.gearRound === true, JSON.stringify(r.json.current?.id));
const ring2gear = on("demo-match-6");
r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [ring2gear("clock_start")] });
check("a match cannot start before its fighters' stickers are checked", r.json.results[0].status === "rejected" && /gear sticker/.test(r.json.results[0].reason), r.json.results[0].reason);
r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [ring2gear("gear", { side: "red", check: "sticker", passed: true }), ring2gear("gear", { side: "blue", check: "sticker", passed: false })] });
check("one sticker seen and one missing are both recorded", r.json.results.every((v) => v.status === "accepted"), r.json.results.map((v) => v.status).join(","));
check("the fighter with no sticker is sent to the gear table: the match waits", !r.json.snapshot.matches.some((match) => match.id === "demo-match-6" && !match.gear?.blue.held));
r = await organiser("/api/desk");
check("the desk is told", r.json.gearHolds.some((hold) => hold.name === "Beatrix Thorne" && hold.note === "No sticker at ring 2"), JSON.stringify(r.json.gearHolds));
check(
  "and the match keeps its place, waiting for her",
  r.json.rings[1].matches.find((match) => match.id === "demo-match-6")?.waitingFor === "Waiting for Beatrix Thorne, sent to the gear table",
  r.json.rings[1].matches.find((match) => match.id === "demo-match-6")?.waitingFor,
);
r = await organiser("/api/desk/check-in");
const beatrix = r.json.people.find((person) => person.name === "Beatrix Thorne").entries[0];
check("her gear needs checking again, with where and who", beatrix.gearHeld && beatrix.gear === "notYet" && /^No sticker at ring 2/.test(beatrix.lastCheck?.text ?? ""), JSON.stringify(beatrix));
r = await stranger("/api/live");
check("nothing about the gear reaches the public picture", !r.text.includes("No sticker") && !r.text.includes("gear table") && !r.text.includes("gearHeld"));
r = await organiser("/api/desk/check-in", { action: "gear", personId: "demo-fighter-11", divisionId: "demo-division-2", status: "passed" });
check("the gear table passes her and her matches can go ahead again", r.status === 200 && /can go ahead again/.test(r.json.message), r.json.message);
r = await deviceTwo("/api/rings/2/score");
const backAgain = r.json.matches.find((match) => match.id === "demo-match-6");
check("so the match is back, and her sticker is looked at again", backAgain && !backAgain.gear.blue.held && backAgain.gear.blue.needed);
r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [ring2gear("gear", { side: "blue", check: "sticker", passed: true })] });
check("both confirmed now", r.json.results[0].status === "accepted");
// The rest of this pass is about other rules: the division goes back to
// checking gear at the door only.
r = await organiser("/api/desk/divisions/demo-division-2", { action: "setCheckIn", gearAtRing: "none" });
check("gear at the ring can be switched back to none on the division's page", r.status === 200 && r.json.view.checkIn.gearAtRing === "none");
r = await device("/api/rings/2/exchanges", { sentAt: now, entries: [on("demo-match-6")("clock_start")] });
check("ring 1's device cannot score ring 2", r.status === 403, r.json.error);

r = await deviceTwo("/api/rings/2/score");
const ringTwoFirst = r.json.matches[0];
check(
  "ring 2 is told who it is waiting for: its first match needs a fighter who is on ring 1",
  ringTwoFirst.id === "demo-match-5" && ringTwoFirst.busy?.name === "Marit Solberg" && ringTwoFirst.busy?.ringNumber === 1,
  JSON.stringify(ringTwoFirst.busy),
);
r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [on("demo-match-5")("clock_start")] });
check("that match cannot be started while she is fighting on ring 1", r.json.results[0].status === "rejected", r.json.results[0].reason);

const f = on("demo-match-6");
r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [f("clock_start"), f("hit", { side: "blue", categoryId: "high", clockMs: 4000 })] });
check("ring 2 scores the next match that can start instead", r.json.results.every((v) => v.status === "accepted"));
r = await stranger("/api/rings/2/board");
check(
  "ring 2's scoreboard shows its own match, and ring 1's is untouched",
  r.json.current.id === "demo-match-6" && r.json.current.score.blue === 3 && r.json.waitingFor === null,
  `${r.json.current.id} ${JSON.stringify(r.json.current.score)}`,
);
r = await stranger("/api/rings/1/board");
check("ring 1 still shows Red 4, Blue 4", r.json.current.id === "demo-match-1" && r.json.current.score.red === 4 && r.json.current.score.blue === 4);

// ---------------------------------------------------------------------------
// The overview and live page data
// ---------------------------------------------------------------------------

r = await stranger("/api/live");
const live = r.json;
const etag = r.headers.get("etag");
check("the overview and live page data is open to anyone", r.status === 200 && live.rings.length === 3 && live.tournamentName === "Scripted Open");
check(
  "it has both rings' matches and scores at once",
  live.rings[0].current.id === "demo-match-1" && live.rings[0].current.score.red === 4 && live.rings[1].current.id === "demo-match-6" && live.rings[1].current.score.blue === 3,
);
check("it says whether each clock is running", live.rings[0].current.clock.running === true && live.rings[1].current.clock.running === true);
check("it says which rings' scorekeepers are connected", live.rings[0].connected === true && live.rings[1].connected === true && live.rings[2].connected === null, live.rings.map((ring) => ring.connected).join(","));
check(
  "the skipped match keeps its place on ring 2, with the reason",
  live.rings[1].waiting[0].id === "demo-match-5" && live.rings[1].waiting[0].waitingFor === "Waiting for Marit Solberg, fighting on ring 1",
  live.rings[1].waiting[0].waitingFor,
);
check("ring 3 shows who is next", live.rings[2].current.started === false && live.rings[2].current.red.name === "Kaveh Darzi");
check("it carries the page time set on the desk", live.pageSeconds === 12);
check("it never carries a penalty's private reason", !r.text.includes(PRIVATE_REASON) && !r.text.includes("reason\":\"smoke"));
r = await stranger("/api/live", undefined, { "If-None-Match": etag });
check("a screen that already has the picture is told nothing is new", r.status === 304 && r.text === "" && Number(r.headers.get("x-server-time")) > 0, `${r.status}`);

// ---------------------------------------------------------------------------
// Ring 1 finishes, and the skipped match comes back on ring 2
// ---------------------------------------------------------------------------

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

r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [f("result", { clockMs: 9000 })] });
check(
  "once both fighters are free, ring 2 goes back to the match it passed over",
  r.json.snapshot.matches[0].id === "demo-match-5" && !r.json.snapshot.matches[0].busy,
  r.json.snapshot.matches[0].id,
);

r = await stranger("/api/live");
check(
  "finished matches are listed with their scores",
  r.json.finished.length === 2 && r.json.finished.some((item) => item.id === "demo-match-1" && item.score.red === 7 && item.ringNumber === 1),
  r.json.finished.map((item) => `${item.id} ${item.score.red}-${item.score.blue}`).join(", "),
);

// ---------------------------------------------------------------------------
// A final call on ring 3
// ---------------------------------------------------------------------------

r = await deviceTwo("/api/device/claim", { role: "ring", ringNumber: 3, keepOthers: true });
check("one computer can score a second ring in another window", r.status === 200);
r = await deviceTwo("/api/rings/2/score");
const stillTwo = r.status === 200;
r = await deviceTwo("/api/rings/3/score");
check("and keeps the ring it already had", stillTwo && r.status === 200 && r.json.matches[0].id === "demo-match-9");

const g = on("demo-match-9");
const call = g("call_start", { side: "red" });
r = await deviceTwo("/api/rings/3/exchanges", { sentAt: now, entries: [call] });
check("tapping Not here starts a final call", r.json.results[0].status === "accepted", r.json.results[0].reason ?? "");
r = await stranger("/api/live");
const called = r.json.rings[2].current;
check(
  "the call shows on the overview and live page data, with its length",
  called.call?.name === "Kaveh Darzi" && called.call.endsAt - called.call.startedAt === 60000 && called.started === false,
  JSON.stringify(called.call),
);
r = await stranger("/api/rings/3/board");
check("and on the ring's own scoreboard", r.json.current.call?.name === "Kaveh Darzi" && r.json.current.started === false);
r = await organiser("/api/desk");
check("and on the desk", r.json.rings[2].matches[0].call === "Final call for Kaveh Darzi", r.json.rings[2].matches[0].call);

r = await deviceTwo("/api/rings/3/exchanges", { sentAt: now, entries: [call] });
check("the call is not counted twice if it is sent again", r.json.results[0].status === "duplicate");
r = await deviceTwo("/api/rings/3/exchanges", { sentAt: now, entries: [g("result", { ending: "forfeit", side: "red" })] });
check("the forfeit is refused until the call has run out", r.json.results[0].status === "rejected", r.json.results[0].reason);
r = await stranger("/api/rings/3/board");
check("the match is still undecided: a forfeit is never automatic", r.json.current.id === "demo-match-9" && r.json.lastResult === null);

r = await deviceTwo("/api/rings/3/exchanges", { sentAt: now, entries: [g("call_end")] });
r = await stranger("/api/live");
check("the call can be cancelled when the fighter arrives", r.json.rings[2].current.call === null);

// A call that began 61 seconds ago has run out. The scorekeeper confirms.
r = await deviceTwo("/api/rings/3/exchanges", {
  sentAt: now,
  entries: [{ ...g("call_start", { side: "blue" }), createdAt: now - 61000 }, g("result", { ending: "forfeit", side: "blue" })],
});
check("when the call has run out, the scorekeeper can confirm the forfeit", r.json.results.every((v) => v.status === "accepted"), r.json.results.map((v) => v.reason ?? v.status).join(" | "));
r = await stranger("/api/live");
const forfeit = r.json.finished.find((item) => item.id === "demo-match-9");
check("the opponent is given the win by forfeit", forfeit?.winner === "red" && forfeit.reason === "forfeit" && forfeit.text === "Kaveh Darzi (Red) won by forfeit", forfeit?.text);
check("ring 3 moves on to its next match", r.json.rings[2].current.id === "demo-match-10", r.json.rings[2].current?.id);

// ---------------------------------------------------------------------------
// The desk
// ---------------------------------------------------------------------------

r = await organiser("/api/desk");
const finished = r.json.rings[0].matches[0];
check("the desk shows how it ended", finished.status === "finished" && finished.ending.includes("Time is up"), finished.ending);
const screens = r.json.devices.map((item) => item.ringNumbers.join("+")).sort().join(" ");
check("the desk lists both devices and the rings they hold", r.json.devices.length === 2 && screens === "1 2+3" && r.json.devices.every((item) => item.connected), screens);
check(
  "each ring has a status row: screens, the match on now or next, and how many are waiting",
  r.json.rings[0].status.connectedScreens === 1 && r.json.rings[0].status.next === "Tobias Achterberg against Ines Carvalho" && r.json.rings[0].status.waiting === 3,
  JSON.stringify(r.json.rings[0].status),
);

r = await organiser("/api/desk", { action: "shiftMatch", matchId: "demo-match-4", direction: "up" });
check(
  "a waiting match can be moved up its ring's list",
  r.status === 200 && r.json.data.rings[0].matches.map((match) => match.id).join(",") === "demo-match-1,demo-match-2,demo-match-4,demo-match-3",
  r.json.data?.rings[0].matches.map((match) => match.id).join(","),
);
r = await organiser("/api/desk", { action: "moveMatch", matchId: "demo-match-3", ringNumber: 2 });
const ringTwoIds = r.json.data?.rings[1].matches.map((match) => match.id) ?? [];
check("a waiting match can be moved to another ring", r.status === 200 && ringTwoIds[ringTwoIds.length - 1] === "demo-match-3", ringTwoIds.join(","));
r = await deviceTwo("/api/rings/2/score");
check("and it turns up on that ring's scorekeeper", r.json.matches.some((match) => match.id === "demo-match-3"));

r = await device("/api/rings/1/exchanges", { sentAt: now, entries: [on("demo-match-2")("clock_start")] });
r = await organiser("/api/desk", { action: "moveMatch", matchId: "demo-match-2", ringNumber: 3 });
check("a match that is on now cannot be moved", r.status === 409, r.json.error);

r = await organiser("/api/desk", { action: "updateSettings", overviewPageSeconds: 20 });
r = await stranger("/api/live");
check("the overview's page time is a setting on the desk", r.json.pageSeconds === 20, `${r.json.pageSeconds}`);

for (const page of ["/overview", "/live"]) {
  r = await stranger(page);
  check(`${page} opens with no sign-in`, r.status === 200 && r.text.includes("<html"), `${r.status}`);
}

// ---------------------------------------------------------------------------
// A division from the draw to the final
// ---------------------------------------------------------------------------

// Finish the match still on at ring 1, so nobody in the division is busy.
r = await device("/api/rings/1/exchanges", { sentAt: now, entries: [on("demo-match-2")("result", { clockMs: 5000 })] });
check("the match on at ring 1 is finished first", r.json.results.every((v) => v.status === "accepted"));

const OPEN = "/api/desk/divisions/demo-division";
r = await organiser(OPEN);
check(
  "the made-up open division has a format: pools, then the best four to a bracket with a bronze match",
  r.status === 200 && r.json.format === "poolsThenElimination" && r.json.advanceCount === 4 && r.json.bronzeMatch === true && r.json.entrants.length === 8,
  `${r.json.format} ${r.json.advanceCount}`,
);
check("its ranking is written out in plain words", r.json.rankingText === "Ranked by wins minus losses, then clean exchanges minus dirty ones. Every total is divided by the number of matches fought. If still level: drawing lots.", r.json.rankingText);
r = await stranger(OPEN);
check("a division's page needs the organiser sign-in", r.status === 401);
r = await stranger(OPEN, { action: "previewDraw", poolCount: 2 });
check("so does drawing its pools", r.status === 401);

r = await organiser(OPEN, { action: "previewDraw", poolCount: 2, drawNumber: 4242 });
const shownDraw = r.json.preview;
check("the draw is shown before anything is saved", r.status === 200 && shownDraw.sizes === "2 pools: 2 of 4" && r.json.view.poolsDrawn === false, shownDraw?.sizes);
check("no pool has two people from one club", shownDraw.pools.every((pool) => new Set(pool.members.map((member) => member.club)).size === pool.members.length));
r = await organiser(OPEN, { action: "previewDraw", poolCount: 2, drawNumber: 4242 });
check("the same draw number shows the same draw", JSON.stringify(r.json.preview.pools) === JSON.stringify(shownDraw.pools));
const expectPools = shownDraw.pools.map((pool) => pool.members.map((member) => member.id));
r = await organiser(OPEN, { action: "acceptDraw", poolCount: 2, drawNumber: 4242, expect: expectPools });
check("accepting saves exactly that draw", r.status === 200 && JSON.stringify(r.json.view.pools.map((pool) => pool.members.map((member) => member.id))) === JSON.stringify(expectPools));
r = await organiser(OPEN, { action: "makePoolMatches" });
check("the pool matches go on the rings", r.status === 200 && r.json.view.matches.length === 12, r.json.message);

r = await device("/api/rings/1/score");
const poolMatch = r.json.matches.find((match) => match.stage === "Pool A");
check("the scorekeeper sees which pool a match belongs to", Boolean(poolMatch), r.json.matches.map((match) => match.stage).join(","));
const p = on(poolMatch.id);
r = await device("/api/rings/1/exchanges", {
  sentAt: now,
  entries: [p("clock_start"), p("hit", { side: "red", categoryId: "high", clockMs: 3000 }), p("hit", { side: "red", categoryId: "low", clockMs: 6000, afterblow: { categoryId: "low" } }), p("result", { clockMs: 6000 })],
});
check("a pool match is scored at the ring", r.json.results.every((v) => v.status === "accepted"), r.json.results.map((v) => v.reason ?? v.status).join(" | "));
r = await organiser(OPEN, { action: "movePerson", personId: expectPools[0][0], poolNumber: 2 });
check("once a pool match has been fought the pools are locked, with the reason", r.status === 409 && /locked because a pool match has started/.test(r.json.error), r.json.error);

// A withdrawal in the middle of the pools: the last person drawn into
// pool B leaves injured. Their pool matches go to their opponents.
const PRIVATE_WITHDRAW = "smoke-private-withdraw-note";
const leaving = expectPools[1][3];
r = await organiser(OPEN);
const leavingOptions = r.json.people.find((person) => person.id === leaving)?.withdraw;
check("withdrawing in the pools offers forfeit or set aside", leavingOptions?.stage === "pools" && leavingOptions.choosePools === true, JSON.stringify(leavingOptions));
r = await organiser(OPEN, { action: "withdraw", personId: leaving, reason: "injury", note: PRIVATE_WITHDRAW, pools: "forfeit" });
check("a withdrawal mid-pool forfeits their remaining pool matches", r.status === 200 && /given to their opponents as forfeits\. 3 matches were changed/.test(r.json.message ?? ""), r.json.message ?? r.json.error);
check(
  "the organiser sees the reason and the note",
  r.json.view.people.find((person) => person.id === leaving)?.withdrawal?.reason === "Injury" && r.json.view.people.find((person) => person.id === leaving)?.withdrawal?.note === PRIVATE_WITHDRAW,
);
r = await stranger("/api/live");
const withdrawnFrom = r.json.divisions.find((item) => item.id === "demo-division");
check("the public picture says Withdrawn", withdrawnFrom?.withdrawn?.some((fighter) => fighter.id === leaving) === true && r.text.includes('"withdrawn":'));
check(
  "and never why",
  !r.text.includes(PRIVATE_WITHDRAW) && !r.text.includes('"withdrawReason":') && !r.text.includes('"withdrawNote":') && !r.text.includes('"gearNote":') && !r.text.includes('"checkedIn":'),
);
r = await stranger("/api/live/match/" + (await organiser(OPEN)).json.matches.find((match) => match.status === "finished" && (match.red === withdrawnFrom.withdrawn[0].name || match.blue === withdrawnFrom.withdrawn[0].name))?.id);
check("a forfeited match's scorecard says forfeit, and nothing private", r.status === 200 && r.json.ending === "Forfeit" && !r.text.includes(PRIVATE_WITHDRAW), r.json.ending);

r = await stranger("/api/live");
let liveDivision = r.json.divisions.find((item) => item.id === "demo-division");
check("the public picture has the pool tables", liveDivision?.pools.length === 2 && liveDivision.pools[0].done === 1 && liveDivision.pools[0].rows[0].values.length === 2, JSON.stringify(liveDivision?.pools.map((pool) => pool.done)));

for (const number of [1, 2]) {
  r = await organiser(OPEN, { action: "fillPool", poolNumber: number });
  check(`pool ${number}: the rest is filled in with made-up results (made-up tournament only)`, r.status === 200 && /made-up results/.test(r.json.message), r.json.message ?? r.json.error);
}
r = await organiser(OPEN);
check("every pool match now has a result", r.json.poolsComplete === true && r.json.pools.every((pool) => pool.done === pool.total));
if (r.json.advance.openTies.length > 0) {
  r = await organiser(OPEN, { action: "drawLots" });
  check("a tie at the cut is settled by drawing lots when the organiser asks", r.status === 200, r.json.message ?? r.json.error);
  r = await organiser(OPEN);
}
const advance = r.json.advance;
check("the desk shows who advances, in seeding order, before anything is made", advance.ready === true && advance.advancers.length === 4 && r.json.advanced === false, advance.waitingFor.join(" "));
check("and how the cut was made", advance.cutNotes.length === 1 && /goes through ahead of/.test(advance.cutNotes[0]), advance.cutNotes[0]);

r = await deviceTwo("/api/device/claim", { role: "ring", ringNumber: 3, keepOthers: true });
r = await organiser(OPEN, { action: "setBracketRings", rings: [2, 3], closingRing: 3 });
check(
  "the bracket can be shared by two rings, with a ring for its closing matches",
  r.status === 200 && JSON.stringify(r.json.view.bracketRings) === JSON.stringify({ rings: [2, 3], closingRing: 3 }) && /Rings 2 and 3 share the early rounds/.test(r.json.message ?? ""),
  r.json.message ?? r.json.error,
);
r = await organiser(OPEN, { action: "confirmAdvance", expect: advance.expect });
check("confirming makes the bracket on the chosen rings", r.status === 200 && r.json.view.advanced === true && r.json.view.bracket.rounds.length === 2, r.json.message ?? r.json.error);

// Plays one bracket match at its ring: red wins on a 7 point lead.
async function playBracketMatch(matchId, ringNumber) {
  const b = on(matchId);
  const entries = [b("clock_start"), b("hit", { side: "red", categoryId: "high", clockMs: 2000 }), b("hit", { side: "red", categoryId: "high", clockMs: 4000 }), b("hit", { side: "red", categoryId: "high", clockMs: 6000 }), b("result", { clockMs: 6000 })];
  const started = await deviceTwo(`/api/rings/${ringNumber}/exchanges`, { sentAt: now, entries: entries.slice(0, 2) });
  const board = await stranger(`/api/rings/${ringNumber}/board`);
  const rest = await deviceTwo(`/api/rings/${ringNumber}/exchanges`, { sentAt: now, entries: entries.slice(2) });
  return { ok: [...started.json.results, ...rest.json.results].every((v) => v.status === "accepted"), board: board.json };
}
const unfinished = async () => (await organiser(OPEN)).json.matches.filter((match) => match.status !== "finished" && !match.stage.startsWith("Pool"));

let semis = await unfinished();
check("the two semi-finals are waiting", semis.length === 2 && semis.every((match) => match.stage === "Semi-final"), semis.map((match) => match.stage).join(","));
check("one semi-final is on ring 2 and the other on ring 3", semis.map((match) => match.ringNumber).sort().join(",") === "2,3", semis.map((match) => match.ringNumber).join(","));
r = await deviceTwo("/api/rings/3/score");
check("the scorekeeper sees a semi-final, needing a winner", r.json.matches.some((match) => match.stage === "Semi-final" && match.needsWinner === true));

// The semi-final on ring 2 is level when time runs out: sudden death.
const levelSemi = semis.find((match) => match.ringNumber === 2);
const s = on(levelSemi.id);
r = await deviceTwo("/api/rings/2/exchanges", {
  sentAt: now,
  entries: [s("clock_start"), s("hit", { side: "red", categoryId: "low", clockMs: 10000 }), s("hit", { side: "blue", categoryId: "low", clockMs: 20000 }), s("clock_stop", { clockMs: 120000 })],
});
check("a semi-final can end level at time", r.json.results.every((v) => v.status === "accepted"));
const suddenDeath = s("sudden_death_start", { clockMs: 120000 });
r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [suddenDeath] });
check("the scorekeeper sends it to sudden death", r.json.results[0].status === "accepted", JSON.stringify(r.json.results));
r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [suddenDeath] });
check("the same sudden death entry sent again counts once", r.json.results[0].status === "duplicate", JSON.stringify(r.json.results));
r = await stranger("/api/rings/2/board");
check("the scoreboard shows sudden death, with no time limit", r.json.current?.phase === "suddenDeath" && r.json.current.timeLimitMs === null && r.json.current.suddenDeathFromMs === 120000, JSON.stringify(r.json.current?.phase));
r = await deviceTwo("/api/rings/2/exchanges", {
  sentAt: now,
  entries: [s("clock_start", { clockMs: 120000 }), s("double", { higher: "red", clockMs: 125000 }), s("hit", { side: "blue", categoryId: "high", clockMs: 131000 })],
});
r = await stranger("/api/rings/2/board");
check("a double does not end it, the first clean hit does", r.json.current?.finishText === `${levelSemi.blue} (Blue) wins in sudden death`, r.json.current?.finishText);
r = await deviceTwo("/api/rings/2/exchanges", { sentAt: now, entries: [s("clock_stop", { clockMs: 131000 }), s("result", { clockMs: 131000 })] });
check("and the result is confirmed the usual way", r.json.results.every((v) => v.status === "accepted"));

let played = await playBracketMatch(semis.find((match) => match.ringNumber === 3).id, 3);
check("while a bracket match is on, the scoreboard names it", played.ok && played.board.current.stage === "Semi-final", `${played.board.current?.stage}`);
const closing = await unfinished();
check("when both semi-finals are confirmed the bronze match and the final are made by themselves", played.ok && closing.map((match) => match.stage).sort().join(",") === "Bronze match,Final", closing.map((match) => match.stage).join(","));
check("on the ring for the closing matches", closing.every((match) => match.ringNumber === 3), closing.map((match) => match.ringNumber).join(","));
for (const match of closing) await playBracketMatch(match.id, 3);

r = await stranger("/api/live");
const suddenResult = r.json.finished.find((result) => result.id === levelSemi.id);
check("the public picture has the sudden death result for the scorecard", suddenResult?.reason === "suddenDeath" && suddenResult.stage === "Semi-final" && suddenResult.winner === "blue" && r.json.scorecardSeconds === 8, JSON.stringify(suddenResult?.reason));
r = await stranger(`/api/live/match/${levelSemi.id}`);
check(
  "a phone can open its scorecard, with every exchange in order and sudden death in it",
  r.status === 200 && r.json.ending === "Sudden death" && r.json.exchanges.map((item) => item.text).includes("Level at time: sudden death") && r.json.exchanges.length === 5,
  JSON.stringify(r.json.exchanges?.map((item) => item.text)),
);
check("and nothing private", !r.text.includes(PRIVATE_REASON) && !r.text.includes("note"));

r = await organiser(OPEN);
check("the placings are worked out, provisional until marked final", r.json.placings?.length === 8 && r.json.final === false && r.json.placings[0].place === 1, JSON.stringify(r.json.placings?.slice(0, 3).map((item) => item.fighter.name)));
r = await organiser(OPEN, { action: "markFinal", final: true });
check("the organiser marks the division final", r.status === 200 && r.json.view.final === true);
r = await stranger("/api/live");
liveDivision = r.json.divisions.find((item) => item.id === "demo-division");
check(
  "the public picture has the bracket and the final placings",
  liveDivision?.final === true && liveDivision.placings.length === 8 && liveDivision.bracket.bronze.status === "finished" && liveDivision.bracket.rounds[1].matches[0].status === "finished",
);
check("and still nothing private", !r.text.includes(PRIVATE_REASON) && !r.text.includes('"lots":') && !r.text.includes("hemaRatingsId") && !r.text.includes(PRIVATE_WITHDRAW));
check(
  "the person who withdrew keeps the place their results earned, marked withdrawn",
  liveDivision.placings.some((item) => item.fighter.id === leaving && item.withdrawn === true),
  JSON.stringify(liveDivision.placings.find((item) => item.fighter.id === leaving)),
);

r = await organiser(`${OPEN}/results`);
const csv = r.text;
check("the results file marks the withdrawal and keeps its reason private", csv.includes("place,shared,name,club,withdrawn") && !csv.includes(PRIVATE_WITHDRAW));
check(
  "the results download as a .csv file with placings, pool tables and every match",
  r.status === 200 && /attachment; filename="try-it-longsword-results.csv"/.test(r.headers.get("content-disposition") ?? "") && csv.includes("Placings,Final") && csv.includes("\r\nPool tables") && csv.includes("Bronze match,") && csv.includes("Final,"),
  r.headers.get("content-disposition"),
);
r = await stranger(`${OPEN}/results`);
check("the results file needs the organiser sign-in", r.status === 401);
r = await organiser("/desk/division/demo-division");
check("the division page opens for the organiser", r.status === 200 && r.text.includes("<html"), `${r.status}`);

// ---------------------------------------------------------------------------
// An overview screen told what to show
// ---------------------------------------------------------------------------

const tv = jar();
r = await tv("/api/device/register", { code: "E2E777" });
r = await tv("/api/device/claim", { role: "overview" });
r = await tv("/api/device/me");
check("an overview screen shows everything until it is told otherwise", r.json.device?.role === "overview" && r.json.device.overviewView?.show === "everything", JSON.stringify(r.json.device?.overviewView));
const tvId = r.json.device.id;
r = await organiser("/api/desk");
check("the desk lists it with what it shows", r.json.devices.some((item) => item.id === tvId && item.overviewText === "Everything, in turn"));
r = await organiser("/api/desk", { action: "setOverviewView", deviceId: tvId, view: { show: "rings", rings: [2, 3] } });
check("the desk tells it to show rings 2 and 3 only", r.status === 200 && /Rings 2 and 3 only/.test(r.json.message ?? ""), r.json.message ?? r.json.error);
r = await tv("/api/device/me");
check("and the screen is told when it next checks in", JSON.stringify(r.json.device?.overviewView) === JSON.stringify({ show: "rings", rings: [2, 3] }));
r = await organiser("/api/desk", { action: "setOverviewView", deviceId: tvId, view: { show: "section", divisionId: "demo-division", section: "whole" } });
r = await tv("/api/device/me");
check("or to show one part of a bracket all the time", r.json.device?.overviewView?.show === "section", JSON.stringify(r.json.device?.overviewView));
r = await organiser("/api/desk", { action: "updateSettings", scorecardSeconds: 10 });
r = await stranger("/api/live");
check("the scorecard time is a setting on the desk", r.json.scorecardSeconds === 10, `${r.json.scorecardSeconds}`);

// ---------------------------------------------------------------------------
// Rest between fights
// ---------------------------------------------------------------------------

r = await organiser("/api/desk", { action: "updateSettings", restSeconds: 300 });
check("rest is switched back on: 5 minutes", r.status === 200 && r.json.data.tournament.restSeconds === 300);
// The two finalists have just fought. A match between them added to ring 1
// is held back while they rest.
r = await organiser(OPEN);
const champion = r.json.placings[0].fighter;
const runnerUp = r.json.placings[1].fighter;
r = await organiser("/api/desk", { action: "addMatch", ringNumber: 1, eventId: "demo-division", redFighterId: champion.id, blueFighterId: runnerUp.id });
const restMatch = r.json.data.rings[0].matches.find((match) => match.status !== "finished" && match.red === champion.name);
check(
  "a match whose fighter has just fought is held back, with the reason on the desk",
  restMatch?.status === "waiting" && /resting between fights/.test(restMatch.waitingFor ?? "") && restMatch.restingUntil > Date.now() && restMatch.canPutOnNow === true,
  JSON.stringify(restMatch?.waitingFor),
);
r = await stranger("/api/rings/1/board");
check("the ring's scoreboard says who it is waiting for", r.json.current === null && /resting between fights/.test(r.json.waitingFor ?? ""), r.json.waitingFor);
r = await device("/api/rings/1/score");
const restingMatch = r.json.matches?.find((match) => match.id === restMatch.id);
check("the scorekeeper is told until when, to work it out by itself", typeof restingMatch?.rest?.until === "number" && restingMatch.rest.until > Date.now(), JSON.stringify(restingMatch?.rest));
r = await organiser("/api/desk/planner");
check(
  "the planner plans it after the rest",
  r.json.rings[0].matches.find((match) => match.matchId === restMatch.id)?.start >= restingMatch.rest.until - 1000,
  JSON.stringify(r.json.rings[0].matches.find((match) => match.matchId === restMatch.id)?.start),
);
r = await organiser("/api/desk", { action: "putMatchOnNow", matchId: restMatch.id });
check("the organiser can put it on now anyway", r.status === 200 && /is next on ring 1/.test(r.json.message ?? ""), r.json.message ?? r.json.error);
r = await stranger("/api/rings/1/board");
check("and the ring takes it straight away", r.json.current?.id === restMatch.id && r.json.waitingFor === null, r.json.current?.id);
r = await organiser("/api/desk", { action: "removeMatch", matchId: restMatch.id });
r = await organiser("/api/desk", { action: "updateSettings", restSeconds: 0 });

// ---------------------------------------------------------------------------
// A double elimination division, with a second grand final
// ---------------------------------------------------------------------------

// Anything still on at a ring is finished first, so nobody is busy.
r = await organiser("/api/desk");
for (const ringRow of r.json.rings) {
  for (const match of ringRow.matches.filter((item) => item.status === "on now")) {
    const sender = ringRow.number === 1 ? device : deviceTwo;
    await sender(`/api/rings/${ringRow.number}/exchanges`, { sentAt: now, entries: [on(match.id)("result", { clockMs: 9000 })] });
  }
}

const DOUBLE = "/api/desk/divisions/demo-division-2";
r = await organiser(DOUBLE);
check(
  "the made-up elimination-only division starts as single elimination",
  r.status === 200 && r.json.format === "eliminationOnly" && r.json.bracketType === "single" && r.json.isDemo === true && r.json.entrants.length === 7,
  `${r.json.format} ${r.json.bracketType}`,
);
r = await organiser(DOUBLE, { action: "setFormat", bracketType: "double" });
check(
  "it can be switched to double elimination, with the bracket reset on",
  r.status === 200 && r.json.view.bracketType === "double" && r.json.view.bracketReset === true && /losers bracket/.test(r.json.view.advance.bracketSummary),
  r.json.view?.advance?.bracketSummary ?? r.json.error,
);
r = await organiser(DOUBLE, { action: "setBracketRings", rings: [2], closingRing: 3 });
check("its bracket goes on ring 2, with ring 3 for the closing matches", r.status === 200 && /late losers rounds and the grand final are on ring 3/.test(r.json.view.bracketRingsText), r.json.view?.bracketRingsText);
r = await organiser(DOUBLE, { action: "confirmAdvance", expect: r.json.view.advance.expect, rings: [2], closingRing: 3 });
check(
  "confirming the seeding makes a winners bracket, a losers bracket and a grand final",
  r.status === 200 && r.json.view.bracket.kind === "double" && r.json.view.bracket.rounds.length === 3 && r.json.view.bracket.losers.length === 4 && r.json.view.bracket.grandFinal !== null,
  r.json.message ?? r.json.error,
);
r = await organiser(DOUBLE, { action: "setFormat", bracketType: "single" });
check("once made, the kind of bracket stays", r.status === 409, r.json.error);
r = await organiser("/api/desk/planner");
const predicted = r.json.rings.flatMap((ring) => ring.matches).filter((match) => match.predicted);
check(
  "the planner shows the bracket matches still to come as predicted, on their rings",
  predicted.length === 10 && predicted.every((match) => match.status === "predicted" && match.matchId === null) && predicted.some((match) => match.stage === "Grand final" && match.ringNumber === 3),
  `${predicted.length} predicted`,
);

// Plays one match at its ring, the given side winning by three clean hits.
async function playFor(matchId, ringNumber, side) {
  const b = on(matchId);
  const hits = [2000, 4000, 6000].map((clockMs) => b("hit", { side, categoryId: "high", clockMs }));
  const started = await deviceTwo(`/api/rings/${ringNumber}/exchanges`, { sentAt: now, entries: [b("clock_start"), hits[0]] });
  const board = await stranger(`/api/rings/${ringNumber}/board`);
  const rest = await deviceTwo(`/api/rings/${ringNumber}/exchanges`, { sentAt: now, entries: [...hits.slice(1), b("clock_stop", { clockMs: 6000 }), b("result", { clockMs: 6000 })] });
  return { ok: [...started.json.results, ...rest.json.results].every((v) => v.status === "accepted"), board: board.json };
}
const stagesPlayed = [];
const boardStages = new Set();
let doubleOk = true;
for (let turn = 0; turn < 30; turn++) {
  const open = (await organiser(DOUBLE)).json.matches.filter((match) => match.status !== "finished");
  if (open.length === 0) break;
  const next = open[0];
  // The losers bracket champion (blue) wins the grand final, so the two
  // fight again. Red wins every other match.
  const played = await playFor(next.id, next.ringNumber, next.stage === "Grand final" ? "blue" : "red");
  doubleOk = doubleOk && played.ok;
  stagesPlayed.push(`${next.stage} (ring ${next.ringNumber})`);
  if (played.board.current?.stage) boardStages.add(played.board.current.stage);
}
check("every double elimination match is scored at its ring", doubleOk, stagesPlayed.join(", "));
check(
  "winners move on and losers drop down by themselves, through to a second grand final",
  stagesPlayed.length === 13 && stagesPlayed[stagesPlayed.length - 1] === "Grand final, second match (ring 3)" && stagesPlayed.includes("Grand final (ring 3)") && stagesPlayed.includes("Losers final (ring 3)"),
  stagesPlayed.join(", "),
);
check(
  "the scoreboard names the part of the bracket",
  ["Winners quarter-final", "Losers round 1", "Losers final", "Grand final", "Grand final, second match"].every((stage) => boardStages.has(stage)),
  [...boardStages].join(", "),
);
r = await organiser(DOUBLE);
check("the placings are worked out: everyone, one to seven", r.json.placings?.length === 7 && r.json.placings.map((item) => item.place).join(",") === "1,2,3,4,5,6,7", JSON.stringify(r.json.placings?.map((item) => item.place)));
r = await stranger("/api/live");
liveDivision = r.json.divisions.find((item) => item.id === "demo-division-2");
check(
  "the public picture has both brackets, the grand final and its second match",
  liveDivision?.format === "Double elimination only" && liveDivision.bracket.kind === "double" && liveDivision.bracket.grandFinal.status === "finished" && liveDivision.bracket.reset?.status === "finished" && liveDivision.bracket.losers.every((round) => round.matches.every((match) => match.part === "losers")),
  liveDivision?.format,
);
r = await organiser(`${DOUBLE}/results`);
check("the results file says which part of the bracket each match was in", r.status === 200 && r.text.includes(",bracket part") && r.text.includes(",losers") && r.text.includes(',"grand final, second match"'));
r = await organiser("/api/desk", { action: "setOverviewView", deviceId: tvId, view: { show: "section", divisionId: "demo-division-2", section: "losers-whole" } });
check("an overview screen can be fixed on the losers bracket", r.status === 200 && /losers bracket, all the time/.test(r.json.data.devices.find((item) => item.id === tvId)?.overviewText ?? ""), r.json.data?.devices.find((item) => item.id === tvId)?.overviewText);

// ---------------------------------------------------------------------------
// Colours and logos
// ---------------------------------------------------------------------------

r = await organiser("/api/desk", { action: "setCorners", divisionId: null, corners: { red: { name: "Gold", colour: "#f2c200" }, blue: { name: "Silver", colour: "#5a6270" } } });
check("the event's corners can be renamed and recoloured", r.status === 200 && r.json.data.looks.event.red.name === "Gold" && r.json.data.looks.event.blue.colour === "#5a6270", r.json.message);
r = await organiser("/api/desk", { action: "setCorners", divisionId: null, corners: { red: { name: "Red", colour: "#c8102e" }, blue: { name: "Green", colour: "#1b5e20" } } });
check("colours that are hard to tell apart are saved with a warning in plain words", r.status === 200 && /colour blind/.test(r.json.message ?? ""), r.json.message);
r = await organiser("/api/desk", { action: "setCorners", divisionId: null, corners: { red: { name: "Gold", colour: "#f2c200" }, blue: { name: "Silver", colour: "#5a6270" } } });

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
r = await organiser("/api/desk", { action: "uploadLogo", divisionId: null, fileName: "event.png", data: PNG });
const logo = r.json.data?.looks.event.logo ?? "";
check("a logo can be uploaded for the event", r.status === 200 && /^\/api\/logos\/[0-9a-f]{32}$/.test(logo), logo);
r = await stranger(logo);
check("the logo is served to anyone, from the data file", r.status === 200 && r.headers.get("content-type") === "image/png" && /immutable/.test(r.headers.get("cache-control") ?? ""));
r = await organiser("/api/desk", { action: "uploadLogo", divisionId: null, fileName: "bad.svg", data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString("base64") });
check("an SVG logo with a script in it is refused", r.status === 400 && /script/.test(r.json.error), r.json.error);

r = await stranger("/api/live");
const looked = r.json;
const womensLook = looked.divisionLooks.find((item) => item.divisionId === "demo-division-2")?.look;
check("the public picture carries the event's corners and logo", looked.look.red.name === "Gold" && looked.look.blue.name === "Silver" && looked.look.logo === logo);
check("and each division's own look, with the made-up women's division in black and white", womensLook?.red.name === "Black" && womensLook?.blue.name === "White" && womensLook.logo !== null && womensLook.logo !== logo);
check("and every match says which division it belongs to", looked.rings.every((ring) => !ring.current || typeof ring.current.divisionId === "string"));

r = await stranger("/api/rings/1/board");
check("the scoreboard data carries the corners and the logo", r.json.look.red.name === "Gold" && r.json.look.logo === logo && (!r.json.current || r.json.current.look.red.name === "Gold"), JSON.stringify(r.json.look));
r = await device("/api/rings/1/score");
check("so does the scorekeeper's", r.status === 200 && r.json.look.red.name === "Gold" && r.json.matches.every((match) => match.look.red.name === "Gold"));

r = await organiser("/api/desk", { action: "saveLook", divisionId: null, name: "Scripted look" });
const savedLook = r.json.data.looks.saved.find((look) => look.name === "Scripted look");
check("the event's look can be saved under a name", r.status === 200 && savedLook?.look.red.name === "Gold" && savedLook.look.logo === logo, r.json.message);
r = await organiser(`/api/desk/looks/${savedLook.id}`);
check("a saved look downloads as a small file", r.status === 200 && r.json.kind === "openring-look" && r.json.logo?.type === "image/png");
r = await organiser("/api/desk", { action: "applyLook", lookId: savedLook.id, divisionId: "demo-division-2" });
r = await stranger("/api/live");
check("and can be put on a division", r.json.divisionLooks.find((item) => item.divisionId === "demo-division-2")?.look.red.name === "Gold");

// ---------------------------------------------------------------------------
// The website link, against the made-up website (scripts/fake-website.mjs)
// ---------------------------------------------------------------------------

const LINK = "/api/desk/website-link";
const FAKE = process.env.FAKE_WEBSITE ?? "http://127.0.0.1:3401";
// The address the OpenRing server itself uses to reach the made-up website.
// When OpenRing runs in Docker, set it to http://host.docker.internal:3401
// and start the made-up website with FAKE_HOST=0.0.0.0.
const FAKE_FROM_SERVER = process.env.FAKE_WEBSITE_FROM_SERVER ?? FAKE;
let fakeUp = false;
try {
  fakeUp = (await fetch(`${FAKE}/__fake/state`, { signal: AbortSignal.timeout(2000) })).ok;
} catch {
  fakeUp = false;
}
r = await stranger(LINK);
check("the website link needs the organiser sign-in", r.status === 401);
r = await organiser(LINK);
check("the website link starts off and not set up", r.status === 200 && r.json.status.enabled === false && /^Not set up/.test(r.json.status.headline), r.json.status?.headline);
if (!fakeUp) {
  console.log(`SKIP  the website link against a made-up website: nothing answers at ${FAKE}. Start one with "node scripts/fake-website.mjs" and run this again to include it.`);
  r = await organiser(LINK, { action: "saveSettings", baseUrl: `${FAKE_FROM_SERVER}/api/scoring/v1`, accessCode: "hsl_smoke-test-no-website-here" });
  r = await organiser(LINK, { action: "test" });
  check("with no website there, Test the link says it cannot be reached", /Could not reach the website/.test(r.json.message ?? ""), r.json.message);
  r = await organiser("/api/desk");
  check("and the desk carries on as normal", r.status === 200 && r.json.rings.length === 3);
} else {
  r = await organiser(LINK, { action: "saveSettings", baseUrl: `${FAKE_FROM_SERVER}/api/scoring/v1`, accessCode: FAKE_CODE, enabled: true, sendSeconds: 5 });
  check("the link's settings are saved, and the code is never sent back", r.status === 200 && r.json.status.hasCode === true && !r.text.includes(FAKE_CODE), r.json.message);
  r = await organiser(LINK, { action: "test" });
  check("Test the link says which tournament it reached", /^Connected to Example Autumn Open/.test(r.json.message ?? ""), r.json.message);
  r = await organiser(LINK, { action: "previewEntrants", again: true });
  const linkPlan = r.json.preview?.plan;
  check(
    "fetching entrants shows a preview: the longsword division matched by name, the rapier division new, one person to add",
    linkPlan?.divisions.map((item) => item.choice).join(",") === "demo-division,new" && linkPlan.summary.add === 1 && linkPlan.awaiting.length === 1,
    JSON.stringify(linkPlan?.summary),
  );
  r = await organiser(LINK, { action: "saveEntrants", fingerprint: r.json.preview?.fingerprint });
  check("saving it adds the new person and links the divisions", /^Saved from the website: 1 person added/.test(r.json.message ?? ""), r.json.message);
  r = await organiser("/api/desk");
  check("the person from the website is on the list", r.json.fighters.some((fighter) => fighter.name === "Ada Example"));

  r = await organiser("/api/desk", { action: "addMatch", ringNumber: 3, eventId: "demo-division", redFighterId: "demo-fighter-1", blueFighterId: "demo-fighter-3" });
  const linkMatch = r.json.data.rings.find((ring) => ring.number === 3).matches.at(-1);
  const lm = on(linkMatch.id);
  r = await deviceTwo("/api/rings/3/exchanges", {
    sentAt: now,
    entries: [lm("clock_start"), lm("hit", { side: "red", categoryId: "high", clockMs: 3000 }), lm("clock_stop", { clockMs: 5000 }), lm("result", { clockMs: 5000 })],
  });
  check("a match is played at a ring", r.json.results?.every((verdict) => verdict.status === "accepted"), JSON.stringify(r.json.results?.map((verdict) => verdict.reason ?? verdict.status)));
  r = await organiser(LINK, { action: "sendNow" });
  check("Send now sends to the website", /^Sent\. The website took \d+ changes?\b/.test(r.json.message ?? ""), r.json.message);
  const arrived = await (await fetch(`${FAKE}/__fake/state`)).json();
  const sentMatch = arrived.objects.find((item) => item.kind === "match" && item.id === linkMatch.id);
  check(
    "the match arrived at the website, pointing at its entrant by id, with the score",
    sentMatch?.data.status === "complete" && sentMatch.data.a.entrantId === "fake-ent-aldous" && sentMatch.data.a.score === 3 && sentMatch.data.winner === "a",
    JSON.stringify(sentMatch?.data),
  );
  const kindsThere = [...new Set(arrived.objects.map((item) => item.kind))].sort().join(",");
  check("and so did the rings, pools, bracket, placings and final marks", kindsThere === "bracket,desk_entrant,division_schedule,division_state,match,placing,pool,ring,tournament_state", kindsThere);
  check(
    "the longsword division is final on the website, as it is here",
    arrived.objects.find((item) => item.kind === "division_state" && item.id === "fake-div-longsword")?.data.status === "final",
  );
  check("nothing private reached the website", !/PRIVATE|withdrawReason|withdrawNote|gearNote|hemaRatingsId|"checkedIn"/.test(JSON.stringify(arrived.objects)) && !JSON.stringify(arrived).includes(FAKE_CODE));
  r = await organiser(LINK);
  check("the desk says the website has everything", r.json.status.waiting === 0 && r.json.status.lastSendAt !== null && r.json.status.lastError === null, r.json.status.headline);
  r = await organiser(LINK, { action: "saveSettings", enabled: false });
  check("the link can be turned off", r.json.status.enabled === false);
  // Take away what came from the website, so the made-up tournament can
  // be cleared completely below.
  r = await organiser("/api/desk");
  const fromWebsite = r.json.fighters.find((fighter) => fighter.name === "Ada Example");
  const newDivision = r.json.divisions.find((division) => division.name === "Example rapier");
  await organiser("/api/desk", { action: "removeFighter", fighterId: fromWebsite?.id });
  r = await organiser("/api/desk", { action: "removeDivision", eventId: newDivision?.id });
  check("what came from the website can be removed again", r.status === 200 && !r.json.data.fighters.some((fighter) => fighter.name === "Ada Example"), r.json.error);
}

r = await organiser("/api/desk", { action: "updateSettings", eventCode: "NEWCODE9" });
r = await device("/api/rings/1/score");
const outOne = r.status;
r = await deviceTwo("/api/rings/3/score");
check("changing the event code signs every device out of every ring", outOne === 401 && r.status === 401, r.json.error);

// ---------------------------------------------------------------------------
// Rule sets in plain words, made-up fighters, renaming and the guide
// ---------------------------------------------------------------------------

r = await organiser("/api/desk");
const ruleSetIds = r.json.ruleSets.map((rules) => rules.id);
check("the guide notices the results file was downloaded", typeof r.json.guide?.results?.["demo-division"] === "number", JSON.stringify(r.json.guide));
r = await organiser(`/desk/rulesets/${ruleSetIds[0]}`);
check("a rule set's page explains it in plain words", r.status === 200 && r.text.includes("What a hit scores") && r.text.includes("How pools are ranked") && r.text.includes("Written for this app"), `${r.status}`);
r = await organiser(`/desk/rulesets/compare?a=${ruleSetIds[0]}&b=${ruleSetIds[1]}`);
check("two rule sets can be compared side by side", r.status === 200 && r.text.includes("Two rule sets side by side") && r.text.includes("Differs"), `${r.status}`);
r = await stranger(`/desk/rulesets/${ruleSetIds[0]}`);
check("the rule set page needs the organiser sign-in", r.status !== 200 || !r.text.includes("What a hit scores"), `${r.status}`);
r = await organiser("/api/desk", { action: "addDivision", name: "Smoke big longsword", ruleSetId: ruleSetIds[0] });
const big = r.json.data.divisions.find((division) => division.name === "Smoke big longsword");
r = await organiser("/api/desk", { action: "addMadeUpFighters", count: 64, divisionIds: [big.id], ready: true });
check("64 made-up fighters are added in one go, checked in with gear passed", r.status === 200 && /^64 made-up fighters were added/.test(r.json.message ?? ""), r.json.message ?? r.json.error);
r = await organiser("/api/desk", { action: "addMadeUpFighters", count: 10, divisionIds: [big.id], ready: false });
const allNames = r.json.data.fighters.map((fighter) => fighter.name.toLowerCase());
check("a second addition never repeats a name", r.status === 200 && new Set(allNames).size === allNames.length, `${allNames.length}`);
r = await organiser("/api/desk", { action: "addMadeUpFighters", count: 201, divisionIds: [big.id] });
check("more than 200 at once is refused in plain words", r.status === 400 && /200/.test(r.json.error ?? ""), r.json.error);
r = await organiser(`/api/desk/divisions/${big.id}`, { action: "previewDraw", poolCount: 8 });
check("64 people draw into eight pools of eight", r.status === 200 && r.json.preview?.sizes === "8 pools: 8 of 8", r.json.preview?.sizes ?? r.json.error);
r = await organiser(`/api/desk/divisions/${big.id}`, { action: "rename", name: "Smoke open longsword" });
check("a division can be renamed", r.status === 200 && r.json.view.name === "Smoke open longsword", r.json.message ?? r.json.error);
r = await organiser(`/api/desk/divisions/${big.id}`, { action: "rename", name: "try-it longsword" });
check("but not to another division's name", r.status === 409, r.json.error);
// The "Add a division" wizard: every choice and its people in one call,
// then the division's page leads with its steps.
r = await organiser("/api/desk", {
  action: "createDivision",
  name: "Smoke wizard sabre",
  dayId: null,
  ruleSetId: ruleSetIds[0],
  recordingLevel: null,
  format: "poolsThenElimination",
  bracketType: "single",
  bronzeMatch: true,
  bracketReset: true,
  advanceMode: "overall",
  advanceCount: 4,
  poolSize: 5,
  gear: "sticker",
  people: { personIds: [], added: [{ name: "Wizard Ada", club: "Smoke hall" }] },
});
const wizard = r.json.data?.divisions.find((division) => division.id === r.json.created);
check(
  "the wizard makes a division with its choices and enters its people",
  r.status === 200 && wizard?.name === "Smoke wizard sabre" && wizard.gearAtRing === "sticker" && wizard.checkIn.entered === 1 && /set up with 1 person entered/.test(r.json.message ?? ""),
  r.json.message ?? r.json.error,
);
r = await organiser(`/api/desk/divisions/${wizard.id}`);
check("the wizard's division keeps its pool size", r.status === 200 && r.json.poolSize === 5 && r.json.advanceCount === 4, `${r.json.poolSize} ${r.json.advanceCount}`);
r = await organiser(`/desk/division/${wizard.id}`);
check("its page leads with the step tracker, asking for people before any draw", r.status === 200 && r.text.includes("data-stepper") && r.text.includes("Only 1 person is entered"), `${r.status}`);
r = await organiser("/api/desk", { action: "createDivision", name: "smoke WIZARD sabre", dayId: null, ruleSetId: ruleSetIds[0], recordingLevel: null, format: "poolsOnly", bracketType: "single", bronzeMatch: true, bracketReset: true, advanceMode: "overall", advanceCount: 8, poolSize: 6, gear: "table" });
check("the wizard refuses a name already used", r.status === 409, r.json.error);
r = await organiser(`/api/desk/divisions/${wizard.id}`, { action: "enterPeople", personIds: [], added: [{ name: "Wizard Bea", club: "" }] });
check("people can be added from a division's page", r.status === 200 && r.json.view.entrants.length === 2, r.json.message ?? r.json.error);
r = await organiser("/desk/divisions/new");
check("the wizard's page opens", r.status === 200 && r.text.includes("data-wizard-progress") && r.text.includes("What is the division called?"), `${r.status}`);
r = await organiser("/desk/help");
check("the Help page explains how a tournament runs", r.status === 200 && r.text.includes("How a tournament runs") && r.text.includes("Scorekeeper at the ring"), `${r.status}`);
r = await organiser("/desk/help/cards");
check("the role cards are there to print", r.status === 200 && r.text.includes("Door and check-in volunteer") && r.text.includes("Ring scorekeeper") && r.text.includes("Desk organiser"), `${r.status}`);
// Tidy up, so the made-up tournament can still clear the event completely.
r = await organiser("/api/desk");
for (const fighter of r.json.data?.fighters ?? r.json.fighters ?? []) {
  if (fighter.name.startsWith("Wizard ")) await organiser("/api/desk", { action: "removeFighter", fighterId: fighter.id });
}
r = await organiser("/api/desk", { action: "removeDivision", eventId: wizard.id });
check("the wizard's division can be removed again before it has matches", r.status === 200 && !r.json.data.divisions.some((division) => division.id === wizard.id), r.json.error);

r = await organiser("/api/desk", { action: "guide", step: "rings", change: "tick" });
check("a guide step can be ticked, and it is remembered", r.status === 200 && r.json.data.guide.ticked.includes("rings"), JSON.stringify(r.json.data.guide));
r = await organiser("/api/desk", { action: "guide", step: "website", change: "skip" });
check("an optional step can be skipped", r.status === 200 && r.json.data.guide.skipped.includes("website"));

r = await organiser("/api/desk", { action: "clearDemo" });
check(
  "the made-up tournament clears completely",
  r.json.data.fighters.length === 0 && r.json.data.rings.every((ring) => ring.matches.length === 0) && r.json.data.demoLoaded === false,
);
// ---------------------------------------------------------------------------
// Two days: division A on the first day, B on the second. B's matches are
// on ring 1 already, but the ring only offers them once the second day is
// running.
// ---------------------------------------------------------------------------

r = await organiser("/api/desk", { action: "addDay" });
check("a second day can be added", r.status === 200 && r.json.data.days.list.length === 2, r.json.message ?? r.json.error);
const [dayOne, dayTwo] = r.json.data.days.list;
check("the first day is the running day, as its date is today", r.json.data.days.currentId === dayOne.id && r.json.data.days.how === "date", `${r.json.data.days.how}`);
r = await organiser("/api/desk", { action: "addDivision", name: "Smoke day one", ruleSetId: ruleSetIds[0], format: "poolsOnly", dayId: dayOne.id });
const divisionA = r.json.data.divisions.find((division) => division.name === "Smoke day one");
r = await organiser("/api/desk", { action: "addDivision", name: "Smoke day two", ruleSetId: ruleSetIds[0], format: "poolsOnly", dayId: dayTwo.id });
const divisionB = r.json.data.divisions.find((division) => division.name === "Smoke day two");
check("each division is on its own day", divisionA?.dayId === dayOne.id && divisionB?.dayId === dayTwo.id, `${divisionA?.dayId} ${divisionB?.dayId}`);
r = await organiser("/api/desk", { action: "setDivisionDay", eventId: divisionB.id, startTime: "09:30" });
check("a division's planned start is kept", r.status === 200 && r.json.data.divisions.find((division) => division.id === divisionB.id)?.startTime === "09:30", r.json.message ?? r.json.error);
await organiser("/api/desk", { action: "addMadeUpFighters", count: 2, divisionIds: [divisionA.id], ready: true });
r = await organiser("/api/desk", { action: "addMadeUpFighters", count: 2, divisionIds: [divisionB.id], ready: true });
const peopleIn = (division) => r.json.data.fighters.filter((fighter) => fighter.divisions.includes(division.name)).map((fighter) => fighter.id);
const [a1, a2] = peopleIn(divisionA);
const [b1, b2] = peopleIn(divisionB);
// B's match is listed first on ring 1, then A's.
await organiser("/api/desk", { action: "addMatch", ringNumber: 1, eventId: divisionB.id, redFighterId: b1, blueFighterId: b2 });
r = await organiser("/api/desk", { action: "addMatch", ringNumber: 1, eventId: divisionA.id, redFighterId: a1, blueFighterId: a2 });
const ringOne = r.json.data.rings.find((ring) => ring.number === 1);
const matchB = ringOne.matches.find((match) => match.division === "Smoke day two");
const matchA = ringOne.matches.find((match) => match.division === "Smoke day one");
check("the desk knows each match's day", matchB?.dayId === dayTwo.id && matchA?.dayId === dayOne.id);
check(
  "ring 1 offers the first day's match next, passing over the second day's listed before it",
  matchA?.status === "next" && matchB?.status === "waiting" && ringOne.status.waiting === 1,
  `${matchA?.status} ${matchB?.status} ${ringOne.status.waiting}`,
);
r = await stranger("/api/live");
const liveOne = r.json.rings[0];
check(
  "the public picture of ring 1 never lists the second day's match on the first day",
  liveOne.current?.id === matchA.id && !liveOne.waiting.some((match) => match.id === matchB.id),
  `${liveOne.current?.id} ${liveOne.waiting.map((match) => match.id).join(",")}`,
);
check("the public picture names the days and the running one", r.json.days?.length === 2 && r.json.currentDayId === dayOne.id);
r = await organiser("/api/desk", { action: "putMatchOnNow", matchId: matchB.id });
check("the second day's match cannot be put on now on the first day", r.status === 409 && /Day 2/.test(r.json.error ?? ""), r.json.error);
r = await organiser(`/api/desk/check-in?day=${dayTwo.id}`);
check(
  "check-in for the second day lists its own division only, and starts empty",
  r.json.divisions.map((division) => division.name).join(",") === "Smoke day two" && r.json.people.every((person) => !person.checkedIn),
  r.json.divisions.map((division) => division.name).join(","),
);
r = await organiser("/api/desk/check-in", { action: "checkIn", personId: b1, checkedIn: true, dayId: dayTwo.id });
check("a person checks in on the second day", r.status === 200 && r.json.data.people.find((person) => person.id === b1)?.checkedIn === true, r.json.message ?? r.json.error);
r = await organiser(`/api/desk/planner?day=${dayTwo.id}`);
const plannedB = r.json.rings.flatMap((ring) => ring.matches).map((match) => match.divisionId);
check("the planner plans the second day with its own matches only", r.json.dayId === dayTwo.id && plannedB.length === 1 && plannedB[0] === divisionB.id, plannedB.join(","));
r = await organiser(`/desk?day=${dayTwo.id}`);
check("Today opens on the second day", r.status === 200 && r.text.includes("Day 1 of 2"), `${r.status}`);

r = await organiser("/api/desk", { action: "setCurrentDay", dayId: dayTwo.id });
check("the organiser can make the second day the running day", r.status === 200 && r.json.data.days.currentId === dayTwo.id && r.json.data.days.how === "chosen", r.json.message ?? r.json.error);
r = await stranger("/api/live");
check(
  "then ring 1 offers the second day's match, and no longer the first day's",
  r.json.rings[0].current?.id === matchB.id && !r.json.rings[0].waiting.some((match) => match.id === matchA.id),
  `${r.json.rings[0].current?.id}`,
);
await organiser("/api/desk", { action: "setCurrentDay", dayId: dayOne.id });
await organiser("/api/desk", { action: "removeMatch", matchId: matchA.id });
await organiser("/api/desk", { action: "removeMatch", matchId: matchB.id });
await organiser("/api/desk", { action: "removeDivision", eventId: divisionA.id });
await organiser("/api/desk", { action: "removeDivision", eventId: divisionB.id });
r = await organiser("/api/desk", { action: "removeDay", dayId: dayTwo.id });
check("a day nothing was fought on can be removed again", r.status === 200 && r.json.data.days.list.length === 1, r.json.message ?? r.json.error);

// ---------------------------------------------------------------------------
// The event report for the developers: organiser only, and no names in it
// ---------------------------------------------------------------------------

r = await stranger("/api/desk/report");
check("the event report needs the organiser sign-in", r.status === 401, `${r.status}`);
r = await device("/api/desk/report");
check("a ring screen cannot read the event report", r.status === 401, `${r.status}`);
const forReport = (await organiser("/api/desk")).json;
r = await organiser("/api/desk/report");
const reportText = JSON.stringify(r.json?.report ?? null);
check("the organiser gets the event report", r.status === 200 && r.json.report?.event?.divisions >= 1 && r.json.report?.version, reportText.slice(0, 120));
const named = [
  forReport.tournament.name,
  forReport.tournament.eventCode,
  forReport.organiser,
  ...forReport.fighters.map((fighter) => fighter.name),
  ...forReport.fighters.map((fighter) => fighter.club).filter(Boolean),
  ...forReport.divisions.map((division) => division.name),
  ...forReport.devices.map((device) => device.label),
].filter((name) => name && name.length >= 3);
// Whole words only: a division called "Open" is not in the field "reopened".
const wholeWord = (name) => new RegExp(`(^|[^\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "iu");
const leaked = named.filter((name) => wholeWord(name).test(reportText));
check("the event report names no person, club, division, screen, event or code", named.length > 10 && leaked.length === 0, leaked.join(", "));
check("the event report has no network address and no date", !/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(reportText) && !/\d{4}-\d{2}-\d{2}/.test(reportText));
r = await stranger("/api/desk/report", { action: "noted" });
check("only the organiser can note the report as sent", r.status === 401, `${r.status}`);
r = await organiser("/api/desk/report", { action: "noted" });
check("the organiser's download of the report is noted for the guide", r.status === 200 && (await organiser("/api/desk")).json.guide.reportAt > 0);

r = await organiser("/api/desk", { action: "clearDemo" });

console.log(process.exitCode ? "\nSome checks failed." : "\nAll checks passed.");
