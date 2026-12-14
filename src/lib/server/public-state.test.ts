// The public picture of the event, which the overview screens and the live
// page read with no sign-in. These tests are mostly about what it must never
// contain.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/live/route";
import { announcementsAt, buildPages } from "@/lib/overview";
import { fighterMatches, searchFighters } from "@/lib/live-view";
import type { PublicState } from "@/lib/public-types";
import { runDoubleToTheEnd, runToTheEnd } from "@/test/division-helpers";
import { freshDb, freshThreeRings, ringDevice } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { addMatch, loadDeskData, updateSettings } from "./desk";
import { markDivisionFinal } from "./divisions";
import { addDay, loadDayContext, setDivisionDay } from "./days";
import { PUBLIC_CACHE_MS, forgetPublicBody, loadPublicState, publicBody } from "./public-state";
import { receiveEntries } from "./receive";

let db: Db;
let counter = 0;
const NOW = Date.UTC(2026, 10, 21, 10, 0, 0);

const entry = (matchId: string, kind: string, extra: object = {}) => ({
  id: `public-entry-${String(++counter).padStart(5, "0")}`,
  matchId,
  kind,
  clockMs: 0,
  createdAt: 9_000_000,
  ...extra,
});
const send = (ringNumber: number, entries: object[], at = NOW) => receiveEntries(db, { ringNumber, deviceId: null, sentAt: 9_000_000, entries, now: at });

// Things only the organiser may read. Each is planted below and must not
// appear anywhere in what the public is sent.
const SECRETS = {
  injuryNote: "PRIVATE-NOTE left wrist, seen by the medic",
  penaltyReason: "PRIVATE-REASON struck after the halt",
  clockReason: "PRIVATE-CLOCK referee asked for time back",
  ratingsId: "PRIVATE-RATINGS-99817",
};

async function plantSecrets(): Promise<void> {
  await db.person.update({ where: { id: "demo-fighter-1" }, data: { hemaRatingsId: SECRETS.ratingsId, noPhotos: true, ratingsConsent: false } });
  // Ring 1: a penalty with a reason, a clock change with a reason, then the
  // match is stopped for an injury with a private note.
  await send(1, [
    entry("demo-match-1", "clock_start"),
    entry("demo-match-1", "hit", { side: "red", categoryId: "high", clockMs: 5_000 }),
    entry("demo-match-1", "penalty", { side: "blue", typeId: "penalty", clockMs: 8_000, reason: SECRETS.penaltyReason }),
    entry("demo-match-1", "clock_stop", { clockMs: 20_000 }),
    entry("demo-match-1", "clock_set", { fromMs: 20_000, clockMs: 15_000, reason: SECRETS.clockReason }),
    entry("demo-match-1", "hold_start", { clockMs: 15_000 }),
    entry("demo-match-1", "result", { clockMs: 15_000, ending: "couldNotContinue", side: "blue", winner: "red", note: SECRETS.injuryNote }),
  ]);
  // Ring 2: a match under way with another penalty reason and clock reason.
  await send(2, [
    entry("demo-match-5", "clock_start"),
    entry("demo-match-5", "penalty", { side: "red", typeId: "penalty", clockMs: 3_000, reason: SECRETS.penaltyReason }),
    entry("demo-match-5", "clock_stop", { clockMs: 9_000 }),
    entry("demo-match-5", "clock_set", { fromMs: 9_000, clockMs: 7_000, reason: SECRETS.clockReason }),
  ]);
}

