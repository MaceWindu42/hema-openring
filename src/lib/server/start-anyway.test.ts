// Start anyway: a ring's scorekeeper starts a match before a fighter's rest
// is over. Against a real data file with the made-up tournament as a new
// event loads it (5 minutes' rest):
//
//   Ring 1  demo-match-1  Aldous Venn    against Marit Solberg
//   Ring 2  demo-match-5  Marit Solberg  against Freya Lindqvist
//           demo-match-6  Noor Haddad    against Beatrix Thorne
//
// Once ring 1's match is fought, Marit Solberg rests, so ring 2 passes over
// demo-match-5 and offers demo-match-6.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/rings/[ring]/start-anyway/route";
import { restingText } from "@/lib/queue";
import type { RingSnapshot } from "@/lib/ring-types";
import { buildRingView } from "@/lib/ring-view";
import { freshDemo, ringDevice } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { loadDeskData, putMatchOnNow } from "./desk";
import { forgetPublicBody } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;
let counter = 0;
const MINUTE = 60_000;

const send = (ringNumber: number, matchId: string, kinds: object[], at: number) =>
  receiveEntries(db, {
    ringNumber,
    deviceId: null,
    sentAt: 5_000,
    entries: kinds.map((item) => ({ id: `anyway-entry-${String(++counter).padStart(5, "0")}`, matchId, clockMs: 0, createdAt: 5_000, ...item })),
    now: at,
  });

// Ring 1's first match, fought and confirmed at "at".
async function fightRingOne(at: number): Promise<void> {
  await send(1, "demo-match-1", [{ kind: "clock_start" }], at - 2 * MINUTE);
  const verdicts = await send(1, "demo-match-1", [{ kind: "hit", side: "red", categoryId: "high", clockMs: 3_000 }, { kind: "clock_stop", clockMs: 5_000 }, { kind: "result", clockMs: 5_000 }], at);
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

describe("Start anyway at the ring", () => {
  // 10:00 UTC on 21 November 2026: 2:00 am in Reno.
  const T = Date.UTC(2026, 10, 21, 10, 0, 0);

  it("refuses a match on another ring", async () => {
    await fightRingOne(T);
    await expect(putMatchOnNow(db, "demo-match-5", { ringNumber: 1 }, T + MINUTE)).rejects.toMatchObject({ status: 403, message: expect.stringMatching(/on ring 2/) });
    // Nothing changed: ring 2 still passes over it.
    expect((await loadBoardState(db, 2, T + MINUTE))?.current?.id).toBe("demo-match-6");
  });

  it("refuses a match nobody in which is resting", async () => {
    await expect(putMatchOnNow(db, "demo-match-5", { ringNumber: 2 }, T)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Nobody in Marit Solberg against Freya Lindqvist is resting/) });
    await fightRingOne(T);
    await expect(putMatchOnNow(db, "demo-match-6", { ringNumber: 2 }, T + MINUTE)).rejects.toMatchObject({ status: 409 });
    // Once the rest is over, it is not needed either.
    await expect(putMatchOnNow(db, "demo-match-5", { ringNumber: 2 }, T + 6 * MINUTE)).rejects.toMatchObject({ status: 409 });
    expect(await db.match.count({ where: { restWaived: true } })).toBe(0);
  });

  it("lets the ring start its own match whose fighter is resting, and the queue then offers it", async () => {
    await fightRingOne(T);
    const before = await loadRingSnapshot(db, 2, T + MINUTE);
    expect(buildRingView(before, [], 0, { now: T + MINUTE }).current?.match.id).toBe("demo-match-6");

    const message = await putMatchOnNow(db, "demo-match-5", { ringNumber: 2 }, T + MINUTE);
    expect(message).toBe("Marit Solberg against Freya Lindqvist can start now, before the rest is over.");

    const after = await loadRingSnapshot(db, 2, T + MINUTE);
    expect(after?.matches[0]).toMatchObject({ id: "demo-match-5", rest: null });
    const view = buildRingView(after, [], 0, { now: T + MINUTE });
    expect(view.current?.match.id).toBe("demo-match-5");
    expect(view.resting).toEqual([]);
    expect((await loadBoardState(db, 2, T + MINUTE))?.current?.id).toBe("demo-match-5");
    // A second tap finds nobody resting any more.
    await expect(putMatchOnNow(db, "demo-match-5", { ringNumber: 2 }, T + MINUTE)).rejects.toMatchObject({ status: 409 });
  });

  it("tells the desk in plain words, and the desk's own Put on now does not", async () => {
    // Now, not on 21 November: Recent activity shows the newest few, and
    // the made-up tournament's check-ins are from now.
    const now = Date.now();
    await fightRingOne(now - MINUTE);
    await putMatchOnNow(db, "demo-match-5", { ringNumber: 2 }, now);
    const desk = await loadDeskData(db, "desk", now);
    expect(desk.activity[0]).toEqual({ at: now, kind: "restWaived", text: "Ring 2 started Marit Solberg against Freya Lindqvist before the rest was over" });

    await db.match.update({ where: { id: "demo-match-5" }, data: { restWaived: false, restWaivedRing: null, restWaivedAt: null } });
    await putMatchOnNow(db, "demo-match-5");
    expect((await loadDeskData(db, "desk", now)).activity.some((item) => item.kind === "restWaived")).toBe(false);
  });
});

