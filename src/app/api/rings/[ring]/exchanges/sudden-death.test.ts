// Through the receiving address: sudden death in a match that needs a
// winner, sent from a ring like any other entry.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { ReceiveResponse } from "@/lib/ring-types";
import { closeDb, type Db } from "@/lib/server/db";
import { loadPublicState } from "@/lib/server/public-state";
import { loadBoardState, loadRingSnapshot } from "@/lib/server/ring-state";
import type { PublicState } from "@/lib/public-types";
import { freshEvent, ringDevice } from "@/test/helpers";
import { POST } from "./route";

let db: Db;
let cookie: string;
let counter = 0;
const id = () => `sd-entry-${String(++counter).padStart(4, "0")}`;
const SENT_AT = 7_000_000;

async function send(entries: object[]): Promise<ReceiveResponse> {
  const request = new Request("http://scores.test/api/rings/1/exchanges", {
    method: "POST",
    headers: { "content-type": "application/json", host: "scores.test", cookie },
    body: JSON.stringify({ sentAt: SENT_AT, entries }),
  });
  const response = await POST(request, { params: Promise.resolve({ ring: "1" }) });
  expect(response.status).toBe(200);
  return response.json();
}

const entry = (kind: string, extra: object = {}, matchId = "demo-match-1") => ({ id: id(), matchId, kind, clockMs: 0, createdAt: SENT_AT, ...extra });
// Level at 1 each when the bundled rule set's 120 seconds run out.
const levelAtTime = () => [
  entry("clock_start"),
  entry("hit", { side: "red", categoryId: "low", clockMs: 10_000 }),
  entry("hit", { side: "blue", categoryId: "low", clockMs: 20_000 }),
  entry("clock_stop", { clockMs: 120_000 }),
];

beforeEach(async () => {
  db = await freshEvent();
  cookie = (await ringDevice(db, 1)).cookie;
  // The first match on ring 1 stands in for a semi-final. Its division has
  // no bracket made, so nothing follows from its result.
  await db.match.update({ where: { id: "demo-match-1" }, data: { stage: "bracket", round: 4, slot: 0 } });
});

afterAll(async () => {
  await closeDb();
});

describe("sudden death in a bracket match", () => {
  it("is started by its entry, and an entry sent twice counts once", async () => {
    await send(levelAtTime());
    const start = entry("sudden_death_start", { clockMs: 120_000 });
    const first = await send([start]);
    expect(first.results).toEqual([{ status: "accepted" }]);
    // The same entry again, as a device resends its queue after a dropped
    // connection.
    const again = await send([start, start]);
    expect(again.results).toEqual([{ status: "duplicate" }, { status: "duplicate" }]);
    expect(await db.exchange.count({ where: { matchId: "demo-match-1", kind: "sudden_death_start" } })).toBe(1);

    const board = await loadBoardState(db, 1);
    expect(board?.current).toMatchObject({ id: "demo-match-1", phase: "suddenDeath", timeLimitMs: null, suddenDeathFromMs: 120_000, finishText: null });
    const state = (await loadPublicState(db)) as PublicState;
    expect(state.rings[0].current).toMatchObject({ phase: "suddenDeath", suddenDeathFromMs: 120_000 });
    const snapshot = await loadRingSnapshot(db, 1);
    expect(snapshot?.matches[0]).toMatchObject({ needsWinner: true, suddenDeathOnly: false });
  });

  it("is won by the first clean hit, and confirmed the usual way", async () => {
    await send([
      ...levelAtTime(),
      entry("sudden_death_start", { clockMs: 120_000 }),
      entry("clock_start", { clockMs: 120_000 }),
      entry("double", { higher: "red", clockMs: 124_000 }),
      entry("hit", { side: "red", categoryId: "high", afterblow: { higher: "red" }, clockMs: 128_000 }),
      entry("hit", { side: "blue", categoryId: "low", clockMs: 131_000 }),
      entry("clock_stop", { clockMs: 131_000 }),
    ]);
    expect((await loadBoardState(db, 1))?.current?.finishText).toBe("Marit Solberg (Blue) wins in sudden death");
    expect((await send([entry("result", { clockMs: 131_000 })])).results).toEqual([{ status: "accepted" }]);
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match).toMatchObject({ status: "finished", winner: "blue", endReason: "suddenDeath", redScore: 1, blueScore: 2 });
  });

  it("is refused before time has run out", async () => {
    const result = await send([entry("clock_start"), entry("clock_stop", { clockMs: 30_000 }), entry("sudden_death_start", { clockMs: 30_000 })]);
    expect(result.results[2]).toMatchObject({ status: "rejected", reason: expect.stringMatching(/time has run out/) });
  });

  it("is refused for a match that may end level", async () => {
    await db.match.update({ where: { id: "demo-match-1" }, data: { stage: null, round: null, slot: null } });
    const result = await send([...levelAtTime(), entry("sudden_death_start", { clockMs: 120_000 })]);
    expect(result.results[4]).toMatchObject({ status: "rejected", reason: expect.stringMatching(/may end level/) });
  });

  it("can be taken back with an undo", async () => {
    const start = entry("sudden_death_start", { clockMs: 120_000 });
    await send([...levelAtTime(), start]);
    expect((await send([entry("undo", { undoesId: start.id, clockMs: 120_000 })])).results).toEqual([{ status: "accepted" }]);
    expect((await loadBoardState(db, 1))?.current).toMatchObject({ phase: "regular", suddenDeathFromMs: null, timeLimitMs: 120_000 });
  });

  it("only takes the referee's decision once sudden death has run its course", async () => {
    await send([...levelAtTime(), entry("sudden_death_start", { clockMs: 120_000 })]);
    const result = await send([entry("result", { ending: "refereeDecision", winner: "red", clockMs: 120_000 })]);
    expect(result.results[0]).toMatchObject({ status: "rejected", reason: expect.stringMatching(/run its course/) });
  });
});

describe("a tie-break made a sudden death match", () => {
  it("starts in sudden death before anything else, and is won by the first clean hit", async () => {
    await db.match.update({ where: { id: "demo-match-1" }, data: { stage: "tiebreak", round: null, slot: null, suddenDeath: true } });
    expect((await loadRingSnapshot(db, 1))?.matches[0]).toMatchObject({ needsWinner: true, suddenDeathOnly: true });
    const result = await send([entry("sudden_death_start"), entry("clock_start"), entry("hit", { side: "red", categoryId: "low", clockMs: 6_000 }), entry("result", { clockMs: 6_000 })]);
    expect(result.results.every((verdict) => verdict.status === "accepted")).toBe(true);
    expect(await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).toMatchObject({ winner: "red", endReason: "suddenDeath", redScore: 1, blueScore: 0 });
  });
});
