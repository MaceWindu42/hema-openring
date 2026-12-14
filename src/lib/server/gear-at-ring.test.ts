// Gear checked again at the ring, in a gear check round before the ring's
// matches begin, against a real data file with the made-up tournament as a
// new event loads it. Its women's division checks the gear sticker at the
// ring:
//
//   Ring 2  demo-match-5  Marit Solberg (Black)  against Freya Lindqvist (White)
//           demo-match-6  Noor Haddad            against Beatrix Thorne
//           demo-match-7  Ines Carvalho          against Yuki Tanabe
//           demo-match-8  Linnea Storm           against Freya Lindqvist
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { gearKey, gearSideState } from "@/lib/gear-at-ring";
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

describe("the gear check round at the ring", () => {
  it("lists everyone due to fight on the ring once, in the order of their first match", async () => {
    const snapshot = await loadRingSnapshot(db, 2, T);
    expect(snapshot?.gearRound).toHaveLength(1);
    const round = snapshot!.gearRound![0];
    expect(round).toMatchObject({ divisionId: WOMENS, division: "Try-it women's longsword", mode: "sticker", checklist: [] });
    expect(round.people.map((person) => [person.name, person.matchId, person.side, person.needed])).toEqual([
      ["Marit Solberg", "demo-match-5", "red", true],
      ["Freya Lindqvist", "demo-match-5", "blue", true],
      ["Noor Haddad", "demo-match-6", "red", true],
      ["Beatrix Thorne", "demo-match-6", "blue", true],
      ["Ines Carvalho", "demo-match-7", "red", true],
      ["Yuki Tanabe", "demo-match-7", "blue", true],
      ["Linnea Storm", "demo-match-8", "red", true],
    ]);
    // The open division checks gear at the door only.
    expect((await loadRingSnapshot(db, 1, T))?.gearRound).toEqual([]);
    expect((await loadRingSnapshot(db, 1, T))?.matches[0].gear).toBeNull();

    // Nothing can start yet: the scoreboard says gear check, the desk says
    // who is waiting for one, and so does the public picture, so a fighter
    // does not think they are late.
    const board = await loadBoardState(db, 2, T);
    expect(board?.current).toBeNull();
    expect(board?.gearRound).toBe(true);
    expect(board?.waitingFor).toBe("Waiting for Marit Solberg");
    expect((await loadBoardState(db, 1, T))?.gearRound).toBe(false);
    const desk = await loadDeskData(db, "desk", T);
    expect(desk.rings[1].matches.find((match) => match.id === "demo-match-5")?.waitingFor).toBe("Waiting for gear check: Marit Solberg");
    const open = (await loadPublicState(db, T))?.rings[1];
    expect(open?.waiting.find((match) => match.id === "demo-match-5")?.waitingFor).toBe("Waiting for Marit Solberg, who needs the gear check at the ring");
  });

  it("lets a match start as soon as both of its fighters are checked, in any order", async () => {
    // The second pair is here first.
    let verdicts = await send("demo-match-6", [sticker("red"), sticker("blue")]);
    expect(verdicts).toEqual([{ status: "accepted" }, { status: "accepted" }]);
    let board = await loadBoardState(db, 2, T);
    expect(board?.current?.id).toBe("demo-match-6");
    expect(board?.gearRound).toBe(true);

    // The first match still waits for its fighters' checks.
    verdicts = await send("demo-match-5", [{ kind: "clock_start" }]);
    expect(verdicts[0]).toEqual({
      status: "rejected",
      reason: "Confirm the gear sticker for Marit Solberg (Black) and Freya Lindqvist (White) in the gear check list before the match starts.",
    });
    expect(await send("demo-match-6", [{ kind: "clock_start" }])).toEqual([{ status: "accepted" }]);

    // Freya is checked once, in her first match, and that counts for her
    // second match too. Linnea is not checked yet.
    await send("demo-match-5", [sticker("red"), sticker("blue")]);
    const snapshot = await loadRingSnapshot(db, 2, T);
    const eighth = snapshot?.matches.find((match) => match.id === "demo-match-8");
    expect(eighth?.gear).toMatchObject({ divisionId: WOMENS, red: { needed: true }, blue: { needed: false, personId: FREYA } });
    expect(gearStates(eighth!)).toEqual({ red: "confirm", blue: "done" });

    // Recorded with where it happened, as at the door.
    const freya = await db.entry.findUniqueOrThrow({ where: { eventId_personId: { eventId: WOMENS, personId: FREYA } }, include: { gearChecks: true } });
    expect(freya).toMatchObject({ gearStatus: "passed", gearCheckedWhere: "Ring 2", gearCheckedBy: "Ring 2 scorekeeper", gearHeld: false });
    expect(freya.gearRingPassedAt?.getTime()).toBe(T);
    expect(freya.gearChecks.map((check) => [check.result, check.place, check.matchId])).toEqual([["sticker", "Ring 2", "demo-match-5"]]);
    const checkIn = await loadCheckIn(db, T);
    const line = checkIn.people.find((person) => person.id === FREYA)?.entries.find((item) => item.divisionId === WOMENS);
    expect(line?.lastCheck?.text).toBe("Sticker seen at ring 2, by Ring 2 scorekeeper");

    board = await loadBoardState(db, 2, T);
    expect(board?.current?.id).toBe("demo-match-6");
  });

  it("refuses a gear check in a match that has started", async () => {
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

  it("sends a fighter with no sticker to the gear table: their matches wait, the desk is told, and the ring checks them again once passed", async () => {
    expect(await send("demo-match-5", [sticker("red"), sticker("blue", false)])).toEqual([{ status: "accepted" }, { status: "accepted" }]);
    await send("demo-match-6", [sticker("red"), sticker("blue")]);

    // The ring moves on.
    const board = await loadBoardState(db, 2, T);
    expect(board?.current?.id).toBe("demo-match-6");
    // The scoreboard faces the hall: it names who is awaited, not why.
    expect(board?.waitingFor).toBe("Waiting for Freya Lindqvist");
    const snapshot = await loadRingSnapshot(db, 2, T);
    const view = buildRingView(snapshot, [], 0, { now: T });
    expect(view.current?.match.id).toBe("demo-match-6");
    expect(view.gearHeld?.find((item) => item.match.id === "demo-match-5")?.hold).toEqual({ side: "blue", name: "Freya Lindqvist", waiting: "table" });
    expect(view.gearRound?.[0].people.find((person) => person.personId === FREYA)?.state).toBe("held");
    // Her other match in the division waits too.
    expect(snapshot?.matches.find((match) => match.id === "demo-match-8")?.gear?.blue.held).toBe(true);

    // Her gear needs checking again, with the reason, and the desk is told.
    const freya = await db.entry.findUniqueOrThrow({ where: { eventId_personId: { eventId: WOMENS, personId: FREYA } } });
    expect(freya).toMatchObject({ gearStatus: "notYet", gearNote: "No sticker at ring 2", gearHeld: true, gearRingPassedAt: null });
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
    expect(pub).not.toContain("gearNote");
    const held = (await loadPublicState(db, T))?.rings[1].waiting.find((match) => match.id === "demo-match-5");
    expect(held?.waitingFor).toBe("Waiting for Freya Lindqvist");

    // The gear table passes her: she is back in the list to be checked at
    // the ring again. Marit's check still stands.
    expect(await setGear(db, FREYA, WOMENS, "passed", "", new Date(T + 60_000), "desk")).toBe(
      "Freya Lindqvist, Try-it women's longsword: gear passed. Their matches can go ahead again.",
    );
    expect(await loadGearHolds(db)).toEqual([]);
    const again = await loadRingSnapshot(db, 2, T + 60_000);
    const back = buildRingView(again, [], 0, { now: T + 60_000 });
    expect(back.gearRound?.[0].people.filter((person) => person.state !== "done").map((person) => [person.name, person.state])).toEqual([
      ["Freya Lindqvist", "confirm"],
      ["Ines Carvalho", "confirm"],
      ["Yuki Tanabe", "confirm"],
      ["Linnea Storm", "confirm"],
    ]);
    await send("demo-match-5", [sticker("blue")], T + 60_000);
    expect((await loadBoardState(db, 2, T + 60_000))?.current?.id).toBe("demo-match-5");
  });

  it("counts checks made on the scorekeeper straight away, before the server hears, and with no connection", async () => {
    const snapshot = await loadRingSnapshot(db, 2, T);
    // Before any check, nothing can start, online or not.
    for (const offline of [false, true]) {
      const view = buildRingView(snapshot, [], 0, { now: T, offline });
      expect(view.current).toBeNull();
      expect(view.gearHeld?.[0]?.hold).toEqual({ side: "red", name: "Marit Solberg", waiting: "check" });
    }
    // The second pair checked on this device: their match is offered.
    const seen = [entry("demo-match-6", sticker("red")), entry("demo-match-6", sticker("blue"))] as unknown as WireEntry[];
    for (const offline of [false, true]) {
      const view = buildRingView(snapshot, seen, 0, { now: T, offline });
      expect(view.current?.match.id).toBe("demo-match-6");
      expect(view.gearRound?.[0].checked).toBe(2);
      expect(gearStates(view.current!.match, view.gearChecksHere)).toEqual({ red: "done", blue: "done" });
    }
    // No sticker on this device holds the fighter at once, in every match.
    const refused = [entry("demo-match-5", sticker("blue", false))] as unknown as WireEntry[];
    const held = buildRingView(snapshot, refused, 0, { now: T, offline: true });
    expect(held.gearRound?.[0].people.find((person) => person.personId === FREYA)?.state).toBe("held");
    expect(held.gearHeld?.find((item) => item.match.id === "demo-match-8")?.hold).toMatchObject({ name: "Freya Lindqvist", waiting: "table" });
  });
});

describe("the full gear check at the ring", () => {
  const full = (side: "red" | "blue", passed = true, note?: string) => ({ kind: "gear", side, check: "full", passed, ...(note ? { note } : {}) });

  it("runs once per fighter per division, with the checklist", async () => {
    await setDivisionCheckIn(db, WOMENS, { gearAtRing: "full" });
    let snapshot = await loadRingSnapshot(db, 2, T);
    expect(snapshot?.gearRound?.[0].mode).toBe("full");
    expect(snapshot?.gearRound?.[0].checklist.length).toBeGreaterThan(3);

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
  });

  it("treats a division saved with every match as checking once", async () => {
    await db.event.update({ where: { id: WOMENS }, data: { gearAtRing: "full", gearEveryMatch: true } });
    await send("demo-match-5", [full("red"), full("blue")]);
    const snapshot = await loadRingSnapshot(db, 2, T);
    expect(snapshot?.matches.find((match) => match.id === "demo-match-8")?.gear).toMatchObject({ red: { needed: true }, blue: { needed: false } });
    expect((await loadBoardState(db, 2, T))?.current?.id).toBe("demo-match-5");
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
  const gear = {
    mode: "sticker" as const,
    checklist: [],
    divisionId: "d1",
    red: { needed: true, held: false, personId: "p1" },
    blue: { needed: false, held: true, personId: "p2" },
  };

  it("works out each side from the server's word and checks made on this device", () => {
    expect(gearSideState(gear, "red")).toBe("confirm");
    expect(gearSideState(gear, "red", new Map([[gearKey("d1", "p1"), true]]))).toBe("done");
    expect(gearSideState(gear, "red", new Map([[gearKey("d1", "p1"), false]]))).toBe("held");
    expect(gearSideState(gear, "blue")).toBe("held");
    expect(gearSideState({ ...gear, blue: { needed: false, held: false, personId: "p2" } }, "blue")).toBe("done");
    expect(gearSideState(null, "red")).toBe("none");
  });

  it("passes over a match waiting for gear, and does not offer it with no connection", () => {
    const queue = [
      { id: "m1", started: false, busy: null, gear: { side: "blue" as const, name: "Freya Lindqvist", waiting: "check" as const } },
      { id: "m2", started: false, busy: null },
    ];
    expect(pickCurrent(queue)).toEqual({ currentId: "m2", skippedIds: ["m1"] });
    expect(pickCurrent([queue[0]], { offline: true })).toEqual({ currentId: null, skippedIds: ["m1"] });
  });
});
