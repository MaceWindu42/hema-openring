// Several rings at once, against a real (temporary) data file with the whole
// made-up tournament loaded:
//
//   Ring 1  demo-match-1  Aldous Venn    against Marit Solberg
//           demo-match-2  Tobias Achterberg against Ines Carvalho
//           demo-match-3  Rowan Pike     against Kaveh Darzi
//           demo-match-4  Linnea Storm   against Oscar Whitlow
//   Ring 2  demo-match-5  Marit Solberg  against Freya Lindqvist
//           demo-match-6  Noor Haddad    against Beatrix Thorne
//           demo-match-7  Ines Carvalho  against Yuki Tanabe
//           demo-match-8  Linnea Storm   against Freya Lindqvist
//   Ring 3  demo-match-9  Kaveh Darzi    against Oscar Whitlow
//           demo-match-10 Aldous Venn    against Tobias Achterberg
//           demo-match-11 Rowan Pike     against Linnea Storm
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { EntryVerdict } from "@/lib/ring-types";
import { buildRingView } from "@/lib/ring-view";
import { freshThreeRings, ringDevice } from "@/test/helpers";
import { deviceFromToken, requireRingDevice } from "./auth";
import { closeDb, getDb, type Db } from "./db";
import { addMatch, loadDeskData, moveMatch, removeDevice, shiftMatch, updateSettings } from "./desk";
import { claimRole, ringsOf } from "./devices";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;
let counter = 0;
const NOW = Date.UTC(2026, 10, 21, 10, 0, 0);

const entry = (matchId: string, kind: string, extra: object = {}) => ({
  id: `rings-entry-${String(++counter).padStart(5, "0")}`,
  matchId,
  kind,
  clockMs: 0,
  ...extra,
});

// Sends entries as a connected scorekeeper would, made "agoMs" before they
// arrive. "at" is the server's time when they arrive.
async function send(ringNumber: number, entries: object[], options: { at?: number; agoMs?: number } = {}): Promise<EntryVerdict[]> {
  const at = options.at ?? NOW;
  const sentAt = 9_000_000;
  return receiveEntries(db, {
    ringNumber,
    deviceId: null,
    sentAt,
    entries: entries.map((item) => ({ createdAt: sentAt - (options.agoMs ?? 0), ...item })),
    now: at,
  });
}

const start = (ringNumber: number, matchId: string, at = NOW) => send(ringNumber, [entry(matchId, "clock_start")], { at });
const finish = (ringNumber: number, matchId: string, at = NOW) => send(ringNumber, [entry(matchId, "result")], { at });
const statuses = (verdicts: EntryVerdict[]) => verdicts.map((verdict) => verdict.status);
const reason = (verdicts: EntryVerdict[]) => (verdicts[0].status === "rejected" ? verdicts[0].reason : "");