beforeEach(async () => {
  db = await freshThreeRings();
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

describe("what the public is sent", () => {
  it("has every ring's current match, what is waiting, and what has finished", async () => {
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "hit", { side: "red", categoryId: "high", clockMs: 5_000 })]);
    const state = (await loadPublicState(db, NOW)) as PublicState;
    expect(state.tournamentName).toBe("Test event");
    expect(state.pageSeconds).toBe(12);
    expect(state.rings.map((ring) => ring.number)).toEqual([1, 2, 3]);

    const [one, two, three] = state.rings;
    expect(one.current).toMatchObject({
      id: "demo-match-1",
      started: true,
      score: { red: 3, blue: 0 },
      clock: { running: true, elapsedMs: 0, anchorAt: NOW },
      timeLimitMs: 120_000,
      onHold: false,
    });
    expect(one.current?.red).toEqual({ id: "demo-fighter-1", name: "Aldous Venn", club: "Ironwood Fencing Guild" });
    expect(one.waiting.map((match) => match.id)).toEqual(["demo-match-2", "demo-match-3", "demo-match-4"]);

    // Ring 2's first match needs Marit Solberg, who is fighting on ring 1.
    expect(two.current).toMatchObject({ id: "demo-match-6", started: false });
    expect(two.waiting[0]).toMatchObject({ id: "demo-match-5", waitingFor: "Waiting for Marit Solberg, fighting on ring 1" });
    expect(three.current?.id).toBe("demo-match-9");
    expect(state.finished).toEqual([]);
  });

  it("lists finished matches newest first, with their scores", async () => {
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "hit", { side: "blue", categoryId: "high", clockMs: 4_000 }), entry("demo-match-1", "result")], NOW);
    await send(3, [entry("demo-match-9", "clock_start"), entry("demo-match-9", "result")], NOW + 60_000);
    const state = (await loadPublicState(db, NOW + 70_000)) as PublicState;
    expect(state.finished.map((result) => [result.id, result.ringNumber, result.score, result.winner])).toEqual([
      ["demo-match-9", 3, { red: 0, blue: 0 }, "draw"],
      ["demo-match-1", 1, { red: 0, blue: 3 }, "blue"],
    ]);
    expect(state.finished[1].text).toBe("Marit Solberg (Blue) wins");
    expect(state.rings[0].lastResult?.id).toBe("demo-match-1");
    expect(state.rings[2].lastResult?.id).toBe("demo-match-9");
    expect(state.rings[1].lastResult).toBeNull();
  });

  it("shows a medical hold, and whether each ring's scorekeeper is connected", async () => {
    await ringDevice(db, 1);
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "hold_start", { clockMs: 30_000 })]);
    const soon = (await loadPublicState(db, Date.now())) as PublicState;
    expect(soon.rings[0].current).toMatchObject({ onHold: true, clock: { running: false, elapsedMs: 30_000 } });
    expect(soon.rings.map((ring) => ring.connected)).toEqual([true, null, null]);
    // Nothing heard from ring 1's screen for a minute: its score is stale.
    const later = (await loadPublicState(db, Date.now() + 60_000)) as PublicState;
    expect(later.rings[0].connected).toBe(false);
  });

  it("carries a final call, so the overview and the live page can announce it", async () => {
    await send(1, [entry("demo-match-1", "call_start", { side: "blue" })]);
    const state = (await loadPublicState(db, NOW + 5_000)) as PublicState;
    expect(state.rings[0].current?.call).toEqual({ side: "blue", name: "Marit Solberg", startedAt: NOW, endsAt: NOW + 60_000 });
    expect(announcementsAt(state, NOW + 5_000)).toMatchObject([{ kind: "finalCall", ringNumber: 1, name: "Marit Solberg" }]);
    // The fighter can find their own call on the live page.
    expect(fighterMatches(state, "demo-fighter-2").waiting[0]).toMatchObject({ ringNumber: 1, finalCall: true, place: "Next on ring 1" });

    await send(1, [entry("demo-match-1", "call_end")], NOW + 8_000);
    const after = (await loadPublicState(db, NOW + 9_000)) as PublicState;
    expect(after.rings[0].current?.call).toBeNull();
    expect(announcementsAt(after, NOW + 9_000)).toEqual([]);
  });

  it("feeds the overview's pages and the fighter filter", async () => {
    const state = (await loadPublicState(db, NOW)) as PublicState;
    expect(buildPages(state, NOW).map((page) => page.kind)).toEqual(["rings"]);
    expect(searchFighters(state, "linnea").map((fighter) => fighter.name)).toEqual(["Linnea Storm"]);
    // Linnea Storm is entered in both divisions and has matches on all three rings.
    const storm = fighterMatches(state, "demo-fighter-7");
    expect(storm.waiting.map((item) => [item.ringNumber, item.place])).toEqual([
      [3, "2 matches before this one on ring 3"],
      [1, "3 matches before this one on ring 1"],
      [2, "3 matches before this one on ring 2"],
    ]);
  });

  it("follows the page time set on the desk", async () => {
    await updateSettings(db, { overviewPageSeconds: 30 });
    expect(((await loadPublicState(db, NOW)) as PublicState).pageSeconds).toBe(30);
  });

  it("is null before the event is set up", async () => {
    db = await freshDb();
    expect(await loadPublicState(db, NOW)).toBeNull();
  });
});

