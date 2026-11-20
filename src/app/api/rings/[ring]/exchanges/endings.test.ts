// Through the receiving address: matches that end by forfeit or because a
// fighter cannot continue, the medical hold, and the rule that nobody can be
// in a live match on two rings at once.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { ReceiveResponse } from "@/lib/ring-types";
import { closeDb, type Db } from "@/lib/server/db";
import { addMatch, loadDeskData, reopenMatch, updateSettings } from "@/lib/server/desk";
import { receiveEntries } from "@/lib/server/receive";
import { liveClash, loadBoardState, loadRingSnapshot } from "@/lib/server/ring-state";
import { freshEvent, ringDevice } from "@/test/helpers";
import { POST } from "./route";

let db: Db;
let cookies: Record<number, string>;
let counter = 0;
const id = () => `end-entry-${String(++counter).padStart(4, "0")}`;
const SENT_AT = 7_000_000;

async function send(ring: number, entries: object[]): Promise<ReceiveResponse> {
  const request = new Request(`http://scores.test/api/rings/${ring}/exchanges`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "scores.test", cookie: cookies[ring] },
    body: JSON.stringify({ sentAt: SENT_AT, entries }),
  });
  const response = await POST(request, { params: Promise.resolve({ ring: String(ring) }) });
  expect(response.status).toBe(200);
  return response.json();
}

const entry = (matchId: string, kind: string, extra: object = {}) => ({ id: id(), matchId, kind, clockMs: 0, createdAt: SENT_AT, ...extra });
// A final call made long enough ago to have run out (the bundled rule set
// gives a fighter 60 seconds to appear).
const calledOut = (matchId: string, side: "red" | "blue") => ({ ...entry(matchId, "call_start", { side }), createdAt: SENT_AT - 61_000 });

beforeEach(async () => {
  db = await freshEvent();
  await updateSettings(db, { ringCount: 2 });
  cookies = { 1: (await ringDevice(db, 1)).cookie, 2: (await ringDevice(db, 2)).cookie };
});

afterAll(async () => {
  await closeDb();
});

describe("forfeit", () => {
  it("ends the match as a win for the opponent before it has started", async () => {
    const result = await send(1, [calledOut("demo-match-1", "red"), entry("demo-match-1", "result", { ending: "forfeit", side: "red" })]);
    expect(result.results).toEqual([{ status: "accepted" }, { status: "accepted" }]);
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match).toMatchObject({
      status: "finished",
      winner: "blue",
      endReason: "forfeit",
      endSide: "red",
      redScore: 0,
      blueScore: 0,
      startedAt: null,
    });
    expect(result.snapshot.matches[0].id).toBe("demo-match-2");
  });

  it("tells the scoreboard in plain words", async () => {
    await send(1, [calledOut("demo-match-1", "red"), entry("demo-match-1", "result", { ending: "forfeit", side: "red" })]);
    const board = await loadBoardState(db, 1);
    expect(board?.lastResult?.text).toBe("Marit Solberg (Blue) won by forfeit");
  });

  it("refuses a forfeit that does not say which fighter was missing", async () => {
    const result = await send(1, [entry("demo-match-1", "result", { ending: "forfeit" })]);
    expect(result.results[0]).toMatchObject({ status: "rejected" });
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).status).toBe("queued");
  });
});

describe("a fighter cannot continue", () => {
  it("stores how the match ended, who it applies to and the referee's decision", async () => {
    await send(1, [
      entry("demo-match-1", "clock_start"),
      entry("demo-match-1", "hit", { side: "red", targetId: "head", clockMs: 9_000 }),
      entry("demo-match-1", "hold_start", { clockMs: 15_000 }),
      entry("demo-match-1", "result", { ending: "couldNotContinue", side: "red", winner: "blue", clockMs: 15_000 }),
    ]);
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match).toMatchObject({ status: "finished", winner: "blue", endReason: "couldNotContinue", endSide: "red", redScore: 3, blueScore: 0 });
  });

  it("needs the referee's decision under the bundled rule set", async () => {
    const result = await send(1, [entry("demo-match-1", "result", { ending: "couldNotContinue", side: "red" })]);
    expect(result.results[0]).toMatchObject({ status: "rejected" });
  });

  it("keeps the private note on the match and never sends it to a screen", async () => {
    const note = "Left wrist, seen by the medic";
    await send(1, [entry("demo-match-1", "result", { ending: "couldNotContinue", side: "red", winner: "draw", note })]);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).endNote).toBe(note);

    const stored = await db.exchange.findMany({ where: { matchId: "demo-match-1" } });
    expect(JSON.stringify(stored)).not.toContain("wrist");
    const board = await loadBoardState(db, 1);
    expect(JSON.stringify(board)).not.toContain("wrist");
    expect(board?.lastResult?.text).toBe("Match ended: Aldous Venn (Red) could not continue. The match is a draw");
    expect(JSON.stringify(await loadRingSnapshot(db, 1))).not.toContain("wrist");
    // The organiser, and only the organiser, can read it.
    expect(JSON.stringify(await loadDeskData(db, "desk"))).toContain("wrist");
  });
});