// Everyone who is in a live match, with how many live matches they are in.
async function liveCounts(): Promise<Map<string, number>> {
  const live = await db.match.findMany({ where: { status: "queued", startedAt: { not: null } }, include: { red: true, blue: true } });
  const counts = new Map<string, number>();
  for (const match of live) {
    for (const name of [match.red.name, match.blue.name]) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

const currentId = async (ringNumber: number) => (await loadBoardState(db, ringNumber, NOW))?.current?.id ?? null;

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

describe("three rings at once", () => {
  it("gives each ring its own list and its own match", async () => {
    expect(await currentId(1)).toBe("demo-match-1");
    expect(await currentId(2)).toBe("demo-match-5");
    expect(await currentId(3)).toBe("demo-match-9");
    const snapshots = await Promise.all([1, 2, 3].map((number) => loadRingSnapshot(db, number)));
    expect(snapshots.map((snapshot) => snapshot?.waitingCount)).toEqual([4, 4, 3]);
    expect(snapshots[1]?.matches.map((match) => match.id)).toEqual(["demo-match-5", "demo-match-6", "demo-match-7", "demo-match-8"]);
  });

  it("scores three matches side by side without one touching another", async () => {
    await start(1, "demo-match-1");
    await start(2, "demo-match-6");
    await start(3, "demo-match-9");
    await send(1, [entry("demo-match-1", "hit", { side: "red", categoryId: "high", clockMs: 5_000 })]);
    await send(2, [entry("demo-match-6", "hit", { side: "blue", categoryId: "low", clockMs: 6_000 })]);
    await send(3, [
      entry("demo-match-9", "hit", { side: "red", categoryId: "low", clockMs: 7_000 }),
      entry("demo-match-9", "hit", { side: "blue", categoryId: "high", clockMs: 9_000 }),
    ]);
    const boards = await Promise.all([1, 2, 3].map((number) => loadBoardState(db, number, NOW)));
    expect(boards.map((board) => [board?.current?.id, board?.current?.score])).toEqual([
      ["demo-match-1", { red: 3, blue: 0 }],
      ["demo-match-6", { red: 0, blue: 1 }],
      ["demo-match-9", { red: 1, blue: 3 }],
    ]);
  });

  it("will not take an entry for a match that belongs to another ring", async () => {
    const verdicts = await start(2, "demo-match-1");
    expect(statuses(verdicts)).toEqual(["rejected"]);
    expect(reason(verdicts)).toMatch(/on ring 1 now, not this ring/);
    expect(await db.exchange.count()).toBe(0);
  });

  it("moves each ring on to its own next match when a result is confirmed", async () => {
    await start(1, "demo-match-1");
    await start(3, "demo-match-9");
    await finish(3, "demo-match-9");
    // Ring 3's next listed match needs Aldous Venn, who is still on ring 1.
    expect(await currentId(3)).toBe("demo-match-11");
    expect(await currentId(1)).toBe("demo-match-1");
    const three = await loadBoardState(db, 3, NOW);
    expect(three?.lastResult?.matchId).toBe("demo-match-9");
    expect(three?.waitingFor).toBe("Waiting for Aldous Venn, fighting on ring 1");
  });
});

describe("one person, one live match, across three rings", () => {
  it("refuses to start a match on a second and a third ring while the fighter is live on the first", async () => {
    // Put Linnea Storm first on all three rings.
    for (const matchId of ["demo-match-4", "demo-match-8", "demo-match-11"]) {
      for (let step = 0; step < 3; step++) await shiftMatch(db, matchId, "up").catch(() => undefined);
    }
    expect([await currentId(1), await currentId(2), await currentId(3)]).toEqual(["demo-match-4", "demo-match-8", "demo-match-11"]);

    expect(statuses(await start(2, "demo-match-8"))).toEqual(["accepted"]);
    const onRingOne = await start(1, "demo-match-4");
    const onRingThree = await start(3, "demo-match-11");
    expect(statuses(onRingOne)).toEqual(["rejected"]);
    expect(statuses(onRingThree)).toEqual(["rejected"]);
    expect(reason(onRingOne)).toMatch(/Linnea Storm is in a match on ring 2 that has not finished/);
    expect(reason(onRingThree)).toMatch(/Linnea Storm is in a match on ring 2 that has not finished/);
    expect((await liveCounts()).get("Linnea Storm")).toBe(1);

    // Both other rings pass over her match and offer their next one.
    expect([await currentId(1), await currentId(3)]).toEqual(["demo-match-1", "demo-match-9"]);
  });

  it("lets only one of two rings start when both want the same fighter", async () => {
    // Marit Solberg is first on ring 1 and first on ring 2.
    expect(statuses(await start(2, "demo-match-5"))).toEqual(["accepted"]);
    expect(statuses(await start(1, "demo-match-1"))).toEqual(["rejected"]);
    expect((await liveCounts()).get("Marit Solberg")).toBe(1);
  });

  it("never has anyone in two live matches while all three rings are fighting", async () => {
    // Every ring keeps starting whatever it is offered and finishing it,
    // one ring after another, until nothing is left.
    let safety = 0;
    for (;;) {
      let progressed = false;
      for (const ringNumber of [1, 2, 3]) {
        const board = await loadBoardState(db, ringNumber, NOW);
        const current = board?.current;
        if (!current) continue;
        if (!current.started) {
          expect(statuses(await start(ringNumber, current.id))).toEqual(["accepted"]);
        } else {
          expect(statuses(await finish(ringNumber, current.id))).toEqual(["accepted"]);
        }
        progressed = true;
        for (const [name, count] of await liveCounts()) expect(`${name}: ${count}`).toBe(`${name}: 1`);
      }
      if (!progressed) break;
      if (++safety > 200) throw new Error("The rings never finished.");
    }
    expect(await db.match.count({ where: { status: "finished" } })).toBe(11);
    expect(await db.match.count({ where: { status: "queued" } })).toBe(0);
  });

  it("frees the fighter for the other rings as soon as the result is confirmed", async () => {
    await start(1, "demo-match-1");
    expect(statuses(await start(2, "demo-match-5"))).toEqual(["rejected"]);
    await finish(1, "demo-match-1");
    expect(statuses(await start(2, "demo-match-5"))).toEqual(["accepted"]);
  });

  it("still keeps a fight that was scored through a dropped connection, and flags it on the desk", async () => {
    await start(1, "demo-match-1");
    // Ring 2 was offline and started Marit Solberg's match five minutes ago.
    const verdicts = await send(2, [entry("demo-match-5", "clock_start")], { agoMs: 5 * 60_000 });
    expect(statuses(verdicts)).toEqual(["accepted"]);
    const desk = await loadDeskData(db, "desk");
    expect(desk.liveClashes).toHaveLength(1);
    expect(desk.liveClashes[0]).toMatch(/Marit Solberg is in a match that has started and not finished on rings 1 and 2/);
  });
});

describe("skipped because busy", () => {
  beforeEach(async () => {
    // Marit Solberg starts on ring 1. Ring 2's first match needs her.
    await start(1, "demo-match-1");
  });

  it("tells the scorekeeper who they are waiting for, in plain words", async () => {
    const snapshot = await loadRingSnapshot(db, 2);
    expect(snapshot?.matches[0]).toMatchObject({ id: "demo-match-5", busy: { side: "red", name: "Marit Solberg", ringNumber: 1 } });
    const view = buildRingView(snapshot, [], 0);
    expect(view.skipped.map((item) => item.match.id)).toEqual(["demo-match-5"]);
  });

  it("offers the next match in that ring's list that can start now", async () => {
    const view = buildRingView(await loadRingSnapshot(db, 2), [], 0);
    expect(view.current?.match.id).toBe("demo-match-6");
    expect(await currentId(2)).toBe("demo-match-6");
    const board = await loadBoardState(db, 2, NOW);
    expect(board?.waitingFor).toBe("Waiting for Marit Solberg, fighting on ring 1");
    // The offered match can really be started.
    expect(statuses(await start(2, "demo-match-6"))).toEqual(["accepted"]);
  });

  it("keeps the skipped match in its place", async () => {
    const snapshot = await loadRingSnapshot(db, 2);
    expect(snapshot?.matches.map((match) => match.id)).toEqual(["demo-match-5", "demo-match-6", "demo-match-7", "demo-match-8"]);
    const desk = await loadDeskData(db, "desk");
    const ringTwo = desk.rings[1].matches;
    expect(ringTwo.map((match) => match.status)).toEqual(["waiting", "next", "waiting", "waiting"]);
    expect(ringTwo[0].waitingFor).toBe("Waiting for Marit Solberg, fighting on ring 1");
    expect(ringTwo[1].waitingFor).toBeNull();
  });

  it("brings the skipped match back as soon as both fighters are free", async () => {
    expect(await currentId(2)).toBe("demo-match-6");
    await finish(1, "demo-match-1");
    expect(await currentId(2)).toBe("demo-match-5");
    const view = buildRingView(await loadRingSnapshot(db, 2), [], 0);
    expect(view.current?.match.id).toBe("demo-match-5");
    expect(view.skipped).toEqual([]);
  });

  it("finishes the offered match first if it was started, then goes back to the skipped one", async () => {
    await start(2, "demo-match-6");
    await finish(1, "demo-match-1");
    // Marit Solberg is free, but ring 2 is in the middle of a match.
    expect(await currentId(2)).toBe("demo-match-6");
    await finish(2, "demo-match-6");
    expect(await currentId(2)).toBe("demo-match-5");
  });

  it("skips two in a row when both need busy fighters", async () => {
    // Ring 2's second match needs Noor Haddad. Put her in a live match on
    // ring 3, so ring 2's first two matches both have to wait.
    await addMatch(db, { ringNumber: 3, eventId: "demo-division-2", redFighterId: "demo-fighter-10", blueFighterId: "demo-fighter-8" });
    const extra = await db.match.findFirstOrThrow({ where: { redFighterId: "demo-fighter-10", ring: { number: 3 } } });
    for (let step = 0; step < 3; step++) await shiftMatch(db, extra.id, "up").catch(() => undefined);
    expect(statuses(await start(3, extra.id))).toEqual(["accepted"]);

    expect(await currentId(2)).toBe("demo-match-7");
    const view = buildRingView(await loadRingSnapshot(db, 2), [], 0);
    expect(view.skipped.map((item) => [item.match.id, item.busy.name, item.busy.ringNumber])).toEqual([
      ["demo-match-5", "Marit Solberg", 1],
      ["demo-match-6", "Noor Haddad", 3],
    ]);
    expect(view.current?.match.id).toBe("demo-match-7");
  });

  it("says so when nothing on the ring can start", async () => {
    // Leave ring 2 with only the match that needs Marit Solberg.
    for (const matchId of ["demo-match-6", "demo-match-7", "demo-match-8"]) await moveMatch(db, matchId, 3);
    const board = await loadBoardState(db, 2, NOW);
    expect(board?.current).toBeNull();
    expect(board?.waitingFor).toBe("Waiting for Marit Solberg, fighting on ring 1");
    const view = buildRingView(await loadRingSnapshot(db, 2), [], 0);
    expect(view.current).toBeNull();
    expect(view.skipped).toHaveLength(1);
    const desk = await loadDeskData(db, "desk");
    expect(desk.rings[1].status).toMatchObject({ onNow: null, next: null, waiting: 1 });
  });
});

describe("the final call", () => {
  const call = (side: "red" | "blue", options: { at?: number; agoMs?: number } = {}) =>
    send(1, [entry("demo-match-1", "call_start", { side })], options);
  const forfeit = (side: "red" | "blue", at: number) => send(1, [entry("demo-match-1", "result", { ending: "forfeit", side })], { at });

  it("starts for a fighter who is not busy elsewhere, and every screen sees it", async () => {
    expect(statuses(await call("blue"))).toEqual(["accepted"]);
    const board = await loadBoardState(db, 1, NOW);
    // The bundled rule set gives a fighter 60 seconds to appear.
    expect(board?.current?.call).toEqual({ side: "blue", name: "Marit Solberg", startedAt: NOW, endsAt: NOW + 60_000 });
    const view = buildRingView(await loadRingSnapshot(db, 1), [], 0);
    expect(view.current?.state.call).toMatchObject({ side: "blue", at: NOW });
    const desk = await loadDeskData(db, "desk");
    expect(desk.rings[0].matches[0].call).toBe("Final call for Marit Solberg");
  });

  it("does not make the match live, so the other fighter is not held on other rings", async () => {
    await call("blue");
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match.startedAt).toBeNull();
    expect(match.status).toBe("queued");
    // Aldous Venn, waiting at ring 1, is not "in a live match".
    expect((await liveCounts()).size).toBe(0);
    expect((await loadBoardState(db, 1, NOW))?.current?.started).toBe(false);
  });

  it("survives a reload: it is read back from the match record", async () => {
    await call("red");
    await closeDb();
    db = await getDb();
    const board = await loadBoardState(db, 1, NOW + 15_000);
    expect(board?.current?.call).toMatchObject({ side: "red", name: "Aldous Venn", endsAt: NOW + 60_000 });
  });

  it("can be cancelled when the fighter arrives, and the match then starts as usual", async () => {
    await call("blue");
    expect(statuses(await send(1, [entry("demo-match-1", "call_end")], { at: NOW + 20_000 }))).toEqual(["accepted"]);
    expect((await loadBoardState(db, 1, NOW + 20_000))?.current?.call).toBeNull();
    expect(statuses(await start(1, "demo-match-1", NOW + 25_000))).toEqual(["accepted"]);
    expect((await loadBoardState(db, 1, NOW + 25_000))?.current).toMatchObject({ started: true, call: null });
  });

  it("is never automatic: when it runs out the match is still undecided", async () => {
    await call("blue");
    const later = NOW + 10 * 60_000;
    const board = await loadBoardState(db, 1, later);
    expect(board?.current?.id).toBe("demo-match-1");
    expect(board?.current?.call?.endsAt).toBeLessThan(later);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).status).toBe("queued");
    expect(await db.match.count({ where: { status: "finished" } })).toBe(0);
  });

  it("refuses the forfeit before the call has run out", async () => {
    await call("blue");
    const early = await forfeit("blue", NOW + 30_000);
    expect(statuses(early)).toEqual(["rejected"]);
    expect(reason(early)).toBe("The final call for Marit Solberg has not run out yet.");
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } })).status).toBe("queued");
  });

  it("refuses a forfeit with no call at all, or with the call out for the other fighter", async () => {
    const none = await forfeit("blue", NOW);
    expect(reason(none)).toMatch(/Make the final call for Marit Solberg first/);
    await call("red");
    const wrong = await forfeit("blue", NOW + 61_000);
    expect(reason(wrong)).toMatch(/Make the final call for Marit Solberg first/);
  });

  it("gives the opponent the win when the scorekeeper confirms after the call has run out", async () => {
    await call("blue");
    expect(statuses(await forfeit("blue", NOW + 60_000))).toEqual(["accepted"]);
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" } });
    expect(match).toMatchObject({ status: "finished", winner: "red", endReason: "forfeit", endSide: "blue", startedAt: null });
    expect((await loadBoardState(db, 1, NOW + 60_000))?.lastResult?.text).toBe("Aldous Venn (Red) won by forfeit");
    expect(await currentId(1)).toBe("demo-match-2");
  });

  it("does not start for a fighter who is in a live match on another ring", async () => {
    // Marit Solberg is fighting on ring 2.
    await start(2, "demo-match-5");
    const verdicts = await call("blue");
    expect(statuses(verdicts)).toEqual(["rejected"]);
    expect(reason(verdicts)).toMatch(/^Marit Solberg is fighting on ring 2, so no call was made\./);
    expect(await db.exchange.count({ where: { matchId: "demo-match-1" } })).toBe(0);
    // The scorekeeper is offered the next match instead.
    const view = buildRingView(await loadRingSnapshot(db, 1), [], 0);
    expect(view.skipped[0]).toMatchObject({ busy: { name: "Marit Solberg", ringNumber: 2 } });
    expect(view.current?.match.id).toBe("demo-match-2");
  });

  it("can still be made for the other fighter of that match", async () => {
    await start(2, "demo-match-5");
    expect(statuses(await call("red"))).toEqual(["accepted"]);
  });

  it("never lets a fighter lose by forfeit while they are fighting on another ring", async () => {
    await call("blue");
    // Before the call runs out she starts her match on ring 2.
    await start(2, "demo-match-5", NOW + 10_000);
    const verdicts = await forfeit("blue", NOW + 70_000);
    expect(statuses(verdicts)).toEqual(["rejected"]);
    expect(reason(verdicts)).toBe("Marit Solberg is fighting on ring 2, so this match cannot be given as a forfeit.");
  });

  it("cannot be made once the match has started", async () => {
    await start(1, "demo-match-1");
    const verdicts = await call("blue");
    expect(statuses(verdicts)).toEqual(["rejected"]);
    expect(reason(verdicts)).toMatch(/already started/);
  });

  it("is not counted twice when the same entry is sent again", async () => {
    const same = entry("demo-match-1", "call_start", { side: "blue" });
    expect(statuses(await send(1, [same]))).toEqual(["accepted"]);
    expect(statuses(await send(1, [same], { at: NOW + 5_000 }))).toEqual(["duplicate"]);
    expect((await loadBoardState(db, 1, NOW + 5_000))?.current?.call?.startedAt).toBe(NOW);
  });

  it("keeps a forfeit that was confirmed while the ring was offline", async () => {
    // Both entries waited on the device, so they record what happened.
    const verdicts = await send(1, [entry("demo-match-1", "call_start", { side: "blue" }), entry("demo-match-1", "result", { ending: "forfeit", side: "blue" })], {
      agoMs: 3 * 60_000,
    });
    expect(statuses(verdicts)).toEqual(["accepted", "accepted"]);
  });
});

