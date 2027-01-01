// The rehearsal division (see rehearsal.ts), against a real data file with
// the made-up tournament as a new event loads it: three rings, two
// divisions (the women's division checks the gear sticker at the ring) and
// eleven matches added by hand, none of them started.
//
// It is made from the guide, its practice match is scored on a ring through
// the real flow, it never shows in any public output, and removing it
// deletes everything it made and nothing else.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { deskBadges } from "@/lib/desk-today";
import { guideSteps, nextGuideStep, removeRehearsalConfirm } from "@/lib/guide";
import { fightingNow, listFighters, ringsNext, ringsNow } from "@/lib/live-view";
import { buildPages } from "@/lib/overview";
import { freshDemo } from "@/test/helpers";
import { loadCheckIn } from "./check-in";
import { closeDb, type Db } from "./db";
import { loadDeskData, updateSettings } from "./desk";
import { madeUpEntries } from "./demo";
import { acceptDraw, divisionResultsCsv } from "./divisions";
import { loadEventReport } from "./event-report";
import { exportCsv } from "./people";
import { loadPlanner } from "./planner";
import { forgetPublicBody, loadPublicScorecard, loadPublicState, publicBody } from "./public-state";
import { receiveEntries } from "./receive";
import { makeRehearsal, refuseRehearsalChange, removeRehearsal } from "./rehearsal";
import { loadBoardState, loadRingSnapshot, rulesFromConfig } from "./ring-state";
import { loadFighterSchedule } from "./schedule";
import { buildObjects } from "./website-link/build";

let db: Db;
const T = Date.UTC(2026, 10, 28, 9, 0, 0);
const OPEN = "demo-division";

beforeEach(async () => {
  db = await freshDemo();
  await updateSettings(db, { restSeconds: 0 });
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

const rehearsalDivision = () => db.event.findFirstOrThrow({ where: { rehearsal: true } });
const practiceMatch = async (ringNumber: number) => db.match.findFirstOrThrow({ where: { event: { rehearsal: true }, ring: { number: ringNumber } }, include: { ruleSet: true } });

let counter = 0;
// Scores a ring's practice match from start to finish, as its scorekeeper
// would: the gear sticker for both fighters (the women's division checks
// it at the ring, so the rehearsal does too), then the clock, the hits and
// the result.
async function scorePractice(ringNumber: number, at = T, finish = true) {
  const match = await practiceMatch(ringNumber);
  // Gear is checked before the match starts, so not again when the rest of
  // a match already under way is sent.
  const started = match.startedAt !== null;
  const gear = (started ? [] : (["red", "blue"] as const)).map((side) => ({ id: `rehearsal-gear-${++counter}`, matchId: match.id, clockMs: 0, createdAt: at, kind: "gear", side, check: "sticker", passed: true }));
  const play = madeUpEntries(match.id, rulesFromConfig(match.ruleSet.config)).map((entry) => ({ ...entry, createdAt: at }));
  const entries = [...gear, ...(finish ? play : play.slice(0, 2))];
  const verdicts = await receiveEntries(db, { ringNumber, deviceId: null, sentAt: at, entries, now: at });
  expect(verdicts.filter((verdict) => verdict.status === "rejected")).toEqual([]);
  forgetPublicBody();
  return match;
}

// Everything a spectator, the website or the developers could be shown.
async function publicOutputs(now = T) {
  forgetPublicBody();
  const state = await loadPublicState(db, now);
  if (!state) throw new Error("No public picture");
  return {
    state,
    body: (await publicBody(db, now))?.body ?? "",
    live: { now: ringsNow(state), next: ringsNext(state), fighters: listFighters(state), fighting: [...fightingNow(state)] },
    overview: buildPages(state, now),
    website: await buildObjects(db, now),
    // The server's own figures (its memory in use) move by themselves.
    report: { ...(await loadEventReport(db, now)), server: null },
    people: await exportCsv(db),
    checkIn: await loadCheckIn(db, now),
    planner: await loadPlanner(db, now),
    schedule: await loadFighterSchedule(db, now),
  };
}

const PRACTICE = /Practice (Red|Blue)|Rehearsal/;

describe("making the rehearsal division", () => {
  it("makes one hidden division with a practice match first on every ring", async () => {
    const message = await makeRehearsal(db);
    expect(message).toMatch(/practice match waiting on each of the 3 rings/);
    expect(message).toMatch(/gear sticker check/);
    expect(message).not.toMatch(/[\u2013\u2014]/);

    const division = await rehearsalDivision();
    expect(division).toMatchObject({ name: "Rehearsal", rehearsal: true, isDemo: false, gearAtRing: "sticker" });
    // The rule set the real divisions use.
    const real = await db.event.findUniqueOrThrow({ where: { id: OPEN } });
    expect(division.ruleSetId).toBe(real.ruleSetId);

    const people = await db.person.findMany({ where: { rehearsal: true }, orderBy: { name: "asc" } });
    expect(people.map((person) => person.name)).toEqual(["Practice Blue 1", "Practice Blue 2", "Practice Blue 3", "Practice Red 1", "Practice Red 2", "Practice Red 3"]);
    expect(people.every((person) => person.checkedIn && person.checkedInAt === null && !person.isDemo)).toBe(true);
    expect(await db.entry.count({ where: { eventId: division.id } })).toBe(6);

    for (const ringNumber of [1, 2, 3]) {
      const match = await practiceMatch(ringNumber);
      expect(match).toMatchObject({ status: "queued", startedAt: null, stage: null });
      // First in the ring's list: the ring offers it next.
      const snapshot = await loadRingSnapshot(db, ringNumber, T);
      expect(snapshot?.matches[0]).toMatchObject({ id: match.id, division: "Rehearsal", rehearsal: true, red: { name: `Practice Red ${ringNumber}` }, blue: { name: `Practice Blue ${ringNumber}` } });
      expect(snapshot?.matches[0].gear).toMatchObject({ mode: "sticker", red: { needed: true }, blue: { needed: true } });
      // The real matches carry no mark.
      expect(snapshot?.matches.slice(1).every((item) => item.rehearsal === undefined)).toBe(true);
    }
  });

  it("is made once, and not once a division has started", async () => {
    await makeRehearsal(db);
    await expect(makeRehearsal(db)).rejects.toThrow(/rehearsal division already/);
    await removeRehearsal(db);
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 424242 });
    await expect(makeRehearsal(db)).rejects.toThrow(/divisions have started/);
    expect(await db.event.count({ where: { rehearsal: true } })).toBe(0);
  });

  it("refuses the ordinary division actions on the rehearsal, and only on it", async () => {
    await makeRehearsal(db);
    await expect(refuseRehearsalChange(db, (await rehearsalDivision()).id)).rejects.toThrow(/cannot be changed like a real one/);
    await expect(refuseRehearsalChange(db, OPEN)).resolves.toBeUndefined();
    await expect(refuseRehearsalChange(db, null)).resolves.toBeUndefined();
  });

  it("takes another name when a real division is already called Rehearsal", async () => {
    await db.event.update({ where: { id: OPEN }, data: { name: "Rehearsal" } });
    await makeRehearsal(db);
    expect((await rehearsalDivision()).name).toBe("Rehearsal (practice)");
  });
});