describe("Start anyway through the ring's own address", () => {
  const post = (ringNumber: number, cookie: string, matchId: string) =>
    POST(
      new Request(`http://scores.test/api/rings/${ringNumber}/start-anyway`, {
        method: "POST",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ matchId }),
      }),
      { params: Promise.resolve({ ring: String(ringNumber) }) },
    );

  it("is only for the screen set as that ring's scorekeeper, and only for that ring's matches", async () => {
    await fightRingOne(Date.now());
    const one = await ringDevice(db, 1);
    const two = await ringDevice(db, 2);

    // Ring 1's screen, asking as ring 2: refused by its claim.
    const asOther = await post(2, one.cookie, "demo-match-5");
    expect(asOther.status).toBe(403);
    expect((await asOther.json()).error).toMatch(/not set as the scorekeeper for ring 2/);
    // Ring 1's screen, for ring 2's match through its own ring: refused.
    const otherMatch = await post(1, one.cookie, "demo-match-5");
    expect(otherMatch.status).toBe(403);
    expect((await otherMatch.json()).error).toMatch(/only ring 2's scorekeeper/);
    // No screen at all.
    expect((await post(2, "", "demo-match-5")).status).toBe(401);

    // Ring 2's own screen: done, and its new picture offers the match.
    const done = await post(2, two.cookie, "demo-match-5");
    expect(done.status).toBe(200);
    const body = (await done.json()) as { message: string; snapshot: RingSnapshot };
    expect(body.message).toMatch(/can start now, before the rest is over/);
    expect(buildRingView(body.snapshot, [], 0).current?.match.id).toBe("demo-match-5");
  });
});

describe("resting until, at a ring station on UTC for an event in Reno", () => {
  const T = Date.UTC(2026, 10, 21, 10, 0, 0);

  it("is written in the event's time zone and on its clock, from the ring's picture", async () => {
    await db.tournament.update({ where: { id: "main" }, data: { timeZone: "America/Los_Angeles" } });
    await fightRingOne(T);
    const snapshot = await loadRingSnapshot(db, 2, T + MINUTE);
    expect(snapshot?.clock).toEqual({ zone: "America/Los_Angeles", hour24: false });
    expect(snapshot?.restSeconds).toBe(300);
    const view = buildRingView(snapshot, [], 0, { now: T + MINUTE });
    // The rest ends at 10:05 UTC, which is 2:05 am in Reno.
    expect(restingText(view.resting[0].rest, 0, snapshot?.clock)).toBe("Marit Solberg is resting until 2:05 am");

    await db.tournament.update({ where: { id: "main" }, data: { hour24: true } });
    const again = await loadRingSnapshot(db, 2, T + MINUTE);
    expect(restingText(view.resting[0].rest, 0, again?.clock)).toBe("Marit Solberg is resting until 02:05");
  });
});