describe("adjusting the clock", () => {
  it("is stored as its own entry and shown on the scoreboard for a few seconds", async () => {
    await send(1, [
      entry("demo-match-1", "clock_start"),
      entry("demo-match-1", "clock_stop", { clockMs: 60_000 }),
      entry("demo-match-1", "clock_set", { fromMs: 60_000, clockMs: 48_000, reason: "Referee asked for 12 seconds back" }),
    ]);
    const stored = await db.exchange.findMany({ where: { matchId: "demo-match-1" }, orderBy: { seq: "asc" } });
    expect(stored.map((row) => row.kind)).toEqual(["clock_start", "clock_stop", "clock_set"]);
    expect(JSON.parse(stored[2].data)).toMatchObject({ fromMs: 60_000, clockMs: 48_000, reason: "Referee asked for 12 seconds back" });
    expect(stored[2].deviceId).not.toBeNull();

    const at = stored[2].occurredAt.getTime();
    const board = await loadBoardState(db, 1, at + 1_000);
    expect(board?.current?.clock).toMatchObject({ running: false, elapsedMs: 48_000 });
    // The scoreboard counts down, so 48 seconds gone of 120 reads 1:12.
    expect(board?.current?.clockNotice?.text).toBe("Clock set to 1:12");
    expect((await loadBoardState(db, 1, at + 60_000))?.current?.clockNotice).toBeNull();
  });

  it("can be undone by the scorekeeper, and the undo is refused once it is done", async () => {
    const adjustment = entry("demo-match-1", "clock_set", { fromMs: 60_000, clockMs: 48_000 });
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "clock_stop", { clockMs: 60_000 }), adjustment]);
    const undo = () => entry("demo-match-1", "undo", { undoesId: adjustment.id, clockMs: 48_000 });
    expect((await send(1, [undo()])).results).toEqual([{ status: "accepted" }]);
    expect((await loadBoardState(db, 1))?.current?.clock.elapsedMs).toBe(60_000);
    expect((await send(1, [undo()])).results[0]).toMatchObject({ status: "rejected" });
  });

  it("carries a match on after time ran out, until the result is confirmed", async () => {
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "clock_stop", { clockMs: 120_000 })]);
    expect((await loadBoardState(db, 1))?.current?.finishText).toMatch(/Time is up/);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).status).toBe("queued");

    await send(1, [entry("demo-match-1", "clock_set", { fromMs: 120_000, clockMs: 110_000 })]);
    const board = await loadBoardState(db, 1);
    expect(board?.current?.finishText).toBeNull();
    expect(board?.current?.clock.elapsedMs).toBe(110_000);
  });
});

describe("reopening a confirmed result", () => {
  beforeEach(async () => {
    await send(1, [
      entry("demo-match-1", "clock_start"),
      entry("demo-match-1", "hit", { side: "red", categoryId: "low", clockMs: 30_000 }),
      entry("demo-match-1", "clock_stop", { clockMs: 120_000 }),
      entry("demo-match-1", "result", { clockMs: 120_000 }),
    ]);
  });

  it("cannot be done from a scorekeeper device", async () => {
    const result = await send(1, [entry("demo-match-1", "reopen")]);
    expect(result.results[0]).toMatchObject({ status: "rejected" });
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).status).toBe("finished");
  });

  it("shows the winner on the scoreboard, then clears when the organiser reopens the match", async () => {
    let board = await loadBoardState(db, 1);
    expect(board?.lastResult).toMatchObject({ matchId: "demo-match-1", winner: "red", reason: "time", score: { red: 1, blue: 0 } });
    expect(board?.current?.id).toBe("demo-match-2");

    await reopenMatch(db, "demo-match-1");
    board = await loadBoardState(db, 1);
    expect(board?.lastResult).toBeNull();
    expect(board?.current).toMatchObject({ id: "demo-match-1", score: { red: 1, blue: 0 }, started: true });
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match).toMatchObject({ status: "queued", winner: null, endReason: null, finishedAt: null });
  });

  it("keeps the earlier result in the record and lets the match be scored and confirmed again", async () => {
    await reopenMatch(db, "demo-match-1");
    const kinds = (await db.exchange.findMany({ where: { matchId: "demo-match-1" }, orderBy: { seq: "asc" } })).map((row) => row.kind);
    expect(kinds).toEqual(["clock_start", "hit", "clock_stop", "result", "reopen"]);

    const again = await send(1, [
      entry("demo-match-1", "clock_set", { fromMs: 120_000, clockMs: 110_000 }),
      entry("demo-match-1", "hit", { side: "blue", categoryId: "high", clockMs: 110_000 }),
      entry("demo-match-1", "result", { clockMs: 110_000 }),
    ]);
    expect(again.results.every((verdict) => verdict.status === "accepted")).toBe(true);
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match).toMatchObject({ status: "finished", winner: "blue", redScore: 1, blueScore: 3, endReason: "endedEarly" });
  });

  it("refuses to reopen a match that has no confirmed result", async () => {
    await expect(reopenMatch(db, "demo-match-2")).rejects.toThrow(/no confirmed result/);
  });
});