describe("moving and reordering matches from the desk", () => {
  const order = async (ringNumber: number) => (await loadDeskData(db, "desk")).rings[ringNumber - 1].matches.map((match) => match.id);

  it("moves a waiting match up and down its ring's list", async () => {
    await shiftMatch(db, "demo-match-3", "up");
    expect(await order(1)).toEqual(["demo-match-1", "demo-match-3", "demo-match-2", "demo-match-4"]);
    await shiftMatch(db, "demo-match-3", "down");
    await shiftMatch(db, "demo-match-3", "down");
    expect(await order(1)).toEqual(["demo-match-1", "demo-match-2", "demo-match-4", "demo-match-3"]);
  });

  it("says so at the top and the bottom of the list", async () => {
    await expect(shiftMatch(db, "demo-match-1", "up")).rejects.toThrow(/already the first one waiting/);
    await expect(shiftMatch(db, "demo-match-4", "down")).rejects.toThrow(/already the last one waiting/);
  });

  it("changes which match the ring will start next", async () => {
    await shiftMatch(db, "demo-match-2", "up");
    expect(await currentId(1)).toBe("demo-match-2");
  });

  it("moves a waiting match to the end of another ring's list", async () => {
    await moveMatch(db, "demo-match-2", 3);
    expect(await order(1)).toEqual(["demo-match-1", "demo-match-3", "demo-match-4"]);
    expect(await order(3)).toEqual(["demo-match-9", "demo-match-10", "demo-match-11", "demo-match-2"]);
    const snapshot = await loadRingSnapshot(db, 3);
    expect(snapshot?.matches.map((match) => match.id)).toContain("demo-match-2");
  });

  it("will not move a match that is on now, up, down or to another ring", async () => {
    await start(1, "demo-match-1");
    await expect(moveMatch(db, "demo-match-1", 2)).rejects.toThrow(/on now, so it cannot be moved/);
    await expect(shiftMatch(db, "demo-match-1", "down")).rejects.toThrow(/on now, so it cannot be moved/);
    expect(await order(1)).toEqual(["demo-match-1", "demo-match-2", "demo-match-3", "demo-match-4"]);
    const first = (await loadDeskData(db, "desk")).rings[0].matches[0];
    expect(first).toMatchObject({ status: "on now", canMove: false, canMoveUp: false, canMoveDown: false });
  });

  it("moves waiting matches past one that is on now without disturbing it", async () => {
    await start(1, "demo-match-1");
    const rows = (await loadDeskData(db, "desk")).rings[0].matches;
    // The first waiting match cannot go above the match that is on.
    expect(rows[1]).toMatchObject({ id: "demo-match-2", canMove: true, canMoveUp: false, canMoveDown: true });
    await expect(shiftMatch(db, "demo-match-2", "up")).rejects.toThrow(/already the first one waiting/);
  });

  it("will not move a match while a final call is out for it", async () => {
    await send(1, [entry("demo-match-1", "call_start", { side: "blue" })]);
    await expect(moveMatch(db, "demo-match-1", 2)).rejects.toThrow(/final call is out/);
    await send(1, [entry("demo-match-1", "call_end")]);
    await moveMatch(db, "demo-match-1", 2);
    expect(await order(2)).toContain("demo-match-1");
  });

  it("will not move a finished match, or to a ring that does not exist, or to the ring it is on", async () => {
    await start(1, "demo-match-1");
    await finish(1, "demo-match-1");
    await expect(moveMatch(db, "demo-match-1", 2)).rejects.toThrow(/finished/);
    await expect(moveMatch(db, "demo-match-2", 7)).rejects.toThrow(/no ring with that number/);
    await expect(moveMatch(db, "demo-match-2", 1)).rejects.toThrow(/already on ring 1/);
  });

  it("tells a connected scorekeeper when a match has been moved away", async () => {
    await moveMatch(db, "demo-match-1", 2);
    const verdicts = await start(1, "demo-match-1");
    expect(statuses(verdicts)).toEqual(["rejected"]);
    expect(reason(verdicts)).toBe("That match is on ring 2 now, not this ring.");
  });

  it("does not throw away a fight that was scored offline while the desk moved the match", async () => {
    await moveMatch(db, "demo-match-2", 3);
    // Ring 1 was offline and fought the match ten minutes ago.
    const verdicts = await send(
      1,
      [entry("demo-match-2", "clock_start"), entry("demo-match-2", "hit", { side: "red", categoryId: "high", clockMs: 4_000 }), entry("demo-match-2", "result", { clockMs: 9_000 })],
      { agoMs: 10 * 60_000 },
    );
    expect(statuses(verdicts)).toEqual(["accepted", "accepted", "accepted"]);
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-2" }, include: { ring: true } });
    expect(match).toMatchObject({ status: "finished", winner: "red", redScore: 3, blueScore: 0 });
    expect(match.ring.number).toBe(1);
  });

  it("shows each ring's status row: screens, the match on now and how many are waiting", async () => {
    await ringDevice(db, 1);
    await ringDevice(db, 2);
    await ringDevice(db, 2);
    await start(1, "demo-match-1");
    // A second after the match started, so its clock is not out of time.
    const desk = await loadDeskData(db, "desk", NOW + 1000);
    expect(desk.rings.map((ring) => ring.status)).toEqual([
      { screens: 1, connectedScreens: 1, onNow: "Aldous Venn against Marit Solberg", next: null, waiting: 3, state: null },
      { screens: 2, connectedScreens: 2, onNow: null, next: "Noor Haddad against Beatrix Thorne", waiting: 4, state: null },
      { screens: 0, connectedScreens: 0, onNow: null, next: "Kaveh Darzi against Oscar Whitlow", waiting: 3, state: null },
    ]);
    expect(desk.ringClashes).toEqual([2]);
    // A minute later nothing has been heard from any of them.
    const later = await loadDeskData(db, "desk", Date.now() + 60_000);
    expect(later.rings.map((ring) => ring.status.connectedScreens)).toEqual([0, 0, 0]);
  });

  it("saves how long each overview page stays up, within sensible limits", async () => {
    expect((await loadDeskData(db, "desk")).tournament.overviewPageSeconds).toBe(12);
    await updateSettings(db, { overviewPageSeconds: 20 });
    expect((await loadDeskData(db, "desk")).tournament.overviewPageSeconds).toBe(20);
    await expect(updateSettings(db, { overviewPageSeconds: 2 })).rejects.toThrow(/5 to 120 seconds/);
    await expect(updateSettings(db, { overviewPageSeconds: 500 })).rejects.toThrow(/5 to 120 seconds/);
  });
});