describe("scoring the practice match at a ring", () => {
  it("goes through the gear check, the clock, the scoring and the result, marked as a rehearsal", async () => {
    // Before the day the rings have no real matches yet.
    await db.match.deleteMany({ where: { isDemo: true } });
    await makeRehearsal(db);
    // Before the gear check, the ring waits for it, as on the day.
    const board = await loadBoardState(db, 1, T);
    expect(board?.gearRound).toBe(true);
    expect(board?.current).toBeNull();

    const match = await scorePractice(1, T, false);
    const during = await loadBoardState(db, 1, T + 1000);
    expect(during?.current).toMatchObject({ id: match.id, division: "Rehearsal", rehearsal: true, started: true });

    await scorePractice(1, T + 2000);
    const done = await db.match.findUniqueOrThrow({ where: { id: match.id } });
    expect(done.status).toBe("finished");
    expect(done.winner).not.toBeNull();
    // The ring's own screens say the last match was the rehearsal.
    expect((await loadBoardState(db, 1, T + 3000))?.lastResult).toMatchObject({ matchId: match.id, rehearsal: true });
    expect((await loadRingSnapshot(db, 1, T + 3000))?.lastResult).toMatchObject({ rehearsal: true });
    // Nothing more waits on the ring.
    expect((await loadBoardState(db, 1, T + 3000))?.current).toBeNull();
  });

  it("is offered on whichever day is running", async () => {
    const { loadTwoDayDemo } = await import("./demo");
    await loadTwoDayDemo(db, T);
    await makeRehearsal(db);
    for (const ringNumber of [1, 2, 3]) {
      expect((await loadRingSnapshot(db, ringNumber, T))?.matches[0]).toMatchObject({ rehearsal: true });
    }
  });
});

