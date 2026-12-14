// Tests of the address that receives a scorekeeper's entries, run against a
// real (temporary) data file through the same handler the server uses.
import { beforeEach, describe, expect, it } from "vitest";
import type { ReceiveResponse, WireEntry } from "@/lib/ring-types";
import { closeDb, type Db } from "@/lib/server/db";
import { updateSettings } from "@/lib/server/desk";
import { receiveEntries } from "@/lib/server/receive";
import { loadBoardState, loadRingSnapshot } from "@/lib/server/ring-state";
import { computeMatchState } from "@/lib/scoring/score";
import { freshEvent, ringDevice } from "@/test/helpers";
import { afterAll } from "vitest";
import { POST } from "./route";

let db: Db;
let cookie: string;
let counter = 0;

const SENT_AT = 5_000_000;
const id = () => `test-entry-${String(++counter).padStart(4, "0")}`;
const hit = (matchId: string, side: "red" | "blue", scoreId: string, extra: object = {}): WireEntry =>
  ({ id: id(), matchId, kind: "hit", side, targetId: scoreId, clockMs: 12_000, createdAt: SENT_AT, ...extra }) as WireEntry;
const plain = (matchId: string, kind: "no_exchange" | "clock_start" | "clock_stop" | "result", clockMs = 0): WireEntry =>
  ({ id: id(), matchId, kind, clockMs, createdAt: SENT_AT }) as WireEntry;

async function send(
  entries: unknown[],
  options: { cookie?: string | null; ring?: string; origin?: string; sentAt?: number } = {},
): Promise<{ status: number; body: ReceiveResponse & { error?: string } }> {
  const headers: Record<string, string> = { "content-type": "application/json", host: "scores.test" };
  const useCookie = options.cookie === undefined ? cookie : options.cookie;
  if (useCookie) headers.cookie = useCookie;
  if (options.origin) headers.origin = options.origin;
  const request = new Request("http://scores.test/api/rings/1/exchanges", {
    method: "POST",
    headers,
    body: JSON.stringify({ sentAt: options.sentAt ?? SENT_AT, entries }),
  });
  const response = await POST(request, { params: Promise.resolve({ ring: options.ring ?? "1" }) });
  return { status: response.status, body: await response.json() };
}

const stored = (matchId: string) => db.exchange.findMany({ where: { matchId }, orderBy: { seq: "asc" } });

beforeEach(async () => {
  db = await freshEvent();
  cookie = (await ringDevice(db, 1)).cookie;
});

afterAll(async () => {
  await closeDb();
});

describe("who may send entries", () => {
  it("refuses a screen that has not entered the event code", async () => {
    const result = await send([plain("demo-match-1", "no_exchange")], { cookie: null });
    expect(result.status).toBe(401);
    expect(await stored("demo-match-1")).toHaveLength(0);
  });

  it("refuses a made-up cookie", async () => {
    const result = await send([plain("demo-match-1", "no_exchange")], { cookie: "openring_device=abc.def" });
    expect(result.status).toBe(401);
  });

  it("refuses a device that has claimed a different ring", async () => {
    await updateSettings(db, { ringCount: 2 });
    const other = await ringDevice(db, 2);
    const result = await send([plain("demo-match-1", "no_exchange")], { cookie: other.cookie });
    expect(result.status).toBe(403);
    expect(await stored("demo-match-1")).toHaveLength(0);
  });

  it("refuses every device once the event code has been changed", async () => {
    await updateSettings(db, { eventCode: "NEWCODE1" });
    const result = await send([plain("demo-match-1", "no_exchange")]);
    expect(result.status).toBe(401);
  });

  it("refuses a request that comes from another site", async () => {
    const result = await send([plain("demo-match-1", "no_exchange")], { origin: "http://elsewhere.test" });
    expect(result.status).toBe(403);
  });

  it("accepts a request from its own pages", async () => {
    const result = await send([plain("demo-match-1", "no_exchange")], { origin: "http://scores.test" });
    expect(result.status).toBe(200);
  });

  it("answers 404 for a ring that does not exist", async () => {
    expect((await send([], { ring: "banana" })).status).toBe(404);
  });
});