describe("which screen may score which ring", () => {
  const request = (cookie: string) => new Request("http://scores.test/api/rings/1/score", { headers: { cookie } });

  it("lets a ring's own screen score it and no other ring", async () => {
    const one = await ringDevice(db, 1);
    await expect(requireRingDevice(request(one.cookie), 1)).resolves.toMatchObject({ id: one.id });
    await expect(requireRingDevice(request(one.cookie), 2)).rejects.toThrow(/not set as the scorekeeper for ring 2/);
    await expect(requireRingDevice(request(one.cookie), 3)).rejects.toThrow(/not set as the scorekeeper for ring 3/);
  });

  it("gives three screens three rings, each with its own claim", async () => {
    const screens = [await ringDevice(db, 1), await ringDevice(db, 2), await ringDevice(db, 3)];
    for (const [index, screen] of screens.entries()) {
      for (const ringNumber of [1, 2, 3]) {
        const allowed = requireRingDevice(request(screen.cookie), ringNumber);
        if (ringNumber === index + 1) await expect(allowed).resolves.toBeTruthy();
        else await expect(allowed).rejects.toThrow(/not set as the scorekeeper/);
      }
    }
    const desk = await loadDeskData(db, "desk");
    expect(desk.devices.map((device) => device.ringNumbers).sort()).toEqual([[1], [2], [3]]);
    expect(desk.ringClashes).toEqual([]);
  });

  it("replaces a screen's ring when it picks another at start-up", async () => {
    const screen = await ringDevice(db, 1);
    const device = await db.device.findUniqueOrThrow({ where: { id: screen.id } });
    await claimRole(db, device, { role: "ring", ringNumber: 3 });
    expect(await ringsOf(db, screen.id)).toEqual([3]);
    await expect(requireRingDevice(request(screen.cookie), 1)).rejects.toThrow(/not set as the scorekeeper for ring 1/);
    await expect(requireRingDevice(request(screen.cookie), 3)).resolves.toBeTruthy();
  });

  it("lets one computer score several rings in several windows when asked to keep the others", async () => {
    const screen = await ringDevice(db, 1);
    let device = await db.device.findUniqueOrThrow({ where: { id: screen.id } });
    device = await claimRole(db, device, { role: "ring", ringNumber: 2, keepOthers: true });
    device = await claimRole(db, device, { role: "ring", ringNumber: 3, keepOthers: true });
    expect(await ringsOf(db, screen.id)).toEqual([1, 2, 3]);
    for (const ringNumber of [1, 2, 3]) await expect(requireRingDevice(request(screen.cookie), ringNumber)).resolves.toBeTruthy();
    // It goes back to the ring it claimed last when it restarts.
    expect(device.ringNumber).toBe(3);
    const desk = await loadDeskData(db, "desk");
    expect(desk.devices[0].ringNumbers).toEqual([1, 2, 3]);
  });

  it("drops every ring when a screen becomes an overview screen, or is removed", async () => {
    const screen = await ringDevice(db, 2);
    const device = await db.device.findUniqueOrThrow({ where: { id: screen.id } });
    await claimRole(db, device, { role: "overview" });
    expect(await ringsOf(db, screen.id)).toEqual([]);
    await expect(requireRingDevice(request(screen.cookie), 2)).rejects.toThrow(/not set as the scorekeeper/);
    const other = await ringDevice(db, 2);
    await removeDevice(db, other.id);
    expect(await db.deviceRing.count()).toBe(0);
  });

  it("says a ring is connected only while its own scorekeeper is heard from", async () => {
    const one = await ringDevice(db, 1);
    await ringDevice(db, 2);
    const now = Date.now();
    // Ring 3 has no screen at all.
    expect((await loadBoardState(db, 3, now))?.scorekeeperConnected).toBeNull();
    // A minute on, only ring 1's scorekeeper has been in touch.
    await db.deviceRing.updateMany({ where: { deviceId: one.id }, data: { lastSeenAt: new Date(now + 60_000) } });
    expect((await loadBoardState(db, 1, now + 61_000))?.scorekeeperConnected).toBe(true);
    expect((await loadBoardState(db, 2, now + 61_000))?.scorekeeperConnected).toBe(false);
  });

  it("notes that a ring's scorekeeper is alive when it asks for its ring", async () => {
    const one = await ringDevice(db, 1);
    await db.deviceRing.updateMany({ where: { deviceId: one.id }, data: { lastSeenAt: new Date(Date.now() - 60_000) } });
    expect((await loadBoardState(db, 1))?.scorekeeperConnected).toBe(false);
    await requireRingDevice(request(one.cookie), 1);
    expect((await loadBoardState(db, 1))?.scorekeeperConnected).toBe(true);
  });

  it("signs every screen out of every ring when the event code changes", async () => {
    const one = await ringDevice(db, 1);
    await updateSettings(db, { eventCode: "NEWCODE7" });
    await expect(requireRingDevice(request(one.cookie), 1)).rejects.toThrow(/needs the event code/);
    expect(await deviceFromToken(decodeURIComponent(one.cookie.split("=")[1]))).toBeNull();
    expect((await loadBoardState(db, 1))?.scorekeeperConnected).toBeNull();
  });
});

