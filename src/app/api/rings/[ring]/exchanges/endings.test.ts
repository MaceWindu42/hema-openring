// Through the receiving address: matches that end by forfeit or because a
// fighter cannot continue, the medical hold, and the rule that nobody can be
// in a live match on two rings at once.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { ReceiveResponse } from "@/lib/ring-types";
import { closeDb, type Db } from "@/lib/server/db";
import { addMatch, loadDeskData, updateSettings } from "@/lib/server/desk";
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
    const result = await send(1, [entry("demo-match-1", "result", { ending: "forfeit", side: "red" })]);
    expect(result.results).toEqual([{ status: "accepted" }]);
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
    await send(1, [entry("demo-match-1", "result", { ending: "forfeit", side: "red" })]);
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
      entry("demo-match-1", "hit", { side: "red", scoreId: "head", clockMs: 9_000 }),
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
    expect(JSON.stringify(await loadDeskData(db, "desk"))).not.toContain("wrist");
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
    const result = await send(2, [entry(matchId, "clock_start"), entry(matchId, "hit", { side: "red", scoreId: "head" })]);
    expect(result.results.map((verdict) => verdict.status)).toEqual(["rejected", "rejected"]);
    expect(result.results[0]).toMatchObject({ reason: expect.stringContaining("Aldous Venn is in a match on ring 1 that has not finished") });
    expect(await db.exchange.count({ where: { matchId } })).toBe(0);
    expect((await db.match.findUniqueOrThrow({ where: { id: matchId } })).startedAt).toBeNull();
  });

  it("warns the scorekeeper before they try", async () => {
    await send(1, [entry("demo-match-1", "clock_start")]);
    const snapshot = await loadRingSnapshot(db, 2);
    expect(snapshot?.blockedReason).toMatch(/Aldous Venn is in a match on ring 1/);
    expect((await loadRingSnapshot(db, 1))?.blockedReason).toBeNull();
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