describe("storing entries", () => {
  it("stores entries in order and works the score out from them", async () => {
    const entries = [hit("demo-match-1", "red", "head"), hit("demo-match-1", "blue", "legs"), hit("demo-match-1", "red", "hands")];
    const result = await send(entries);
    expect(result.status).toBe(200);
    expect(result.body.results).toEqual([{ status: "accepted" }, { status: "accepted" }, { status: "accepted" }]);

    const rows = await stored("demo-match-1");
    expect(rows.map((row) => row.id)).toEqual(entries.map((entry) => entry.id));
    expect(rows.map((row) => row.seq)).toEqual([1, 2, 3]);

    const match = result.body.snapshot.matches[0];
    const rules = result.body.snapshot.ruleSets[match.ruleSetId];
    expect(computeMatchState(rules, match.entries).score).toEqual({ red: 4, blue: 1 });
  });

  it("stores nothing twice when the same batch is sent again", async () => {
    const entries = [hit("demo-match-1", "red", "head"), hit("demo-match-1", "blue", "legs")];
    await send(entries);
    const again = await send(entries);
    expect(again.status).toBe(200);
    expect(again.body.results).toEqual([{ status: "duplicate" }, { status: "duplicate" }]);
    expect(await stored("demo-match-1")).toHaveLength(2);

    const match = again.body.snapshot.matches[0];
    const rules = again.body.snapshot.ruleSets[match.ruleSetId];
    expect(computeMatchState(rules, match.entries).score).toEqual({ red: 3, blue: 1 });
  });

  it("adds only the new entries when a resend also carries later ones", async () => {
    const first = [hit("demo-match-1", "red", "head"), hit("demo-match-1", "blue", "legs")];
    await send(first);
    const later = hit("demo-match-1", "blue", "neck");
    const result = await send([...first, later]);
    expect(result.body.results.map((verdict) => verdict.status)).toEqual(["duplicate", "duplicate", "accepted"]);
    const rows = await stored("demo-match-1");
    expect(rows.map((row) => row.id)).toEqual([...first, later].map((entry) => entry.id));
    expect(rows.map((row) => row.seq)).toEqual([1, 2, 3]);
  });

  it("treats the same id inside one batch as one entry", async () => {
    const entry = hit("demo-match-1", "red", "head");
    const result = await send([entry, entry]);
    expect(result.body.results.map((verdict) => verdict.status)).toEqual(["accepted", "duplicate"]);
    expect(await stored("demo-match-1")).toHaveLength(1);
  });

  it("marks the match as started on its first entry", async () => {
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).startedAt).toBeNull();
    await send([plain("demo-match-1", "clock_start")]);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).startedAt).not.toBeNull();
  });

  it("marks it not started again when its only entry is taken back before the clock ran", async () => {
    const mistake = hit("demo-match-1", "red", "head", { clockMs: 0 });
    await send([mistake]);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).startedAt).not.toBeNull();
    const undo = { id: id(), matchId: "demo-match-1", kind: "undo", undoesId: mistake.id, clockMs: 0, createdAt: SENT_AT };
    expect((await send([undo])).body.results).toEqual([{ status: "accepted" }]);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).startedAt).toBeNull();
    // So the fighter can still be called, which a started match refuses.
    const call = { id: id(), matchId: "demo-match-1", kind: "call_start", side: "blue", clockMs: 0, createdAt: SENT_AT };
    expect((await send([call])).body.results).toEqual([{ status: "accepted" }]);
  });

  it("keeps it started when the clock has run, whatever is taken back", async () => {
    const mistake = hit("demo-match-1", "red", "head");
    await send([plain("demo-match-1", "clock_start"), plain("demo-match-1", "clock_stop", 5_000), mistake]);
    const undo = { id: id(), matchId: "demo-match-1", kind: "undo", undoesId: mistake.id, clockMs: 5_000, createdAt: SENT_AT };
    await send([undo]);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).startedAt).not.toBeNull();
  });

  it("refuses an entry it cannot read without holding up the others", async () => {
    const good = hit("demo-match-1", "red", "head");
    const result = await send([{ nonsense: true }, { ...hit("demo-match-1", "red", "head"), side: "green" }, good]);
    expect(result.body.results.map((verdict) => verdict.status)).toEqual(["rejected", "rejected", "accepted"]);
    expect((await stored("demo-match-1")).map((row) => row.id)).toEqual([good.id]);
  });

  it("refuses a target the match's rule set does not have", async () => {
    const result = await send([hit("demo-match-1", "red", "elbow"), hit("demo-match-1", "red", "head")]);
    expect(result.body.results.map((verdict) => verdict.status)).toEqual(["rejected", "accepted"]);
  });

  it("refuses an entry for a match that is not on this ring", async () => {
    const result = await send([plain("no-such-match", "no_exchange")]);
    expect(result.body.results[0]).toMatchObject({ status: "rejected" });
  });
});