describe("medical hold", () => {
  it("shows on the scoreboard as paused, with the clock stopped, and can be lifted", async () => {
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "hold_start", { clockMs: 30_000 })]);
    let board = await loadBoardState(db, 1);
    expect(board?.current).toMatchObject({ onHold: true, clock: { running: false, elapsedMs: 30_000 } });

    await send(1, [entry("demo-match-1", "hold_end", { clockMs: 30_000 })]);
    board = await loadBoardState(db, 1);
    expect(board?.current?.onHold).toBe(false);
  });
});

describe("one person, one live match", () => {
  // Ring 2 gets a match with Aldous Venn, who is also first up on ring 1.
  beforeEach(async () => {
    await addMatch(db, { ringNumber: 2, eventId: "demo-division", redFighterId: "demo-fighter-1", blueFighterId: "demo-fighter-5" });
  });

  const ringTwoMatch = async () => (await db.match.findFirstOrThrow({ where: { ring: { number: 2 } } })).id;

  it("lets a match start when both fighters are free", async () => {
    const result = await send(2, [entry(await ringTwoMatch(), "clock_start")]);
    expect(result.results).toEqual([{ status: "accepted" }]);
  });

  it("refuses to start a match while one of its fighters is in a live match on another ring", async () => {
    await send(1, [entry("demo-match-1", "clock_start")]);
    const matchId = await ringTwoMatch();
    const result = await send(2, [entry(matchId, "clock_start"), entry(matchId, "hit", { side: "red", categoryId: "high" })]);
    expect(result.results.map((verdict) => verdict.status)).toEqual(["rejected", "rejected"]);
    expect(result.results[0]).toMatchObject({ reason: expect.stringContaining("Aldous Venn is in a match on ring 1 that has not finished") });
    expect(await db.exchange.count({ where: { matchId } })).toBe(0);
    expect((await db.match.findUniqueOrThrow({ where: { id: matchId } })).startedAt).toBeNull();
  });

  it("warns the scorekeeper before they try", async () => {
    await send(1, [entry("demo-match-1", "clock_start")]);
    const snapshot = await loadRingSnapshot(db, 2);
    expect(snapshot?.matches[0].busy).toEqual({ side: "red", name: "Aldous Venn", ringNumber: 1 });
    expect((await loadRingSnapshot(db, 1))?.matches.every((match) => !match.busy)).toBe(true);
  });

  it("lets the match start once the other one has a confirmed result", async () => {
    await send(1, [entry("demo-match-1", "clock_start"), entry("demo-match-1", "result")]);
    const matchId = await ringTwoMatch();
    expect(await liveClash(db, matchId)).toBeNull();
    expect((await send(2, [entry(matchId, "clock_start")])).results).toEqual([{ status: "accepted" }]);
  });

  it("does not count a match that is only waiting as live", async () => {
    // Aldous Venn is first in ring 1's list, but that match has not started.
    expect(await liveClash(db, await ringTwoMatch())).toBeNull();
  });

  it("still keeps entries that waited through a dropped connection, and flags the clash on the desk", async () => {
    await send(1, [entry("demo-match-1", "clock_start")]);
    const matchId = await ringTwoMatch();
    const now = Date.UTC(2026, 5, 6, 12, 0, 0);
    // Made five minutes before they could be sent: the fight has happened.
    const waited = { ...entry(matchId, "clock_start"), createdAt: SENT_AT - 5 * 60_000 };
    const verdicts = await receiveEntries(db, { ringNumber: 2, deviceId: null, sentAt: SENT_AT, entries: [waited], now });
    expect(verdicts).toEqual([{ status: "accepted" }]);
    const desk = await loadDeskData(db, "desk");
    expect(desk.liveClashes).toHaveLength(1);
    expect(desk.liveClashes[0]).toMatch(/Aldous Venn is in a match that has started and not finished on rings 1 and 2/);
  });
});
