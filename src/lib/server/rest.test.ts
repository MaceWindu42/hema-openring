// Rest between a person's fights, against a real data file with the made-up
// tournament as a new event loads it (5 minutes' rest):
//
//   Ring 1  demo-match-1  Aldous Venn    against Marit Solberg
//   Ring 2  demo-match-5  Marit Solberg  against Freya Lindqvist
//           demo-match-6  Noor Haddad    against Beatrix Thorne
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildRingView } from "@/lib/ring-view";
import { freshDemo } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { loadDeskData, putMatchOnNow, updateSettings } from "./desk";
import { forgetPublicBody, loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;
let counter = 0;
const T = Date.UTC(2026, 10, 21, 10, 0, 0);
const MINUTE = 60_000;

const send = (ringNumber: number, matchId: string, kinds: object[], at: number) =>
  receiveEntries(db, {
    ringNumber,
    deviceId: null,
    sentAt: 5_000,
    entries: kinds.map((item) => ({ id: `rest-entry-${String(++counter).padStart(5, "0")}`, matchId, clockMs: 0, createdAt: 5_000, ...item })),
    now: at,
  });

// Ring 1's first match, fought and confirmed at T.
async function fightRingOne(): Promise<void> {
  await send(1, "demo-match-1", [{ kind: "clock_start" }], T - 2 * MINUTE);
  const verdicts = await send(1, "demo-match-1", [{ kind: "hit", side: "red", categoryId: "high", clockMs: 3_000 }, { kind: "clock_stop", clockMs: 5_000 }, { kind: "result", clockMs: 5_000 }], T);
  expect(verdicts.filter((verdict) => verdict.status !== "accepted")).toEqual([]);
}

beforeEach(async () => {
  db = await freshDemo();
  // Gear at the ring is tested on its own.
  await db.event.updateMany({ data: { gearAtRing: "none" } });
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

describe("rest time", () => {
  it("is 5 minutes for a new event, and can be changed or switched off on the desk", async () => {
    expect((await loadDeskData(db, "desk")).tournament.restSeconds).toBe(300);
    await updateSettings(db, { restSeconds: 0 });
    expect((await loadDeskData(db, "desk")).tournament.restSeconds).toBe(0);
    await expect(updateSettings(db, { restSeconds: -5 })).rejects.toThrow(/0 \(off\)/);
  });

  it("passes over a match whose fighter has just fought, and says until when", async () => {
    await fightRingOne();
    const board = await loadBoardState(db, 2, T + MINUTE);
    expect(board?.current?.id).toBe("demo-match-6");
    expect(board?.waitingFor).toBe("Waiting for Marit Solberg, resting between fights");

    const snapshot = await loadRingSnapshot(db, 2, T + MINUTE);
    expect(snapshot?.matches[0]).toMatchObject({ id: "demo-match-5", rest: { side: "red", name: "Marit Solberg", until: T + 5 * MINUTE } });
    // The scorekeeper works it out the same way, on its own clock.
    const view = buildRingView(snapshot, [], 0, { now: T + MINUTE });
    expect(view.current?.match.id).toBe("demo-match-6");
    expect(view.resting.map((item) => [item.match.id, item.rest.until])).toEqual([["demo-match-5", T + 5 * MINUTE]]);
    expect(view.onDeck?.id).toBe("demo-match-7");

    const desk = await loadDeskData(db, "desk", T + MINUTE);
    const row = desk.rings[1].matches.find((match) => match.id === "demo-match-5");
    expect(row).toMatchObject({ waitingFor: "Waiting for Marit Solberg, resting between fights", restingUntil: T + 5 * MINUTE, canPutOnNow: true });

    const state = await loadPublicState(db, T + MINUTE);
    expect(state?.rings[1].waiting.find((match) => match.id === "demo-match-5")?.waitingFor).toBe("Waiting for Marit Solberg, resting between fights");
  });

  it("brings the match back by itself when the rest is over, on the server and on a scorekeeper with no connection", async () => {
    await fightRingOne();
    const snapshot = await loadRingSnapshot(db, 2, T + MINUTE);
    expect(buildRingView(snapshot, [], 0, { now: T + 5 * MINUTE, offline: true }).current?.match.id).toBe("demo-match-5");
    expect((await loadBoardState(db, 2, T + 5 * MINUTE))?.current?.id).toBe("demo-match-5");
  });

  it("is never a reason to refuse a match: a scorekeeper that starts it anyway is accepted", async () => {
    await fightRingOne();
    const verdicts = await send(2, "demo-match-5", [{ kind: "clock_start" }], T + MINUTE);
    expect(verdicts.map((verdict) => verdict.status)).toEqual(["accepted"]);
    expect((await loadBoardState(db, 2, T + MINUTE))?.current?.id).toBe("demo-match-5");
  });

  it("does not hold up a match the organiser puts on now", async () => {
    await fightRingOne();
    const message = await putMatchOnNow(db, "demo-match-5");
    expect(message).toMatch(/Marit Solberg against Freya Lindqvist is next on ring 2/);
    expect((await loadBoardState(db, 2, T + MINUTE))?.current?.id).toBe("demo-match-5");
    const snapshot = await loadRingSnapshot(db, 2, T + MINUTE);
    expect(snapshot?.matches[0]).toMatchObject({ id: "demo-match-5", rest: null });
  });

  it("puts a match first among those waiting on its ring", async () => {
    await putMatchOnNow(db, "demo-match-7");
    const snapshot = await loadRingSnapshot(db, 2, T);
    expect(snapshot?.matches.map((match) => match.id)).toEqual(["demo-match-7", "demo-match-5", "demo-match-6", "demo-match-8"]);
  });

  it("counts only matches that were fought: a forfeit before the start gives nobody rest", async () => {
    await send(1, "demo-match-1", [{ kind: "result", ending: "forfeit", side: "blue" }], T);
    expect((await loadBoardState(db, 2, T + MINUTE))?.current?.id).toBe("demo-match-5");
  });

  it("holds nothing when switched off", async () => {
    await updateSettings(db, { restSeconds: 0 });
    await fightRingOne();
    expect((await loadBoardState(db, 2, T + MINUTE))?.current?.id).toBe("demo-match-5");
  });
});