describe("never shown in public", () => {
  it("leaves every public output exactly as it was, while being fought and once scored", async () => {
    const before = await publicOutputs();

    await makeRehearsal(db);
    const made = await publicOutputs();
    // Ring 2 is fighting its practice match, ring 1 has finished its own.
    await scorePractice(2, T, false);
    await scorePractice(1, T);
    const after = await publicOutputs();

    for (const [name, value] of Object.entries(before)) {
      expect(made[name as keyof typeof made], name).toEqual(value);
      expect(after[name as keyof typeof after], name).toEqual(value);
    }
    expect(JSON.stringify(after)).not.toMatch(PRACTICE);
    const division = await rehearsalDivision();
    expect(JSON.stringify(after)).not.toContain(division.id);
    // The scorecard of the practice match is not public either.
    expect(await loadPublicScorecard(db, (await practiceMatch(1)).id)).toBeNull();
    // Its results cannot be downloaded: they are not real.
    await expect(divisionResultsCsv(db, division.id)).rejects.toThrow(/not real results/);
  });

  it("leaves the website link's payload alone for a linked division", async () => {
    await db.event.update({ where: { id: OPEN }, data: { websiteDivisionId: "fake-div-long" } });
    const before = await buildObjects(db, T);
    await makeRehearsal(db);
    await scorePractice(1, T, false);
    const after = await buildObjects(db, T);
    expect(after).toEqual(before);
    expect(JSON.stringify(after)).not.toMatch(PRACTICE);
  });

  it("leaves the desk's lists and Today's counts alone, and shows the rehearsal on its own", async () => {
    const before = await loadDeskData(db, "desk", T);
    await makeRehearsal(db);
    await scorePractice(2, T, false);
    await scorePractice(1, T);
    const after = await loadDeskData(db, "desk", T);

    expect(after.divisions).toEqual(before.divisions);
    expect(after.fighters).toEqual(before.fighters);
    expect(after.activity).toEqual(before.activity);
    expect(after.sinceBackup).toEqual(before.sinceBackup);
    expect(deskBadges(after)).toEqual(deskBadges(before));
    const status = (data: typeof before) => data.rings.map((ring) => ({ ...ring.status, rehearsal: undefined }));
    expect(status(after)).toEqual(status(before));
    expect(after.rings.map((ring) => ring.status.rehearsal)).toEqual(["finished", "on now", "waiting"]);
    expect(before.rings.every((ring) => !("rehearsal" in ring.status))).toBe(true);

    // The rehearsal itself, for the guide and its page.
    const division = await rehearsalDivision();
    expect(after.rehearsal.division).toMatchObject({ id: division.id, name: "Rehearsal", onNow: [2] });
    expect(after.rehearsal.division?.rings.map((ring) => [ring.number, ring.status, ring.red])).toEqual([
      [1, "finished", "Practice Red 1"],
      [2, "on now", "Practice Red 2"],
      [3, "waiting", "Practice Red 3"],
    ]);
    // On the desk's Matches page its matches are listed, marked.
    const listed = after.rings.flatMap((ring) => ring.matches.filter((match) => match.rehearsal));
    expect(listed).toHaveLength(3);
  });

  it("keeps the practice fighters out of the real divisions' draw", async () => {
    await makeRehearsal(db);
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 424242 });
    const drawn = await db.entry.findMany({ where: { eventId: OPEN, poolId: { not: null } }, include: { person: true } });
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.some((entry) => entry.person.rehearsal)).toBe(false);
    // And Today now warns that practice matches are still ahead of the
    // real ones.
    const data = await loadDeskData(db, "desk", T);
    expect(deskBadges(data).today).toBeGreaterThan(0);
  });
});