describe("when things happened", () => {
  it("works out the time from how long the entry waited, on the server's clock", async () => {
    const now = Date.UTC(2026, 5, 6, 12, 0, 0);
    // The device's own clock is decades out. Only the gap between making the
    // entry and sending it is used: here, 30 seconds.
    const deviceNow = 86_400_000;
    const entry = { ...plain("demo-match-1", "clock_start"), createdAt: deviceNow - 30_000 };
    await receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: deviceNow, entries: [entry], now });
    const [row] = await stored("demo-match-1");
    expect(row.occurredAt.getTime()).toBe(now - 30_000);
  });

  it("never places an entry in the future", async () => {
    const now = Date.UTC(2026, 5, 6, 12, 0, 0);
    const entry = { ...plain("demo-match-1", "clock_start"), createdAt: 9_000 };
    await receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: 1_000, entries: [entry], now });
    const [row] = await stored("demo-match-1");
    expect(row.occurredAt.getTime()).toBe(now);
  });

  it("keeps a clock that was started offline in step once the entries arrive", async () => {
    const now = Date.UTC(2026, 5, 6, 12, 0, 0);
    // Started 40 seconds ago at 0:00 on the clock, sent only now.
    const start = { ...plain("demo-match-1", "clock_start", 0), createdAt: SENT_AT - 40_000 };
    await receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: SENT_AT, entries: [start], now });
    const board = await loadBoardState(db, 1, now);
    expect(board?.current?.clock).toEqual({ running: true, elapsedMs: 0, anchorAt: now - 40_000 });
  });
});