describe("on deck, on the ring's scoreboard", () => {
  const names = (pair: { red: { name: string }; blue: { name: string } } | null | undefined) => (pair ? `${pair.red.name} against ${pair.blue.name}` : null);

  it("names the next pair while a match is on, and how many are still listed", async () => {
    await start(1, "demo-match-1");
    const board = await loadBoardState(db, 1, NOW);
    expect(board?.current).toMatchObject({ id: "demo-match-1", started: true });
    expect(names(board?.onDeck)).toBe("Tobias Achterberg against Ines Carvalho");
    expect(board?.onDeck).toMatchObject({ division: "Try-it longsword", stage: null });
    expect(board?.queued).toBe(3);
  });

  it("is one step further ahead between matches, as before", async () => {
    const board = await loadBoardState(db, 1, NOW);
    expect(board?.current).toMatchObject({ id: "demo-match-1", started: false });
    expect(names(board?.onDeck)).toBe("Tobias Achterberg against Ines Carvalho");
  });

  it("does not name a pair that is being passed over because a fighter is busy on another ring", async () => {
    // Ines Carvalho is fighting on ring 2, so ring 1's next match (which
    // needs her) is passed over and the one after is on deck.
    await start(2, "demo-match-7");
    await start(1, "demo-match-1");
    const board = await loadBoardState(db, 1, NOW);
    expect(names(board?.onDeck)).toBe("Rowan Pike against Kaveh Darzi");
    expect(board?.queued).toBe(3);
    // Once she is free the pair is on deck again, in its own place.
    await finish(2, "demo-match-7");
    expect(names((await loadBoardState(db, 1, NOW))?.onDeck)).toBe("Tobias Achterberg against Ines Carvalho");
  });

  it("has nobody on deck when every other match is waiting for a busy fighter, and says matches are still listed", async () => {
    await db.match.deleteMany({ where: { id: { in: ["demo-match-3", "demo-match-4"] } } });
    await start(2, "demo-match-7");
    await start(1, "demo-match-1");
    const board = await loadBoardState(db, 1, NOW);
    expect(board?.onDeck).toBeNull();
    expect(board?.queued).toBe(1);
  });

  it("has nobody on deck and nothing listed when the queue is empty", async () => {
    await db.match.deleteMany({ where: { id: { in: ["demo-match-2", "demo-match-3", "demo-match-4"] } } });
    await start(1, "demo-match-1");
    let board = await loadBoardState(db, 1, NOW);
    expect(board?.onDeck).toBeNull();
    expect(board?.queued).toBe(0);
    await finish(1, "demo-match-1");
    board = await loadBoardState(db, 1, NOW);
    expect(board).toMatchObject({ current: null, onDeck: null, queued: 0 });
  });

  it("sends the scoreboard nothing private about the pair on deck", async () => {
    await start(1, "demo-match-1");
    const board = await loadBoardState(db, 1, NOW);
    expect(Object.keys(board?.onDeck ?? {}).sort()).toEqual(["blue", "division", "look", "red", "stage"]);
    // The division's corners (the event's red and blue) and its own logo.
    expect(board?.onDeck?.look).toEqual({ red: { name: "Red", colour: "#c8102e" }, blue: { name: "Blue", colour: "#1d5fd6" }, logo: expect.stringMatching(/^\/api\/logos\/[0-9a-f]{32}$/) });
    expect(Object.keys(board?.onDeck?.red ?? {}).sort()).toEqual(["club", "name"]);
  });

  it("gives the scorekeeper the same pair on deck, and the one after that", async () => {
    await start(2, "demo-match-7");
    await start(1, "demo-match-1");
    const view = buildRingView(await loadRingSnapshot(db, 1, NOW), [], 0);
    expect(names(view.onDeck)).toBe("Rowan Pike against Kaveh Darzi");
    expect(names(view.afterThat)).toBe("Linnea Storm against Oscar Whitlow");
    expect(names((await loadBoardState(db, 1, NOW))?.onDeck)).toBe(names(view.onDeck));
  });
});