describe("removing the rehearsal", () => {
  it("deletes everything it made, and nothing else", async () => {
    // A real result first, so there is something real to keep.
    const real = await db.match.findUniqueOrThrow({ where: { id: "demo-match-10" }, include: { ruleSet: true } });
    const realEntries = madeUpEntries(real.id, rulesFromConfig(real.ruleSet.config)).map((entry) => ({ ...entry, createdAt: T }));
    await receiveEntries(db, { ringNumber: 3, deviceId: null, sentAt: T, entries: realEntries, now: T });
    const snapshot = async () => ({
      events: await db.event.findMany({ orderBy: { id: "asc" } }),
      people: await db.person.findMany({ orderBy: { id: "asc" } }),
      entries: await db.entry.findMany({ orderBy: { id: "asc" } }),
      matches: await db.match.findMany({ orderBy: { id: "asc" } }),
      exchanges: await db.exchange.findMany({ orderBy: { id: "asc" } }),
      penalties: await db.penalty.findMany({ orderBy: { id: "asc" } }),
      gearChecks: await db.gearCheck.findMany({ orderBy: { id: "asc" } }),
      pools: await db.pool.findMany({ orderBy: { id: "asc" } }),
    });
    const before = await snapshot();

    await makeRehearsal(db);
    await scorePractice(1, T + 1000);
    await scorePractice(2, T + 1000, false);
    expect(await db.gearCheck.count({ where: { entry: { event: { rehearsal: true } } } })).toBeGreaterThan(0);

    // A practice match is being fought on ring 2: the confirm says so, and
    // removing still goes ahead.
    expect(removeRehearsalConfirm((await loadDeskData(db, "desk", T)).rehearsal.division?.onNow ?? [])).toMatch(/ring 2 is still being fought/);
    const message = await removeRehearsal(db);
    expect(message).toMatch(/3 matches/);
    expect(message).toMatch(/ring 2 was still being fought/);

    expect(await snapshot()).toEqual(before);
    expect(await db.event.count({ where: { rehearsal: true } })).toBe(0);
    expect(await db.person.count({ where: { rehearsal: true } })).toBe(0);
    await expect(removeRehearsal(db)).rejects.toThrow(/no rehearsal/);

    // The ring that was fighting it is told the match is gone.
    const gone = await receiveEntries(db, { ringNumber: 2, deviceId: null, sentAt: T + 5000, entries: [{ id: "late-1", matchId: "gone", clockMs: 0, createdAt: T + 5000, kind: "clock_stop" }], now: T + 5000 });
    expect(gone[0].status).toBe("rejected");
  });
});

describe("the guide's Rehearsal step", () => {
  const step = async () => guideSteps(await loadDeskData(db, "desk", T)).find((item) => item.id === "rehearsal");

  it("offers to make the rehearsal, ticks itself once every ring is done, and stays done after removal", async () => {
    const first = await step();
    expect(first).toMatchObject({ state: "todo", href: "/desk/rings/setup", rehearsal: { canMake: true, division: null, onNow: [] } });
    expect(first?.todo).toMatch(/Make a rehearsal division/);
    expect(first?.todo).toMatch(/Still to do: rings 1, 2 and 3\./);

    await makeRehearsal(db);
    const division = await rehearsalDivision();
    const made = await step();
    expect(made).toMatchObject({ state: "todo", href: `/desk/division/${division.id}`, action: "Open the rehearsal", rehearsal: { canMake: false, division: { id: division.id, name: "Rehearsal" } } });
    expect(made?.todo).toMatch(/Remove the rehearsal once every ring is done/);

    await scorePractice(1);
    await scorePractice(2);
    expect((await step())?.todo).toMatch(/Still to do: ring 3\./);
    expect((await step())?.detail).toMatch(/2 of 3 rings/);
    await scorePractice(3);
    expect((await step())?.state).toBe("done");
    expect((await step())?.ticked).toBe(false);
    // Today reminds the organiser to remove it.
    expect((await import("@/lib/desk-today")).deskAlerts(await loadDeskData(db, "desk", T)).some((alert) => /Remove the rehearsal before the event/.test(alert.text))).toBe(true);

    await removeRehearsal(db);
    expect(await step()).toMatchObject({ state: "done", rehearsal: { canMake: true, division: null } });
    expect((await loadDeskData(db, "desk", T)).guide.rehearsedRings).toEqual([1, 2, 3]);
  });

  it("still counts a match scored on each ring the old way", async () => {
    for (const [ringNumber, id] of [
      [1, "demo-match-1"],
      [2, "demo-match-5"],
      [3, "demo-match-9"],
    ] as const) {
      const match = await db.match.findUniqueOrThrow({ where: { id }, include: { ruleSet: true } });
      // The women's division checks the gear sticker at the ring.
      const gear =
        ringNumber === 2
          ? (["red", "blue"] as const).map((side) => ({ id: `old-gear-${side}`, matchId: id, clockMs: 0, createdAt: T, kind: "gear", side, check: "sticker", passed: true }))
          : [];
      await db.person.updateMany({ data: { checkedIn: true } });
      const entries = [...gear, ...madeUpEntries(id, rulesFromConfig(match.ruleSet.config)).map((entry) => ({ ...entry, createdAt: T }))];
      const verdicts = await receiveEntries(db, { ringNumber, deviceId: null, sentAt: T, entries, now: T });
      expect(verdicts.filter((verdict) => verdict.status === "rejected")).toEqual([]);
    }
    const data = await loadDeskData(db, "desk", T);
    expect(guideSteps(data).find((item) => item.id === "rehearsal")?.state).toBe("done");
    expect(nextGuideStep(guideSteps(data))?.id).not.toBe("rehearsal");
  });
});