describe("undo, penalties and results", () => {
  it("records an undo as a new row and leaves the original untouched", async () => {
    const first = hit("demo-match-1", "red", "head");
    await send([first]);
    const before = (await stored("demo-match-1"))[0];
    const undo = { id: id(), matchId: "demo-match-1", kind: "undo", undoesId: first.id, clockMs: 13_000, createdAt: SENT_AT };
    const result = await send([undo]);
    expect(result.body.results).toEqual([{ status: "accepted" }]);

    const rows = await stored("demo-match-1");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(before);
    expect(rows[1].kind).toBe("undo");

    const match = result.body.snapshot.matches[0];
    const state = computeMatchState(result.body.snapshot.ruleSets[match.ruleSetId], match.entries);
    expect(state.score).toEqual({ red: 0, blue: 0 });
    expect(state.log[0].voided).toBe(true);
  });

  it("refuses an undo with nothing to undo, and a second undo of the same entry", async () => {
    const first = hit("demo-match-1", "red", "head");
    const undo = () => ({ id: id(), matchId: "demo-match-1", kind: "undo", undoesId: first.id, clockMs: 0, createdAt: SENT_AT });
    expect((await send([{ ...undo(), undoesId: "nothing-here" }])).body.results[0].status).toBe("rejected");
    const result = await send([first, undo(), undo()]);
    expect(result.body.results.map((verdict) => verdict.status)).toEqual(["accepted", "accepted", "rejected"]);
  });

  it("keeps a penalty record for the fighter, with the step it reached", async () => {
    const penalty = () => ({ id: id(), matchId: "demo-match-1", kind: "penalty", side: "blue", typeId: "penalty", clockMs: 0, createdAt: SENT_AT });
    await send([penalty(), penalty()]);
    const rows = await db.penalty.findMany({ where: { matchId: "demo-match-1" }, orderBy: { createdAt: "asc" } });
    expect(rows.map((row) => [row.personId, row.step, row.label, row.points])).toEqual([
      ["demo-fighter-2", 1, "Warning", 0],
      ["demo-fighter-2", 2, "1 point", 1],
    ]);
  });

  it("confirms a result, stores it once and loads the next match", async () => {
    const result = await send([
      plain("demo-match-1", "clock_start", 0),
      hit("demo-match-1", "blue", "head"),
      hit("demo-match-1", "blue", "head"),
      hit("demo-match-1", "blue", "legs"),
      plain("demo-match-1", "clock_stop", 41_000),
      plain("demo-match-1", "result", 41_000),
    ]);
    expect(result.body.results.every((verdict) => verdict.status === "accepted")).toBe(true);

    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match).toMatchObject({ status: "finished", winner: "blue", endReason: "lead", redScore: 0, blueScore: 7 });
    expect(match.finishedAt).not.toBeNull();

    expect(result.body.snapshot.matches[0].id).toBe("demo-match-2");
    expect(result.body.snapshot.waitingCount).toBe(3);
    expect(result.body.snapshot.lastResult).toMatchObject({ winner: "blue", score: { red: 0, blue: 7 } });
  });

  it("refuses anything more for a match whose result is confirmed", async () => {
    await send([hit("demo-match-1", "red", "head"), plain("demo-match-1", "result")]);
    const late = await send([hit("demo-match-1", "blue", "head")]);
    expect(late.body.results[0]).toMatchObject({ status: "rejected" });
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match).toMatchObject({ winner: "red", redScore: 3, blueScore: 0 });
  });

  it("takes a whole offline spell in one go: the end of one match and the start of the next", async () => {
    const batch = [
      hit("demo-match-1", "red", "head"),
      plain("demo-match-1", "result"),
      plain("demo-match-2", "clock_start", 0),
      hit("demo-match-2", "blue", "legs"),
    ];
    const result = await send(batch);
    expect(result.body.results.every((verdict) => verdict.status === "accepted")).toBe(true);
    // Sending the whole spell again changes nothing.
    const again = await send(batch);
    expect(again.body.results.every((verdict) => verdict.status === "duplicate")).toBe(true);

    const snapshot = await loadRingSnapshot(db, 1);
    expect(snapshot?.matches[0].id).toBe("demo-match-2");
    const state = computeMatchState(snapshot!.ruleSets[snapshot!.matches[0].ruleSetId], snapshot!.matches[0].entries);
    expect(state.score).toEqual({ red: 0, blue: 1 });
    expect(await db.match.count({ where: { status: "finished" } })).toBe(1);
  });
});

describe("what the scoreboard is told", () => {
  it("shows who is up before the match starts", async () => {
    const board = await loadBoardState(db, 1);
    expect(board?.current).toMatchObject({ started: false, red: { name: "Aldous Venn" }, blue: { name: "Marit Solberg" } });
    expect(board?.onDeck).toMatchObject({ red: { name: "Tobias Achterberg" } });
    expect(board?.lastResult).toBeNull();
  });

  it("puts the last exchange in plain words and counts penalties and doubles", async () => {
    await send([
      hit("demo-match-1", "red", "head"),
      { id: id(), matchId: "demo-match-1", kind: "double", red: { targetId: "legs" }, blue: { targetId: "hands" }, clockMs: 0, createdAt: SENT_AT },
      { id: id(), matchId: "demo-match-1", kind: "penalty", side: "red", typeId: "penalty", clockMs: 0, createdAt: SENT_AT },
      hit("demo-match-1", "blue", "torso-cut"),
    ]);
    const board = await loadBoardState(db, 1);
    expect(board?.current).toMatchObject({
      started: true,
      score: { red: 3, blue: 1 },
      doubles: 1,
      lastExchange: "Blue: cut to the torso, 1 point",
    });
    expect(board?.current?.penalties.red).toEqual({ calls: 1, lastLabel: "Warning" });
  });

  it("says whether the ring's scorekeeper is connected", async () => {
    const now = Date.now();
    expect((await loadBoardState(db, 1, now))?.scorekeeperConnected).toBe(true);
    expect((await loadBoardState(db, 1, now + 60_000))?.scorekeeperConnected).toBe(false);
  });

  it("shows the ring number for a few seconds after a device claims the ring", async () => {
    const now = Date.now();
    expect((await loadBoardState(db, 1, now))?.splashUntil).toBeGreaterThan(now);
    expect((await loadBoardState(db, 1, now + 60_000))?.splashUntil).toBeNull();
  });
});
