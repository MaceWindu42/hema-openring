// Gear checked again at the ring, against a real data file with the made-up
// tournament as a new event loads it. Its women's division checks the gear
// sticker at the ring:
//
//   Ring 2  demo-match-5  Marit Solberg (Black)  against Freya Lindqvist (White)
//           demo-match-6  Noor Haddad            against Beatrix Thorne
//           demo-match-7  Ines Carvalho          against Yuki Tanabe
//           demo-match-8  Linnea Storm           against Freya Lindqvist
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { gearSideState } from "@/lib/gear-at-ring";
import { buildRingView, gearStates } from "@/lib/ring-view";
import { pickCurrent } from "@/lib/queue";
import type { WireEntry } from "@/lib/ring-types";
import { freshDemo } from "@/test/helpers";
import { loadCheckIn, loadGearHolds, setCheckedIn, setGear } from "./check-in";
import { closeDb, type Db } from "./db";
import { loadDeskData, updateSettings } from "./desk";
import { loadDivisionView, setDivisionCheckIn } from "./divisions";
import { forgetPublicBody, loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;
let counter = 0;
const T = Date.UTC(2026, 10, 28, 10, 0, 0);
const WOMENS = "demo-division-2";
const MARIT = "demo-fighter-2";
const FREYA = "demo-fighter-9";

const entry = (matchId: string, item: object, createdAt = T) => ({
  id: `gear-entry-${String(++counter).padStart(5, "0")}`,
  matchId,
  clockMs: 0,
  createdAt,
  ...item,
});

// Sent by a connected scorekeeper on ring 2, made just now.
const send = (matchId: string, items: object[], at = T) =>
  receiveEntries(db, { ringNumber: 2, deviceId: null, sentAt: at, entries: items.map((item) => entry(matchId, item, at)), now: at });

const sticker = (side: "red" | "blue", passed = true) => ({ kind: "gear", side, check: "sticker", passed });

beforeEach(async () => {
  db = await freshDemo();
  await updateSettings(db, { restSeconds: 0 });
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

describe("checking the sticker at the ring", () => {
  it("tells the scorekeeper both fighters need their sticker checked, and the scoreboard says gear check", async () => {
    const snapshot = await loadRingSnapshot(db, 2, T);
    const first = snapshot?.matches[0];
    expect(first?.id).toBe("demo-match-5");
    expect(first?.gear).toEqual({ mode: "sticker", checklist: [], red: { needed: true, held: false }, blue: { needed: true, held: false } });
    // The open division checks gear at the door only.
    expect((await loadRingSnapshot(db, 1, T))?.matches[0].gear).toBeNull();
    expect((await loadBoardState(db, 2, T))?.current?.gearCheck).toBe(true);
    expect((await loadBoardState(db, 1, T))?.current?.gearCheck).toBe(false);
  });

  it("will not start the match until both fighters are confirmed", async () => {
    let verdicts = await send("demo-match-5", [{ kind: "clock_start" }]);
    expect(verdicts[0]).toEqual({
      status: "rejected",
      reason: "Confirm the gear sticker for Marit Solberg (Black) and Freya Lindqvist (White) before the match starts.",
    });
    verdicts = await send("demo-match-5", [sticker("red"), { kind: "hit", side: "red", categoryId: "high" }]);
    expect(verdicts[0]).toEqual({ status: "accepted" });
    expect(verdicts[1]).toMatchObject({ status: "rejected", reason: expect.stringContaining("Freya Lindqvist (White)") });
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-5" } })).startedAt).toBeNull();

    verdicts = await send("demo-match-5", [sticker("blue"), { kind: "clock_start" }]);
    expect(verdicts).toEqual([{ status: "accepted" }, { status: "accepted" }]);
    expect((await db.match.findUniqueOrThrow({ where: { id: "demo-match-5" } })).startedAt).not.toBeNull();
    expect((await loadBoardState(db, 2, T))?.current?.gearCheck).toBe(false);

    // Recorded with where it happened, as at the door.
    const freya = await db.entry.findUniqueOrThrow({ where: { eventId_personId: { eventId: WOMENS, personId: FREYA } }, include: { gearChecks: true } });
    expect(freya).toMatchObject({ gearStatus: "passed", gearCheckedWhere: "Ring 2", gearCheckedBy: "Ring 2 scorekeeper", gearHeld: false });
    expect(freya.gearChecks.map((check) => [check.result, check.place, check.matchId])).toEqual([["sticker", "Ring 2", "demo-match-5"]]);
    const checkIn = await loadCheckIn(db, T);
    const line = checkIn.people.find((person) => person.id === FREYA)?.entries.find((item) => item.divisionId === WOMENS);
    expect(line?.lastCheck?.text).toBe("Sticker seen at ring 2, by Ring 2 scorekeeper");
  });

  it("refuses a gear check once the match has started", async () => {
    await send("demo-match-5", [sticker("red"), sticker("blue"), { kind: "clock_start" }]);
    expect((await send("demo-match-5", [sticker("red", false)]))[0]).toMatchObject({ status: "rejected" });
  });

  it("keeps entries that waited through a dropped connection, gear or not", async () => {
    const verdicts = await receiveEntries(db, {
      ringNumber: 2,
      deviceId: null,
      sentAt: T,
      entries: [entry("demo-match-5", { kind: "clock_start" }, T - 5 * 60_000)],
      now: T,
    });
    expect(verdicts).toEqual([{ status: "accepted" }]);
  });

  it("sends a fighter with no sticker to the gear table: the match waits, the desk is told, and it comes back once the gear is passed", async () => {
    expect(await send("demo-match-5", [sticker("red"), sticker("blue", false)])).toEqual([{ status: "accepted" }, { status: "accepted" }]);

    // The ring moves on.
    const board = await loadBoardState(db, 2, T);
    expect(board?.current?.id).toBe("demo-match-6");
    // The scoreboard faces the hall: it names who is awaited, not why.
    expect(board?.waitingFor).toBe("Waiting for Freya Lindqvist");
    const snapshot = await loadRingSnapshot(db, 2, T);
    const view = buildRingView(snapshot, [], 0, { now: T });
    expect(view.current?.match.id).toBe("demo-match-6");
    expect(view.gearHeld?.map((item) => [item.match.id, item.hold.name])).toEqual([["demo-match-5", "Freya Lindqvist"]]);
    // Her other match in the division waits too.
    expect(snapshot?.matches.find((match) => match.id === "demo-match-8")?.gear?.blue.held).toBe(true);

    // Her gear needs checking again, with the reason, and the desk is told.
    const freya = await db.entry.findUniqueOrThrow({ where: { eventId_personId: { eventId: WOMENS, personId: FREYA } } });
    expect(freya).toMatchObject({ gearStatus: "notYet", gearNote: "No sticker at ring 2", gearHeld: true });
    expect(await loadGearHolds(db)).toEqual([
      { personId: FREYA, divisionId: WOMENS, name: "Freya Lindqvist", division: "Try-it women's longsword", note: "No sticker at ring 2", at: T },
    ]);
    const desk = await loadDeskData(db, "desk", T);
    expect(desk.gearHolds.map((hold) => hold.name)).toEqual(["Freya Lindqvist"]);
    expect(desk.rings[1].matches.find((match) => match.id === "demo-match-5")?.waitingFor).toBe("Waiting for Freya Lindqvist, sent to the gear table");
    // A start sent anyway is refused.
    expect((await send("demo-match-5", [{ kind: "clock_start" }]))[0]).toMatchObject({ status: "rejected", reason: expect.stringContaining("gear table") });
    // Nothing about it reaches the public picture beyond the wait itself.
    const pub = JSON.stringify(await loadPublicState(db, T));
    expect(pub).not.toContain("No sticker");
    expect(pub).not.toContain("gear table");
    expect(pub).toContain("Waiting for Freya Lindqvist");
    expect(pub).not.toContain("gearNote");

    // The gear table passes her: the match comes back, and her sticker is
    // looked at again. Marit's confirmation still stands.
    expect(await setGear(db, FREYA, WOMENS, "passed", "", new Date(T + 60_000), "desk")).toBe(
      "Freya Lindqvist, Try-it women's longsword: gear passed. Their matches can go ahead again.",
    );
    expect(await loadGearHolds(db)).toEqual([]);
    const again = await loadRingSnapshot(db, 2, T + 60_000);
    const back = buildRingView(again, [], 0, { now: T + 60_000 });
    expect(back.current?.match.id).toBe("demo-match-5");
    expect(gearStates(back.current!.match, back.current!.entries)).toEqual({ red: "done", blue: "confirm" });
  });

  it("holds the fighter on the scorekeeper straight away, before the server hears, and with no connection", async () => {
    const snapshot = await loadRingSnapshot(db, 2, T);
    const pending: WireEntry[] = [{ ...(entry("demo-match-5", sticker("blue", false)) as unknown as WireEntry) }];
    for (const offline of [false, true]) {
      const view = buildRingView(snapshot, pending, 0, { now: T, offline });
      expect(view.current?.match.id).toBe("demo-match-6");
      expect(view.gearHeld?.[0]?.hold).toEqual({ side: "blue", name: "Freya Lindqvist" });
    }
    // A sticker seen on this device counts before the server hears too.
    const seen: WireEntry[] = [entry("demo-match-5", sticker("red")), entry("demo-match-5", sticker("blue"))] as unknown as WireEntry[];
    const ready = buildRingView(snapshot, seen, 0, { now: T });
    expect(gearStates(ready.current!.match, ready.current!.entries)).toEqual({ red: "done", blue: "done" });
  });
});

describe("the full gear check at the ring", () => {
  const full = (side: "red" | "blue", passed = true, note?: string) => ({ kind: "gear", side, check: "full", passed, ...(note ? { note } : {}) });

  it("runs before a fighter's first match only, unless set to every match", async () => {
    await setDivisionCheckIn(db, WOMENS, { gearAtRing: "full" });
    let snapshot = await loadRingSnapshot(db, 2, T);
    expect(snapshot?.matches[0].gear).toMatchObject({ mode: "full", red: { needed: true }, blue: { needed: true } });
    expect(snapshot?.matches[0].gear?.checklist.length).toBeGreaterThan(3);

    expect(await send("demo-match-5", [full("red"), full("blue"), { kind: "clock_start" }, { kind: "result", clockMs: 1000 }])).toEqual([
      { status: "accepted" },
      { status: "accepted" },
      { status: "accepted" },
      { status: "accepted" },
    ]);
    const freya = await db.entry.findUniqueOrThrow({ where: { eventId_personId: { eventId: WOMENS, personId: FREYA } }, include: { gearChecks: true } });
    expect(freya.gearRingPassedAt?.getTime()).toBe(T);
    expect(freya.gearChecks.map((check) => check.result)).toEqual(["ringPassed"]);

    // Freya's second match: she has passed at the ring, Linnea has not.
    snapshot = await loadRingSnapshot(db, 2, T);
    const eighth = snapshot?.matches.find((match) => match.id === "demo-match-8");
    expect(eighth?.gear).toMatchObject({ red: { needed: true }, blue: { needed: false } });
    expect(gearStates(eighth!, eighth!.entries)).toEqual({ red: "confirm", blue: "none" });

    // Every match: she is checked again.
    await setDivisionCheckIn(db, WOMENS, { gearEveryMatch: true });
    snapshot = await loadRingSnapshot(db, 2, T);
    expect(snapshot?.matches.find((match) => match.id === "demo-match-8")?.gear).toMatchObject({ red: { needed: true }, blue: { needed: true } });
  });

  it("fails like no sticker, with what failed", async () => {
    await setDivisionCheckIn(db, WOMENS, { gearAtRing: "full" });
    await send("demo-match-5", [full("red", false, "Gloves torn")]);
    const marit = await db.entry.findUniqueOrThrow({ where: { eventId_personId: { eventId: WOMENS, personId: MARIT } }, include: { gearChecks: true } });
    expect(marit).toMatchObject({ gearStatus: "notYet", gearNote: "Failed the gear check at ring 2: Gloves torn", gearHeld: true });
    expect(marit.gearChecks.map((check) => [check.result, check.note])).toEqual([["ringFailed", "Gloves torn"]]);
    expect((await loadBoardState(db, 2, T))?.waitingFor).toBe("Waiting for Marit Solberg");
    // Gear held in one division does not hold her matches in another.
    expect((await loadBoardState(db, 1, T))?.current?.id).toBe("demo-match-1");
  });
});

describe("the draw, when gear is checked at the ring", () => {
  it("takes everyone checked in, without waiting for a gear check at the table", async () => {
    await setCheckedIn(db, FREYA, true);
    await setGear(db, FREYA, WOMENS, "notYet");
    let view = await loadDivisionView(db, WOMENS, "desk");
    expect(view.checkIn.gearAtRing).toBe("sticker");
    expect(view.checkIn.leftOut.map((item) => [item.name, item.reason])).toEqual([["Yuki Tanabe", "Not checked in"]]);

    await setDivisionCheckIn(db, WOMENS, { gearAtRing: "none" });
    view = await loadDivisionView(db, WOMENS, "desk");
    expect(view.checkIn.leftOut.map((item) => [item.name, item.reason])).toEqual([
      ["Freya Lindqvist", "Gear not checked yet"],
      ["Yuki Tanabe", "Not checked in"],
    ]);
  });

  it("refuses a way of checking that does not exist", async () => {
    await expect(setDivisionCheckIn(db, WOMENS, { gearAtRing: "sometimes" })).rejects.toThrow(/ways to check gear/);
  });
});

describe("the rules as plain functions", () => {
  const gear = { mode: "sticker" as const, checklist: [], red: { needed: true, held: false }, blue: { needed: false, held: true } };

  it("works out each side from the server's word and the entries", () => {
    const ok = { id: "a1", kind: "gear" as const, side: "red" as const, check: "sticker" as const, passed: true, clockMs: 0 };
    const no = { ...ok, id: "a2", passed: false };
    expect(gearSideState(gear, [], new Set(), "red")).toBe("confirm");
    expect(gearSideState(gear, [ok], new Set(), "red")).toBe("done");
    expect(gearSideState(gear, [ok, no], new Set(["a1"]), "red")).toBe("held");
    // A failure the server knows, with the fighter no longer held: check again.
    expect(gearSideState(gear, [no], new Set(["a2"]), "red")).toBe("confirm");
    expect(gearSideState(gear, [], new Set(), "blue")).toBe("held");
    expect(gearSideState(null, [], new Set(), "red")).toBe("none");
  });

  it("passes over a held match, and does not offer it with no connection", () => {
    const queue = [
      { id: "m1", started: false, busy: null, gear: { side: "blue" as const, name: "Freya Lindqvist" } },
      { id: "m2", started: false, busy: null },
    ];
    expect(pickCurrent(queue)).toEqual({ currentId: "m2", skippedIds: ["m1"] });
    expect(pickCurrent([queue[0]], { offline: true })).toEqual({ currentId: null, skippedIds: ["m1"] });
  });
});