describe("private fields", () => {
  beforeEach(plantSecrets);

  it("are really in the data file, where the organiser can read them", async () => {
    // If this fails, the test below proves nothing.
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).endNote).toBe(SECRETS.injuryNote);
    expect(await db.penalty.count({ where: { reason: SECRETS.penaltyReason } })).toBe(2);
    const stored = JSON.stringify(await db.exchange.findMany());
    expect(stored).toContain(SECRETS.clockReason);
    expect(JSON.stringify(await loadDeskData(db, "desk"))).toContain(SECRETS.injuryNote);
  });

  it("never appear in the public picture", async () => {
    const state = (await loadPublicState(db, NOW)) as PublicState;
    const text = JSON.stringify(state);
    for (const secret of Object.values(SECRETS)) expect(text).not.toContain(secret);
    expect(text).not.toContain("PRIVATE");
    // The match that was stopped is there, without the note.
    expect(state.finished[0]).toMatchObject({ id: "demo-match-1", reason: "couldNotContinue", winner: "red" });
    expect(state.finished[0].text).toBe("Match ended: Marit Solberg (Blue) could not continue. Aldous Venn (Red) wins");
  });

  it("are not reachable under any name the public picture uses", async () => {
    // A whole division, so that pool tables, a bracket and placings are in
    // the picture too: the ring 2 match that is under way is finished, then
    // the open division is run from the draw to the final and marked final.
    await send(2, [entry("demo-match-5", "result", { clockMs: 9_000 })]);
    await runToTheEnd(db, "demo-division", { bracketRing: 3 });
    await markDivisionFinal(db, "demo-division", true);
    // And the other division as a double elimination bracket.
    await runDoubleToTheEnd(db, "demo-division-2", { rings: [2] });
    // A match under way again, so the live fields are in the picture too.
    await addMatch(db, { ringNumber: 1, eventId: "demo-division", redFighterId: "demo-fighter-1", blueFighterId: "demo-fighter-3" });
    const added = await db.match.findFirstOrThrow({ where: { stage: null, status: "queued", ring: { number: 1 } }, orderBy: { createdAt: "desc" } });
    await send(1, [entry(added.id, "clock_start")]);
    await addMatch(db, { ringNumber: 1, eventId: "demo-division", redFighterId: "demo-fighter-5", blueFighterId: "demo-fighter-6" });
    // More after it, so a waiting match a few minutes away has a rough time.
    for (const [red, blue] of [[2, 4], [7, 8], [1, 5], [3, 6], [2, 7]]) {
      await addMatch(db, { ringNumber: 1, eventId: "demo-division", redFighterId: `demo-fighter-${red}`, blueFighterId: `demo-fighter-${blue}` });
    }
    // And a second day, with the event's empty "Open" division on it, so
    // the days are in the picture too.
    await addDay(db, {});
    const open = await db.event.findFirstOrThrow({ where: { name: "Open" } });
    await setDivisionDay(db, open.id, { dayId: (await loadDayContext(db)).days[1].id, startTime: "09:30" });
    const state = (await loadPublicState(db, NOW)) as PublicState;
    expect(state.days).toHaveLength(2);
    expect(state.rings[0].waiting.some((match) => match.about)).toBe(true);
    expect(state.divisions[0].pools).toHaveLength(2);
    expect(state.divisions[0].bracket?.bronze?.status).toBe("finished");
    expect(state.divisions[0].placings).toHaveLength(8);
    expect(state.divisions[1].bracket?.kind).toBe("double");
    expect(state.divisions[1].bracket?.losers.length).toBeGreaterThan(0);
    expect(state.divisions[1].bracket?.grandFinal?.status).toBe("finished");
    expect(state.divisions[1].placings).toHaveLength(7);
    expect(JSON.stringify(state)).not.toContain("PRIVATE");
    // Every key anywhere in the picture.
    const keys = new Set<string>();
    const walk = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") {
        for (const [key, inner] of Object.entries(value)) {
          keys.add(key);
          walk(inner);
        }
      }
    };
    walk(state);
    for (const banned of [
      "endNote",
      "note",
      "reason_text",
      "entries",
      "exchanges",
      "penalties",
      "hemaRatingsId",
      "ratingsConsent",
      "noPhotos",
      "eventCode",
      "passwordHash",
      "deviceId",
      "lots",
      "drawSeed",
      "advanceNotes",
      "tier",
      "withdrawReason",
      "withdrawNote",
      "withdrawChanges",
      "gearStatus",
      "gearNote",
      "checkedIn",
      "restWaived",
    ]) {
      expect(keys.has(banned), `the public picture has a "${banned}" field`).toBe(false);
    }
    // The whole list, so that a new field has to be added here on purpose.
    expect([...keys].sort()).toEqual(
      [
        "anchorAt",
        "blue",
        "call",
        "clock",
        "club",
        "connected",
        "current",
        "division",
        "elapsedMs",
        "finishText",
        // Who the rules say has won, and how, before the table confirms it.
        "finish",
        "finished",
        "finishedAt",
        // When a medical hold began, so the screens can say for how long.
        "holdSince",
        "id",
        "lastResult",
        "name",
        "number",
        "onHold",
        "pageSeconds",
        "phase",
        "reason",
        "red",
        "ringNumber",
        "rings",
        "running",
        "score",
        "serverNow",
        "started",
        // The clock reading when sudden death began.
        "suddenDeathFromMs",
        "text",
        "timeLimitMs",
        "tournamentName",
        "waiting",
        "waitingFor",
        "winner",
        "withdrawn",
        // Which pool or bracket round a match belongs to.
        "stage",
        // Corner names and colours and logos: the event's, and each
        // division's by its id (which every match carries).
        "look",
        "divisionLooks",
        "divisionId",
        "colour",
        "logo",
        // Divisions: pool tables, brackets and placings.
        "divisions",
        // Every division by name and format, including those not started.
        "allDivisions",
        "format",
        "columns",
        "label",
        "hint",
        "pools",
        // The final pool of "Pools, then a final pool": a pool table like the others.
        "finalPool",
        "done",
        "total",
        "rows",
        "fighter",
        "rank",
        "tied",
        "fought",
        "wins",
        "losses",
        "draws",
        "values",
        "placedBy",
        "bracket",
        "size",
        // The rings a bracket is spread over, for its sections on the overview.
        "ringPlan",
        "closingRing",
        "rounds",
        "round",
        "matches",
        "slot",
        "seed",
        "from",
        "status",
        "matchId",
        "bronze",
        // Double elimination: single or double, the part of the bracket a
        // match is in, the losers bracket, the grand final and its second
        // match.
        "kind",
        "part",
        "losers",
        "grandFinal",
        "reset",
        "placings",
        "place",
        "shared",
        "final",
        "finalAt",
        // How many go on from each pool, for the overview's pool cards.
        "advancePerPool",
        // How long the overview pops up a scorecard.
        "scorecardSeconds",
        // An event over several days: the days by name and date, the
        // running day, each division's day, its bracket's day, its planned
        // start and who is entered (person ids only), and each result's day.
        "days",
        "date",
        "currentDayId",
        "dayId",
        "bracketDayId",
        "startTime",
        "entrants",
        // Which bracket match its ring is offering now, and whether a final
        // call is out for it (see src/lib/bracket-next.ts).
        "upNext",
        "called",
        // Bracket matches still to be made on each ring, by stage name.
        "toCome",
        // About when a waiting match may start ("11:40"), from the day
        // planner (see public-times.test.ts).
        "about",
        // In place of "about" when that time has come round already.
        "soon",
      ].sort(),
    );
  });

  it("never appear in what the address itself sends", async () => {
    const response = await GET(new Request("http://scores.test/api/live"));
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain("PRIVATE");
    expect(JSON.parse(text).rings).toHaveLength(3);
  });
});

describe("the public address", () => {
  const ask = (etag?: string) => GET(new Request("http://scores.test/api/live", { headers: etag ? { "if-none-match": etag } : undefined }));

  it("needs no sign-in and sets no cookie", async () => {
    const response = await ask();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/application\/json/);
    expect(response.headers.get("set-cookie")).toBeNull();
    const body = (await response.json()) as PublicState;
    expect(body.rings).toHaveLength(3);
    expect(body.serverNow).toBeGreaterThan(0);
  });

  it("answers 'nothing new' with no body to a screen that already has the picture", async () => {
    const first = await ask();
    const etag = first.headers.get("etag") as string;
    expect(etag).toMatch(/^"[0-9a-f]{20}"$/);
    const second = await ask(etag);
    expect(second.status).toBe(304);
    expect(await second.text()).toBe("");
    // It still tells the screen the server's time, to keep clocks right.
    expect(Number(second.headers.get("x-server-time"))).toBeGreaterThan(0);
    expect(second.headers.get("cache-control")).toBe("no-cache");
  });

  it("sends the picture again once something has changed", async () => {
    const before = await publicBody(db, NOW);
    await send(1, [entry("demo-match-1", "clock_start")]);
    const after = await publicBody(db, NOW + PUBLIC_CACHE_MS);
    expect(after?.etag).not.toBe(before?.etag);
  });

  it("gives the same mark to the same picture made at a different moment", async () => {
    const first = await publicBody(db, NOW);
    const later = await publicBody(db, NOW + 5 * PUBLIC_CACHE_MS);
    expect(later?.etag).toBe(first?.etag);
    expect(later?.body).not.toBe(first?.body);
    expect(JSON.parse(later?.body ?? "{}").serverNow).toBe(NOW + 5 * PUBLIC_CACHE_MS);
  });

  it("reads the data file at most once a second however many screens ask", async () => {
    const first = await publicBody(db, NOW);
    await send(1, [entry("demo-match-1", "clock_start")]);
    // Asked again within the second: the kept picture is handed out.
    expect(await publicBody(db, NOW + PUBLIC_CACHE_MS - 1)).toBe(first);
    // Fifty phones at once after that share one fresh reading.
    const many = await Promise.all(Array.from({ length: 50 }, () => publicBody(db, NOW + PUBLIC_CACHE_MS)));
    expect(new Set(many).size).toBe(1);
    expect(many[0]).not.toBe(first);
  });

  it("says so plainly when the event has not been set up", async () => {
    db = await freshDb();
    forgetPublicBody();
    // A normal answer, not a fault: the browser logs no error for it.
    const response = await ask();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ notSetUp: true, message: "The event has not been set up yet." });
  });
});
