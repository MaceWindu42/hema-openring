// A division from the draw to the final, against a real (temporary) data
// file with the made-up tournament loaded:
//
//   "Try-it longsword" (demo-division): eight people from four clubs, two
//   to a club. Pools, then elimination, the best four overall, a bronze match.
//
//   "Try-it women's longsword" (demo-division-2): seven people. Elimination
//   only, no bronze match.
import { dateText, localDate } from "@/lib/event-days";
import { addDay, loadDayContext, setDivisionDay } from "./days";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FIXED_AFTERBLOW_RULESET } from "@/lib/scoring/bundled";
import { parseCsv } from "@/lib/csv";
import type { PublicState } from "@/lib/public-types";
import { NOW, beats, matchBetween, playMatch, stageMatches, view } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";
import { setCheckedIn, setGear } from "./check-in";
import { closeDb, type Db } from "./db";
import { clearDemo, fillPoolWithMadeUpResults, loadDemo } from "./demo";
import { addDivision, loadDeskData, removeMatch, reopenMatch, setDivisionRuleSet } from "./desk";
import {
  acceptDraw,
  addTieBreakMatches,
  confirmAdvancement,
  discardPools,
  divisionResultsCsv,
  drawLots,
  makePoolMatches,
  markDivisionFinal,
  movePoolMember,
  previewDraw,
  redrawSeeding,
  setDivisionCheckIn,
  setDivisionFormat,
  setEntrySeed,
  setPoolRing,
  undoAdvancement,
} from "./divisions";
import { addPerson, removePerson } from "./people";
import { loadPublicState } from "./public-state";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

const OPEN = "demo-division";
const WOMENS = "demo-division-2";
const DRAW = 424242;

let db: Db;

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

// Draws two pools of four in the open division and puts their matches on
// rings 1 and 2. Returns the people in each pool, in their drawn order.
async function drawnAndListed(): Promise<{ a: string[]; b: string[] }> {
  await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
  await makePoolMatches(db, OPEN);
  const shown = await view(db, OPEN);
  return { a: shown.pools[0].members.map((member) => member.id), b: shown.pools[1].members.map((member) => member.id) };
}

// Everyone beats the people listed after them. Winners in pool A land
// "hitsA" clean hits a match, winners in pool B "hitsB".
async function playPools(pools: { a: string[]; b: string[] }, hitsA = 3, hitsB = 2): Promise<void> {
  for (const [members, hits] of [
    [pools.a, hitsA],
    [pools.b, hitsB],
  ] as const) {
    for (let winner = 0; winner < members.length; winner++) {
      for (let loser = winner + 1; loser < members.length; loser++) await beats(db, OPEN, "pool", members[winner], members[loser], hits);
    }
  }
}

async function bracketMade(): Promise<{ a: string[]; b: string[] }> {
  const pools = await drawnAndListed();
  await playPools(pools);
  const shown = await view(db, OPEN);
  await confirmAdvancement(db, OPEN, { ringNumber: 3, expect: shown.advance?.expect ?? [] });
  return pools;
}

describe("a division's format", () => {
  it("is set when the made-up tournament is loaded", async () => {
    expect(await view(db, OPEN)).toMatchObject({ format: "poolsThenElimination", bronzeMatch: true, advanceMode: "overall", advanceCount: 4 });
    expect(await view(db, WOMENS)).toMatchObject({ format: "eliminationOnly", bronzeMatch: false });
    expect((await view(db, OPEN)).advanceText).toBe("The best 4 overall go on to the bracket");
  });

  it("is chosen when a division is added, and shows on the desk", async () => {
    const rules = await db.ruleSet.findFirstOrThrow();
    await addDivision(db, { name: "Sabre", ruleSetId: rules.id, format: "poolsOnly", bronzeMatch: false, advanceMode: "perPool", advanceCount: 2 });
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.find((division) => division.name === "Sabre")).toMatchObject({ format: "Pools only", progress: "Not started" });
    await expect(addDivision(db, { name: "Other", ruleSetId: rules.id, format: "swiss" })).rejects.toThrow(/one of the formats listed/);
  });

  it("can change until the pools are drawn, and says why not after", async () => {
    await setDivisionFormat(db, OPEN, { format: "poolsOnly", advanceMode: "perPool", advanceCount: 2, bronzeMatch: false });
    expect(await view(db, OPEN)).toMatchObject({ format: "poolsOnly", advanceMode: "perPool", advanceCount: 2, bronzeMatch: false });
    await setDivisionFormat(db, OPEN, { format: "poolsThenElimination" });
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    await expect(setDivisionFormat(db, OPEN, { format: "eliminationOnly" })).rejects.toThrow(/pools have been drawn/);
    expect((await view(db, OPEN)).locks.format).toMatch(/Discard them/);
    // How many advance can still change.
    await setDivisionFormat(db, OPEN, { advanceCount: 6 });
    expect((await view(db, OPEN)).advanceCount).toBe(6);
    await expect(setDivisionFormat(db, OPEN, { advanceCount: 0 })).rejects.toThrow(/from 1 to 128/);
  });
});

describe("drawing pools", () => {
  it("shows the draw before anything is saved", async () => {
    const preview = await previewDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    expect(preview).toMatchObject({ drawNumber: DRAW, poolCount: 2, sizes: "2 pools: 2 of 4" });
    expect(preview.pools.map((pool) => pool.name)).toEqual(["Pool A", "Pool B"]);
    expect(preview.pools.flatMap((pool) => pool.members)).toHaveLength(8);
    expect(await db.pool.count()).toBe(0);
    expect((await view(db, OPEN)).poolsDrawn).toBe(false);
  });

  it("spreads each club across the pools", async () => {
    // Four clubs with two people each: every pool gets one from each club.
    const preview = await previewDraw(db, OPEN, { poolCount: 2 });
    for (const pool of preview.pools) expect(new Set(pool.members.map((member) => member.club)).size).toBe(4);
    expect(preview.notes).toEqual([]);
    // With four pools of two, no pool has two clubmates either.
    const four = await previewDraw(db, OPEN, { poolCount: 4 });
    for (const pool of four.pools) expect(new Set(pool.members.map((member) => member.club)).size).toBe(2);
  });

  it("gives the same draw for the same draw number, and a new one when asked to draw again", async () => {
    const first = await previewDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    expect(await previewDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW })).toEqual(first);
    const numbers = new Set<number>();
    const draws = new Set<string>();
    for (let turn = 0; turn < 8; turn++) {
      const again = await previewDraw(db, OPEN, { poolCount: 2 });
      numbers.add(again.drawNumber);
      draws.add(JSON.stringify(again.pools));
    }
    expect(numbers.size).toBeGreaterThan(6);
    expect(draws.size).toBeGreaterThan(1);
  });

  it("takes a target size in place of a number of pools", async () => {
    expect((await previewDraw(db, OPEN, { poolSize: 4 })).poolCount).toBe(2);
    expect((await previewDraw(db, OPEN, { poolSize: 3 })).poolCount).toBe(3);
    expect((await previewDraw(db, OPEN, { poolSize: 8 })).sizes).toBe("1 pool: 1 of 8");
  });

  it("refuses a draw that cannot be made, in plain words", async () => {
    await expect(previewDraw(db, OPEN, { poolCount: 5 })).rejects.toThrow("8 people can fill at most 4 pools, because a pool needs at least two people.");
    await expect(previewDraw(db, WOMENS, { poolCount: 2 })).rejects.toThrow(/elimination only/);
  });

  it("saves exactly the draw that was shown, with its draw number", async () => {
    const preview = await previewDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW, expect: preview.pools.map((pool) => pool.members.map((member) => member.id)) });
    const shown = await view(db, OPEN);
    expect(shown.drawNumber).toBe(DRAW);
    expect(shown.pools.map((pool) => pool.members.map((member) => member.id))).toEqual(preview.pools.map((pool) => pool.members.map((member) => member.id)));
    expect(shown.pools.map((pool) => pool.ringNumber)).toEqual([1, 2]);
    expect((await loadDeskData(db, "desk")).divisions.find((division) => division.id === OPEN)?.progress).toBe("Pools drawn");
  });

  it("refuses to save a draw if the list of people changed after it was shown", async () => {
    const preview = await previewDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    await addPerson(db, { name: "Late Entry", club: "Fenbridge Fencers", eventId: OPEN });
    const late = await db.person.findFirstOrThrow({ where: { name: "Late Entry" } });
    await setCheckedIn(db, late.id, true);
    await setGear(db, late.id, OPEN, "passed");
    await expect(acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW, expect: preview.pools.map((pool) => pool.members.map((member) => member.id)) })).rejects.toThrow(
      /changed after it was shown/,
    );
    expect(await db.pool.count()).toBe(0);
  });

  it("leaves out people who have withdrawn", async () => {
    await db.entry.update({ where: { eventId_personId: { eventId: OPEN, personId: "demo-fighter-8" } }, data: { status: "withdrawn" } });
    const preview = await previewDraw(db, OPEN, { poolCount: 2 });
    expect(preview.pools.flatMap((pool) => pool.members.map((member) => member.id))).not.toContain("demo-fighter-8");
    expect(preview.sizes).toBe("2 pools: 1 of 4 and 1 of 3");
  });

  it("puts seeded people in first, strongest first, in a serpentine", async () => {
    await setEntrySeed(db, OPEN, "demo-fighter-5", 1);
    await setEntrySeed(db, OPEN, "demo-fighter-3", 2);
    await setEntrySeed(db, OPEN, "demo-fighter-8", 3);
    for (let turn = 0; turn < 5; turn++) {
      const preview = await previewDraw(db, OPEN, { poolCount: 2 });
      expect(preview.pools.map((pool) => pool.members.slice(0, 2).map((member) => member.id))).toEqual([["demo-fighter-5"], ["demo-fighter-3", "demo-fighter-8"]].map((ids, index) => (index === 0 ? [ids[0], preview.pools[0].members[1].id] : ids)));
      expect(preview.pools[0].members[0]).toMatchObject({ id: "demo-fighter-5", seed: 1 });
    }
  });

  it("gives each seed number to one person only, and locks seeds once the pools are drawn", async () => {
    await setEntrySeed(db, OPEN, "demo-fighter-5", 1);
    await expect(setEntrySeed(db, OPEN, "demo-fighter-3", 1)).rejects.toThrow("Seed 1 is already given to Rowan Pike. Give each seed number to one person.");
    await expect(setEntrySeed(db, OPEN, "demo-fighter-3", 0)).rejects.toThrow(/whole number from 1 to 999/);
    await expect(setEntrySeed(db, OPEN, "demo-fighter-9", 2)).rejects.toThrow(/not entered in this division/);
    await setEntrySeed(db, OPEN, "demo-fighter-5", null);
    await setEntrySeed(db, OPEN, "demo-fighter-3", 1);
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    await expect(setEntrySeed(db, OPEN, "demo-fighter-5", 2)).rejects.toThrow(/pools have been drawn/);
  });
});

describe("changing the pools before the first pool match", () => {
  it("moves a person to another pool", async () => {
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    const before = await view(db, OPEN);
    const mover = before.pools[0].members[1];
    await movePoolMember(db, OPEN, mover.id, 2);
    const after = await view(db, OPEN);
    expect(after.pools[0].members.map((member) => member.id)).toEqual(before.pools[0].members.filter((member) => member.id !== mover.id).map((member) => member.id));
    expect(after.pools[1].members.map((member) => member.id)).toEqual([...before.pools[1].members.map((member) => member.id), mover.id]);
    await expect(movePoolMember(db, OPEN, mover.id, 2)).rejects.toThrow(/already in Pool B/);
    await expect(movePoolMember(db, OPEN, mover.id, 9)).rejects.toThrow(/no pool with that letter/);
  });

  it("will not leave a pool with one person", async () => {
    await acceptDraw(db, OPEN, { poolCount: 4, drawNumber: DRAW });
    const shown = await view(db, OPEN);
    await expect(movePoolMember(db, OPEN, shown.pools[0].members[0].id, 2)).rejects.toThrow("Pool A would be left with one person. A pool needs at least two.");
  });

  it("draws again, replacing the pools", async () => {
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    await acceptDraw(db, OPEN, { poolCount: 4, drawNumber: 777 });
    const shown = await view(db, OPEN);
    expect(shown.pools).toHaveLength(4);
    expect(shown.drawNumber).toBe(777);
    expect(await db.pool.count({ where: { eventId: OPEN } })).toBe(4);
    expect(await db.entry.count({ where: { eventId: OPEN, poolId: { not: null } } })).toBe(8);
  });

  it("makes the pool matches again when a person is moved after they were put on the rings", async () => {
    const pools = await drawnAndListed();
    expect(await db.match.count({ where: { eventId: OPEN, stage: "pool" } })).toBe(12);
    await movePoolMember(db, OPEN, pools.a[0], 2);
    // Three people in pool A (3 matches) and five in pool B (10 matches).
    const matches = await stageMatches(db, OPEN, "pool");
    expect(matches.filter((match) => match.pool?.number === 1)).toHaveLength(3);
    expect(matches.filter((match) => match.pool?.number === 2)).toHaveLength(10);
    expect(matches.some((match) => match.pool?.number === 1 && [match.redFighterId, match.blueFighterId].includes(pools.a[0]))).toBe(false);
  });

  it("locks the pools once a pool match has started, and explains why", async () => {
    const pools = await drawnAndListed();
    expect((await view(db, OPEN)).locks.pools).toBeNull();
    await beats(db, OPEN, "pool", pools.a[0], pools.a[1]);
    const locked = /locked because a pool match has started/;
    expect((await view(db, OPEN)).locks.pools).toMatch(locked);
    await expect(movePoolMember(db, OPEN, pools.a[2], 2)).rejects.toThrow(locked);
    await expect(acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 5 })).rejects.toThrow(locked);
    await expect(previewDraw(db, OPEN, { poolCount: 2 })).rejects.toThrow(locked);
    await expect(discardPools(db, OPEN)).rejects.toThrow(locked);
  });

  it("locks the pools when a final call is out for a pool match, too", async () => {
    await drawnAndListed();
    const [first] = await stageMatches(db, OPEN, "pool");
    const { receiveEntries } = await import("./receive");
    await receiveEntries(db, {
      ringNumber: first.ring.number,
      deviceId: null,
      sentAt: 0,
      entries: [{ id: "lock-call-0001", matchId: first.id, kind: "call_start", side: "red", clockMs: 0, createdAt: 0 }],
      now: NOW,
    });
    await expect(discardPools(db, OPEN)).rejects.toThrow(/locked/);
  });

  it("discards the pools and their matches, so the format can change again", async () => {
    await drawnAndListed();
    await discardPools(db, OPEN);
    expect(await db.match.count({ where: { eventId: OPEN, stage: "pool" } })).toBe(0);
    expect(await db.pool.count({ where: { eventId: OPEN } })).toBe(0);
    // The made-up practice matches went when the pools went on the rings
    // (a real division's hand-added matches are kept: tested further down).
    expect(await db.match.count({ where: { eventId: OPEN } })).toBe(0);
    await setDivisionFormat(db, OPEN, { format: "eliminationOnly" });
  });
});

describe("pool matches", () => {
  it("pairs everyone in a pool exactly once, on the pool's ring, after what was already listed", async () => {
    const pools = await drawnAndListed();
    const matches = await stageMatches(db, OPEN, "pool");
    expect(matches).toHaveLength(12);
    for (const [number, members, ring, already] of [
      // Ring 1's practice matches were taken off; ring 2 still has the other
      // division's four.
      [1, pools.a, 1, 0],
      [2, pools.b, 2, 4],
    ] as const) {
      const own = matches.filter((match) => match.pool?.number === number);
      expect(own).toHaveLength(6);
      const pairs = new Set(own.map((match) => [match.redFighterId, match.blueFighterId].sort().join("+")));
      expect(pairs.size).toBe(6);
      for (const match of own) {
        expect(match.redFighterId).not.toBe(match.blueFighterId);
        expect(members).toContain(match.redFighterId);
        expect(members).toContain(match.blueFighterId);
        expect(match.ring.number).toBe(ring);
        expect(match.position).toBeGreaterThan(already);
      }
      // In round order down the ring's list.
      const byPosition = [...own].sort((a, b) => a.position - b.position);
      expect(byPosition.map((match) => match.round)).toEqual([1, 1, 2, 2, 3, 3]);
    }
    await expect(makePoolMatches(db, OPEN)).rejects.toThrow(/already on the rings/);
  });

  it("takes turns round by round when two pools share a ring", async () => {
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    await setPoolRing(db, OPEN, 2, 1);
    await makePoolMatches(db, OPEN);
    const onRing = (await stageMatches(db, OPEN, "pool")).sort((a, b) => a.position - b.position);
    expect(onRing.every((match) => match.ring.number === 1)).toBe(true);
    expect(onRing.map((match) => `${match.round}${match.pool?.number === 1 ? "A" : "B"}`)).toEqual(["1A", "1A", "1B", "1B", "2A", "2A", "2B", "2B", "3A", "3A", "3B", "3B"]);
  });

  it("moves a pool's waiting matches when its ring is changed", async () => {
    await drawnAndListed();
    await setPoolRing(db, OPEN, 2, 3);
    const moved = (await stageMatches(db, OPEN, "pool")).filter((match) => match.pool?.number === 2);
    expect(moved.every((match) => match.ring.number === 3)).toBe(true);
    expect([...moved].sort((a, b) => a.position - b.position).map((match) => match.slot)).toEqual([1, 2, 3, 4, 5, 6]);
    expect((await view(db, OPEN)).pools[1].ringNumber).toBe(3);
    await expect(setPoolRing(db, OPEN, 2, 9)).rejects.toThrow("There is no ring 9. This event has 3 rings.");
  });

  it("says which pool a match belongs to on the scorekeeper and the scoreboard", async () => {
    await db.match.deleteMany({ where: { stage: null } });
    await drawnAndListed();
    const snapshot = await loadRingSnapshot(db, 1, NOW);
    expect(snapshot?.matches[0]).toMatchObject({ division: "Try-it longsword", stage: "Pool A", needsWinner: false });
    const board = await loadBoardState(db, 2, NOW);
    expect(board?.current).toMatchObject({ division: "Try-it longsword", stage: "Pool B" });
    expect(board?.onDeck).toMatchObject({ stage: "Pool B" });
  });

  it("cannot be removed one by one", async () => {
    await drawnAndListed();
    const [first] = await stageMatches(db, OPEN, "pool");
    await expect(removeMatch(db, first.id)).rejects.toThrow(/belongs to a pool/);
    const desk = await loadDeskData(db, "desk");
    const row = desk.rings.flatMap((ring) => ring.matches).find((match) => match.id === first.id);
    expect(row).toMatchObject({ stage: "Pool A", canRemove: false, canMove: true });
  });

  it("keeps a person who is in a pool from being removed", async () => {
    await db.match.deleteMany({ where: { stage: null } });
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    await expect(removePerson(db, "demo-fighter-1")).rejects.toThrow(/drawn into a pool/);
  });
});

describe("pool tables", () => {
  it("rank by wins minus losses, then clean exchanges minus dirty ones, under the bundled rule set", async () => {
    const pools = await drawnAndListed();
    const [a1, a2, a3, a4] = pools.a;
    // a1 beats everyone. a2, a3 and a4 beat each other in a circle, so all
    // three are on one win and two losses. a3 wins cleanly, a2 less so,
    // and a4 has afterblows against.
    await beats(db, OPEN, "pool", a1, a2);
    await beats(db, OPEN, "pool", a1, a3);
    await beats(db, OPEN, "pool", a1, a4);
    await beats(db, OPEN, "pool", a2, a3, 2);
    await beats(db, OPEN, "pool", a3, a4, 5);
    const last = await matchBetween(db, OPEN, "pool", a4, a2);
    const side = last.redFighterId === a4 ? "red" : "blue";
    await playMatch(db, last.id, side === "red" ? { redWithAfterblow: 3 } : { blueWithAfterblow: 3 });

    const shown = await view(db, OPEN);
    // The bundled rule set averages by matches fought (from version 6), so
    // every total is shown per match: each of them fought 3.
    expect(shown.rankingText).toBe("Ranked by wins minus losses, then clean exchanges minus dirty ones. Every total is divided by the number of matches fought. If still level: drawing lots.");
    expect(shown.columns.map((column) => column.label)).toEqual(["Win diff", "Clean diff"]);
    const table = shown.pools[0].rows;
    expect(table.map((row) => row.fighter.id)).toEqual([a1, a3, a2, a4]);
    // a1: three wins of three clean hits. a3: five clean. a2: two clean,
    // three dirty. a4: no clean, three dirty.
    expect(table.map((row) => [row.rank, row.wins, row.losses, ...row.values])).toEqual([
      [1, 3, 0, "1", "3"],
      [2, 1, 2, "-0.33", "1.67"],
      [3, 1, 2, "-0.33", "-0.33"],
      [4, 1, 2, "-0.33", "-1"],
    ]);
    expect(shown.pools[0]).toMatchObject({ done: 6, total: 6 });
    expect(shown.pools[1]).toMatchObject({ done: 0, total: 6 });
  });

  it("count a forfeit as a win and a loss with no points, and an injury stop as its recorded winner decides", async () => {
    const pools = await drawnAndListed();
    const [a1, a2, a3] = pools.a;
    const forfeit = await matchBetween(db, OPEN, "pool", a1, a2);
    await playMatch(db, forfeit.id, { forfeitBy: forfeit.redFighterId === a2 ? "red" : "blue" });
    // a3 is ahead 4 to 0 when a1 cannot continue... and the referee gives the match to a1.
    const stopped = await matchBetween(db, OPEN, "pool", a1, a3);
    const a3Side = stopped.redFighterId === a3 ? "red" : "blue";
    const a1Side = a3Side === "red" ? "blue" : "red";
    await playMatch(db, stopped.id, { [a3Side]: 4, couldNotContinue: { side: a3Side, winner: a1Side, note: "PRIVATE-NOTE twisted ankle" } });

    const table = (await view(db, OPEN)).pools[0].rows;
    const row = (id: string) => table.find((item) => item.fighter.id === id);
    expect(row(a1)).toMatchObject({ fought: 2, wins: 2, losses: 0, rank: 1 });
    expect(row(a2)).toMatchObject({ fought: 1, wins: 0, losses: 1 });
    expect(row(a3)).toMatchObject({ fought: 1, wins: 0, losses: 1 });
    // a3's four clean hits still count for a3: clean minus dirty is 4.
    expect(row(a3)?.values).toEqual(["-1", "4"]);
    // Two wins in two matches fought: 1 a match, as the rule set averages.
    expect(row(a1)?.values).toEqual(["1", "0"]);
  });

  it("follow the division's rule set: the fixed afterblow recipe ranks by wins, points difference, then fewest doubles", async () => {
    const fixed = await db.ruleSet.findUniqueOrThrow({ where: { key_version: { key: FIXED_AFTERBLOW_RULESET.id, version: FIXED_AFTERBLOW_RULESET.version } } });
    await db.match.deleteMany({ where: { stage: null } });
    await setDivisionRuleSet(db, OPEN, fixed.id);
    const pools = await drawnAndListed();
    const [a1, a2, a3, a4] = pools.a;
    const play = async (winner: string, loser: string, hits: number, doubles = 0) => {
      const match = await matchBetween(db, OPEN, "pool", winner, loser);
      const side = match.redFighterId === winner ? "red" : "blue";
      await playMatch(db, match.id, { [side]: hits, doubles }, { category: "other" });
    };
    // a1 and a2 both win two. a1 has the better points difference.
    await play(a1, a3, 5);
    await play(a1, a4, 5);
    await play(a2, a1, 1);
    await play(a2, a3, 2);
    await play(a4, a2, 1);
    // a3 and a4 are then level on wins and on points difference. a4's
    // matches had fewer doubles.
    await play(a3, a4, 5, 2);

    const shown = await view(db, OPEN);
    expect(shown.rankingText).toBe("Ranked by wins, then points difference, then fewest doubles. Every total is divided by the number of matches fought. If still level: a tie-break match.");
    // Averaged, wins get a column of their own, per match fought.
    expect(shown.columns.map((column) => column.label)).toEqual(["Wins", "Diff", "Doubles"]);
    const table = shown.pools[0].rows;
    // a1: 2 wins, +9. a2: 2 wins, +2. a3: 1 win, -2, 2 doubles. a4: 1 win,
    // -9, 2 doubles. Each fought 3, and every total is per match.
    expect(table.map((row) => [row.fighter.id, row.wins, ...row.values])).toEqual([
      [a1, 2, "0.67", "3", "0"],
      [a2, 2, "0.67", "0.67", "0"],
      [a3, 1, "0.33", "-0.67", "0.67"],
      [a4, 1, "0.33", "-3", "0.67"],
    ]);
  });
});

describe("who advances", () => {
  it("cannot be confirmed until every pool match has a confirmed result", async () => {
    const pools = await drawnAndListed();
    expect((await view(db, OPEN)).advance).toMatchObject({ ready: false, waitingFor: ["12 pool matches still have no confirmed result."] });
    await beats(db, OPEN, "pool", pools.a[0], pools.a[1]);
    const shown = await view(db, OPEN);
    expect(shown.advance?.waitingFor).toEqual(["11 pool matches still have no confirmed result."]);
    await expect(confirmAdvancement(db, OPEN, { ringNumber: 1, expect: shown.advance?.expect ?? [] })).rejects.toThrow(/cannot be made yet. 11 pool matches/);
    expect(await db.match.count({ where: { stage: "bracket" } })).toBe(0);
  });

  it("shows the overall standings, the seeds and how the cut was made, then makes the bracket only when confirmed", async () => {
    const pools = await drawnAndListed();
    await playPools(pools);
    const shown = await view(db, OPEN);
    const [a1, a2, a3] = pools.a;
    const [b1, b2] = pools.b;
    // Both pool winners have three wins. Pool A's winners hit more cleanly.
    expect(shown.overall?.slice(0, 5).map((row) => row.fighter.id)).toEqual([a1, b1, a2, b2, a3]);
    expect(shown.advance).toMatchObject({ kind: "fromPools", ready: true, waitingFor: [], openTies: [], expect: [a1, b1, a2, b2] });
    expect(shown.advance?.advancers.map((item) => [item.seed, item.from])).toEqual([
      [1, "Pool A, place 1"],
      [2, "Pool B, place 1"],
      [3, "Pool A, place 2"],
      [4, "Pool B, place 2"],
    ]);
    const nameOf = (id: string) => shown.entrants.find((entrant) => entrant.id === id)?.name;
    expect(shown.advance?.cutNotes).toEqual([`Overall: ${nameOf(b2)} goes through ahead of ${nameOf(a3)} on wins minus losses (0.33 against -0.33).`]);
    expect(shown.advance?.bracketSummary).toBe("4 people in a bracket of 4. There is a bronze match.");
    expect(shown.advance?.firstRound).toEqual([`${nameOf(a1)} (seed 1) against ${nameOf(b2)} (seed 4)`, `${nameOf(b1)} (seed 2) against ${nameOf(a2)} (seed 3)`]);
    // Nothing has advanced yet.
    expect(shown.advanced).toBe(false);
    expect(await db.match.count({ where: { stage: "bracket" } })).toBe(0);

    await confirmAdvancement(db, OPEN, { ringNumber: 3, expect: shown.advance?.expect ?? [] });
    const after = await view(db, OPEN);
    expect(after).toMatchObject({ advanced: true, advance: null, bracketRing: 3, canUndoBracket: true });
    expect(after.bracketNotes).toEqual(shown.advance?.cutNotes);
    const semis = await stageMatches(db, OPEN, "bracket");
    expect(semis.map((match) => [match.round, match.slot, match.redFighterId, match.blueFighterId, match.ring.number])).toEqual([
      [4, 0, a1, b2, 3],
      [4, 1, b1, a2, 3],
    ]);
    expect((await loadDeskData(db, "desk")).divisions.find((division) => division.id === OPEN)?.progress).toBe("Bracket made");
    await expect(confirmAdvancement(db, OPEN, { ringNumber: 3, expect: [a1, b1, a2, b2] })).rejects.toThrow(/already been made/);
  });

  it("refuses a confirmation made from standings that have since changed", async () => {
    const pools = await drawnAndListed();
    await playPools(pools);
    const shown = await view(db, OPEN);
    const stale = [...(shown.advance?.expect ?? [])].reverse();
    await expect(confirmAdvancement(db, OPEN, { ringNumber: 3, expect: stale })).rejects.toThrow(/standings have changed since this page was read/);
    expect((await view(db, OPEN)).advanced).toBe(false);
  });

  it("takes a number from each pool when the division says so", async () => {
    await setDivisionFormat(db, OPEN, { advanceMode: "perPool", advanceCount: 1 });
    const pools = await drawnAndListed();
    await playPools(pools);
    const shown = await view(db, OPEN);
    expect(shown.advance?.expect).toEqual([pools.a[0], pools.b[0]]);
    expect(shown.advance?.bracketSummary).toBe("2 people in a bracket of 2.");
    expect(shown.advance?.cutNotes).toHaveLength(2);
    expect(shown.advance?.cutNotes[0]).toMatch(/^Pool A: .* goes through ahead of .* on wins minus losses \(1 against 0\.33\)\.$/);
  });

  it("stops at a tie across the cut, shows it plainly, and settles it by lots only when the organiser draws them", async () => {
    const pools = await drawnAndListed();
    // The same results in both pools, so each place in pool A is level
    // with the same place in pool B. The best four overall cuts between
    // the two runners up... who are level with nobody else, so the cut is
    // clean, but the two pool winners are level, and so are the runners up.
    await playPools(pools, 3, 3);
    await setDivisionFormat(db, OPEN, { advanceCount: 3 });
    const shown = await view(db, OPEN);
    const nameOf = (id: string) => shown.entrants.find((entrant) => entrant.id === id)?.name ?? "";
    expect(shown.advance?.ready).toBe(false);
    expect(shown.advance?.openTies).toHaveLength(2);
    const sortedNames = (ids: string[]) => ids.map(nameOf).sort();
    expect(shown.advance?.openTies.join(" ")).toContain("are level on everything, and not all of them can go through.");
    expect(shown.advance?.openTies.join(" ")).toContain("They all go through, but their order in the bracket is not settled.");
    expect(shown.advance?.waitingFor).toEqual(["2 ties have to be settled first."]);
    expect(shown.overall?.slice(0, 4).map((row) => [row.rank, row.tied])).toEqual([
      [1, true],
      [1, true],
      [3, true],
      [3, true],
    ]);
    await expect(confirmAdvancement(db, OPEN, { ringNumber: 1, expect: shown.advance?.expect ?? [] })).rejects.toThrow(/2 ties have to be settled first/);

    const message = await drawLots(db, OPEN);
    expect(message).toMatch(/^Lots were drawn for /);
    const settled = await view(db, OPEN);
    expect(settled.advance).toMatchObject({ ready: true, openTies: [] });
    expect(settled.overall?.slice(0, 4).map((row) => [row.rank, row.tied, row.placedBy])).toEqual([
      [1, false, null],
      [2, false, "Placed by drawing lots"],
      [3, false, null],
      [4, false, "Placed by drawing lots"],
    ]);
    expect(sortedNames(settled.advance?.expect.slice(0, 2) ?? [])).toEqual(sortedNames([pools.a[0], pools.b[0]]));
    expect(settled.advance?.cutNotes[0]).toMatch(/by drawing lots\. They were level on everything else\.$/);
    // The lots are kept: reading the page again gives the same order.
    expect((await view(db, OPEN)).advance?.expect).toEqual(settled.advance?.expect);
    await expect(drawLots(db, OPEN)).rejects.toThrow(/No ties are waiting/);
    await confirmAdvancement(db, OPEN, { ringNumber: 1, expect: settled.advance?.expect ?? [] });
    expect((await view(db, OPEN)).bracketNotes[0]).toMatch(/by drawing lots/);
  });

  it("does not let lots be drawn while a pool match is still to be decided", async () => {
    const pools = await drawnAndListed();
    await beats(db, OPEN, "pool", pools.a[0], pools.a[1]);
    await expect(drawLots(db, OPEN)).rejects.toThrow(/once every pool match has a confirmed result/);
  });

  it("settles a tie with a tie-break match, which changes nobody's totals", async () => {
    const pools = await drawnAndListed();
    await playPools(pools, 3, 3);
    await setDivisionFormat(db, OPEN, { advanceMode: "perPool", advanceCount: 2 });
    // The two pool winners are level overall, so their seeding is open.
    const before = await view(db, OPEN);
    expect(before.ties).toHaveLength(2);
    const message = await addTieBreakMatches(db, OPEN);
    expect(message).toBe("2 sudden death tie-break matches were added. The tie is settled when their results are confirmed.");
    await expect(addTieBreakMatches(db, OPEN)).rejects.toThrow(/already on a ring/);
    // Sudden death matches unless the organiser asks for full ones.
    expect((await db.match.findMany({ where: { eventId: OPEN, stage: "tiebreak" } })).every((match) => match.suddenDeath)).toBe(true);
    const waiting = await view(db, OPEN);
    expect(waiting.advance?.waitingFor).toContain("2 tie-break matches have not been fought yet.");
    expect(waiting.tieBreaksOpen).toBe(2);

    const tieBreaks = await stageMatches(db, OPEN, "tiebreak");
    expect(tieBreaks).toHaveLength(2);
    const winners = await matchBetween(db, OPEN, "tiebreak", pools.a[0], pools.b[0]);
    expect(winners.poolId).toBeNull();
    expect((await loadRingSnapshot(db, winners.ring.number, NOW))?.matches.find((match) => match.id === winners.id)?.stage).toBe("Tie-break match");
    await beats(db, OPEN, "tiebreak", pools.b[0], pools.a[0], 4);
    await beats(db, OPEN, "tiebreak", pools.a[1], pools.b[1], 4);

    const settled = await view(db, OPEN);
    expect(settled.advance).toMatchObject({ ready: true, expect: [pools.b[0], pools.a[0], pools.a[1], pools.b[1]] });
    expect(settled.overall?.slice(0, 2).map((row) => [row.fighter.id, row.fought, row.wins, row.placedBy])).toEqual([
      [pools.b[0], 3, 3, null],
      [pools.a[0], 3, 3, "Placed by a tie-break match"],
    ]);
  });

  it("makes full tie-break matches when the organiser asks for them", async () => {
    const pools = await drawnAndListed();
    await playPools(pools, 3, 3);
    await setDivisionFormat(db, OPEN, { advanceMode: "perPool", advanceCount: 2 });
    expect(await addTieBreakMatches(db, OPEN, { suddenDeath: false })).toBe("2 tie-break matches were added. The tie is settled when their results are confirmed.");
    const made = await db.match.findMany({ where: { eventId: OPEN, stage: "tiebreak" } });
    expect(made.map((match) => match.suddenDeath)).toEqual([false, false]);
    // A tie-break match needs a winner, so a level one goes to sudden death.
    const snapshot = await loadRingSnapshot(db, (await db.ring.findUniqueOrThrow({ where: { id: made[0].ringId } })).number, NOW);
    expect(snapshot?.matches.find((match) => match.id === made[0].id)).toMatchObject({ needsWinner: true, suddenDeathOnly: false });
  });

  it("can be taken back until a bracket match starts", async () => {
    const pools = await bracketMade();
    await undoAdvancement(db, OPEN);
    const shown = await view(db, OPEN);
    expect(shown).toMatchObject({ advanced: false, bracket: null, bracketNotes: [] });
    expect(shown.advance?.ready).toBe(true);
    expect(await db.match.count({ where: { stage: "bracket" } })).toBe(0);
    expect(await db.entry.count({ where: { bracketSlot: { not: null } } })).toBe(0);

    await confirmAdvancement(db, OPEN, { ringNumber: 3, expect: shown.advance?.expect ?? [] });
    await beats(db, OPEN, "bracket", pools.a[0], pools.b[1]);
    await expect(undoAdvancement(db, OPEN)).rejects.toThrow(/A bracket match has already started/);
    expect((await view(db, OPEN)).canUndoBracket).toBe(false);
  });

  it("keeps a pool match from being reopened once the bracket has been made, and allows it after the bracket is taken back", async () => {
    const pools = await bracketMade();
    const poolMatch = await matchBetween(db, OPEN, "pool", pools.a[0], pools.a[1]);
    await expect(reopenMatch(db, poolMatch.id)).rejects.toThrow(/bracket has been made from the pool tables/);
    await undoAdvancement(db, OPEN);
    expect(await reopenMatch(db, poolMatch.id)).toMatch(/^The match is open again/);
    expect((await view(db, OPEN)).advance?.waitingFor).toEqual(["1 pool match still has no confirmed result."]);
  });

  it("sets drawn lots aside when a pool match is reopened, because the tables may change", async () => {
    const pools = await drawnAndListed();
    await playPools(pools, 3, 3);
    await drawLots(db, OPEN);
    expect(await db.entry.count({ where: { eventId: OPEN, lots: { not: null } } })).toBeGreaterThan(0);
    const poolMatch = await matchBetween(db, OPEN, "pool", pools.a[0], pools.a[1]);
    expect(await reopenMatch(db, poolMatch.id)).toMatch(/Lots that had been drawn .* were set aside/);
    expect(await db.entry.count({ where: { eventId: OPEN, lots: { not: null } } })).toBe(0);
  });
});

describe("the bracket", () => {
  it("names its matches on the scorekeeper and the scoreboard, and needs a winner", async () => {
    await bracketMade();
    const snapshot = await loadRingSnapshot(db, 3, NOW);
    const semi = snapshot?.matches.find((match) => match.stage === "Semi-final");
    expect(semi).toMatchObject({ division: "Try-it longsword", needsWinner: true });
    const desk = await loadDeskData(db, "desk");
    expect(desk.rings[2].matches.filter((match) => match.stage === "Semi-final")).toHaveLength(2);
  });

  it("moves each winner on by themselves, and makes the bronze match and the final when both semi-finals are confirmed", async () => {
    const pools = await bracketMade();
    const [a1, a2] = pools.a;
    const [b1, b2] = pools.b;
    await beats(db, OPEN, "bracket", a1, b2);
    // One semi-final is not enough to make the final.
    expect(await db.match.count({ where: { eventId: OPEN, stage: "bracket", round: 2 } })).toBe(0);
    let bracket = (await view(db, OPEN)).bracket;
    expect(bracket?.rounds.map((round) => round.name)).toEqual(["Semi-finals", "Final"]);
    expect(bracket?.rounds[1].matches[0]).toMatchObject({
      status: "waiting",
      red: { fighter: { id: a1 }, seed: 1 },
      blue: { fighter: null, from: "Winner of semi-final 2" },
    });
    expect(bracket?.bronze).toMatchObject({ status: "waiting", red: { fighter: { id: b2 } }, blue: { fighter: null, from: "Loser of semi-final 2" } });

    await beats(db, OPEN, "bracket", a2, b1);
    const final = await matchBetween(db, OPEN, "bracket", a1, a2);
    const bronze = await matchBetween(db, OPEN, "bronze", b2, b1);
    expect(final).toMatchObject({ round: 2, slot: 0, redFighterId: a1, blueFighterId: a2, status: "queued" });
    expect(final.ring.number).toBe(3);
    // The bronze match is fought before the final.
    expect(bronze.position).toBeLessThan(final.position);
    const snapshot = await loadRingSnapshot(db, 3, NOW);
    expect(snapshot?.matches.filter((match) => match.stage).map((match) => match.stage)).toEqual(["Bronze match", "Final"]);
    bracket = (await view(db, OPEN)).bracket;
    expect(bracket?.rounds[0].matches.map((match) => [match.status, match.winner, match.score])).toEqual([
      ["finished", "red", { red: 3, blue: 0 }],
      ["finished", "blue", { red: 0, blue: 3 }],
    ]);
    expect(bracket?.rounds[1].matches[0]).toMatchObject({ status: "ready", ringNumber: 3 });
  });

  it("moves the recorded winner on after a forfeit, and after a match a fighter could not continue", async () => {
    const pools = await bracketMade();
    const [a1, a2] = pools.a;
    const [b1, b2] = pools.b;
    const first = await matchBetween(db, OPEN, "bracket", a1, b2);
    await playMatch(db, first.id, { forfeitBy: first.redFighterId === a1 ? "red" : "blue" });
    const second = await matchBetween(db, OPEN, "bracket", b1, a2);
    const b1Side = second.redFighterId === b1 ? "red" : "blue";
    const a2Side = b1Side === "red" ? "blue" : "red";
    // b1 is ahead when a2... no: b1 cannot continue, and the referee gives it to a2.
    await playMatch(db, second.id, { [b1Side]: 2, couldNotContinue: { side: b1Side, winner: a2Side } });
    const final = await matchBetween(db, OPEN, "bracket", b2, a2);
    expect([final.redFighterId, final.blueFighterId]).toEqual([b2, a2]);
    const bronze = await matchBetween(db, OPEN, "bronze", a1, b1);
    expect(bronze.stage).toBe("bronze");
  });

  it("does not make a match twice when a result is sent again", async () => {
    const pools = await bracketMade();
    await beats(db, OPEN, "bracket", pools.a[0], pools.b[1]);
    await beats(db, OPEN, "bracket", pools.a[1], pools.b[0]);
    const { makeBracketMatches } = await import("./bracket-matches");
    expect(await makeBracketMatches(db, OPEN)).toBe(0);
    expect(await db.match.count({ where: { eventId: OPEN, stage: { in: ["bracket", "bronze"] } } })).toBe(4);
  });

  it("holds everyone back when a bracket match is confirmed with no winner, and says so", async () => {
    const pools = await bracketMade();
    const semi = await matchBetween(db, OPEN, "bracket", pools.a[0], pools.b[1]);
    await playMatch(db, semi.id, { red: 2, blue: 2 });
    await beats(db, OPEN, "bracket", pools.a[1], pools.b[0]);
    expect(await db.match.count({ where: { eventId: OPEN, stage: "bracket", round: 2 } })).toBe(0);
    const shown = await view(db, OPEN);
    expect(shown.notes.join(" ")).toMatch(/Semi-final: .* was confirmed with no winner\. Nobody moves on from it\. Reopen it below/);
    expect(shown.bracket?.rounds[0].matches[0]).toMatchObject({ status: "finished", winner: null });
    // Reopened and decided, the final is made.
    await reopenMatch(db, semi.id);
    const { receiveEntries } = await import("./receive");
    await receiveEntries(db, {
      ringNumber: 3,
      deviceId: null,
      sentAt: 0,
      entries: [
        { id: "decide-semi-0001", matchId: semi.id, kind: "hit", side: "red", categoryId: "low", clockMs: 9_000, createdAt: 0 },
        { id: "decide-semi-0002", matchId: semi.id, kind: "result", clockMs: 9_000, createdAt: 0 },
      ],
      now: NOW + 9_000_000,
    });
    expect(await db.match.count({ where: { eventId: OPEN, stage: "bracket", round: 2 } })).toBe(1);
    expect((await view(db, OPEN)).notes).toEqual([]);
  });

  describe("reopening a bracket match", () => {
    it("takes the wrongly advanced fighter back out while the next match has not started", async () => {
      const pools = await bracketMade();
      const [a1, a2] = pools.a;
      const [b1, b2] = pools.b;
      await beats(db, OPEN, "bracket", a1, b2);
      await beats(db, OPEN, "bracket", a2, b1);
      const semi = await matchBetween(db, OPEN, "bracket", a1, b2);
      const message = await reopenMatch(db, semi.id);
      expect(message).toMatch(/were taken off the list until this match is decided again\.$/);
      // The final and the bronze match are gone: nobody is through from this semi-final.
      expect(await db.match.count({ where: { eventId: OPEN, stage: "bronze" } })).toBe(0);
      expect(await db.match.count({ where: { eventId: OPEN, stage: "bracket", round: 2 } })).toBe(0);
      const bracket = (await view(db, OPEN)).bracket;
      expect(bracket?.rounds[1].matches[0]).toMatchObject({ red: { fighter: null, from: "Winner of semi-final 1" }, blue: { fighter: { id: a2 } } });
      // Decided the other way, the other fighter goes through. The match
      // carries on from 3 to 0, so the other fighter needs more than three.
      await beats(db, OPEN, "bracket", b2, a1, 5);
      const final = await matchBetween(db, OPEN, "bracket", b2, a2);
      expect(final.round).toBe(2);
      expect((await matchBetween(db, OPEN, "bronze", a1, b1)).stage).toBe("bronze");
    });

    it("is refused once the following match has started", async () => {
      const pools = await bracketMade();
      const [a1, a2] = pools.a;
      const [b1, b2] = pools.b;
      await beats(db, OPEN, "bracket", a1, b2);
      await beats(db, OPEN, "bracket", a2, b1);
      const bronze = await matchBetween(db, OPEN, "bronze", b2, b1);
      const { receiveEntries } = await import("./receive");
      await receiveEntries(db, {
        ringNumber: 3,
        deviceId: null,
        sentAt: 0,
        entries: [{ id: "bronze-start-0001", matchId: bronze.id, kind: "clock_start", clockMs: 0, createdAt: 0 }],
        now: NOW + 9_000_000,
      });
      const semi = await matchBetween(db, OPEN, "bracket", a1, b2);
      await expect(reopenMatch(db, semi.id)).rejects.toThrow(/The match that follows this one \(.* against .*\) has already started, so this result stands\./);
      // Nothing was taken away.
      expect(await db.match.count({ where: { eventId: OPEN, stage: { in: ["bracket", "bronze"] } } })).toBe(4);
      expect((await db.match.findUniqueOrThrow({ where: { id: semi.id } })).status).toBe("finished");
    });

    it("is allowed for the final, which nothing follows", async () => {
      const pools = await bracketMade();
      const [a1, a2] = pools.a;
      const [b1, b2] = pools.b;
      await beats(db, OPEN, "bracket", a1, b2);
      await beats(db, OPEN, "bracket", a2, b1);
      await beats(db, OPEN, "bracket", a1, a2);
      const final = await matchBetween(db, OPEN, "bracket", a1, a2);
      expect(await reopenMatch(db, final.id)).toBe("The match is open again. It is back on its ring's scorekeeper screen.");
      expect(await db.match.count({ where: { eventId: OPEN, stage: "bronze" } })).toBe(1);
    });
  });
});

describe("final placings", () => {
  async function playedToTheEnd() {
    const pools = await bracketMade();
    const [a1, a2, a3, a4] = pools.a;
    const [b1, b2, b3, b4] = pools.b;
    await beats(db, OPEN, "bracket", a1, b2);
    await beats(db, OPEN, "bracket", a2, b1);
    await beats(db, OPEN, "bronze", b1, b2);
    return { a1, a2, a3, a4, b1, b2, b3, b4 };
  }

  it("are not given until the last match is confirmed", async () => {
    const { a1, a2 } = await playedToTheEnd();
    expect((await view(db, OPEN)).placings).toBeNull();
    await expect(markDivisionFinal(db, OPEN, true)).rejects.toThrow(/not known until the division's last match/);
    await beats(db, OPEN, "bracket", a2, a1);
    expect((await view(db, OPEN)).placings).not.toBeNull();
  });

  it("give first, second, third and fourth, then the rest in pool order, and are provisional until marked final", async () => {
    const { a1, a2, a3, a4, b1, b2, b3, b4 } = await playedToTheEnd();
    await beats(db, OPEN, "bracket", a2, a1);
    const shown = await view(db, OPEN);
    expect(shown.final).toBe(false);
    expect(shown.placings?.map((item) => [item.place, item.shared, item.fighter.id])).toEqual([
      [1, false, a2],
      [2, false, a1],
      [3, false, b1],
      [4, false, b2],
      // Third in each pool on one win, pool A's with more clean hits.
      [5, false, a3],
      [6, false, b3],
      // Last in each pool lost every match without a hit: nothing
      // separates them, so they share seventh place.
      ...[a4, b4].sort().map((id) => [7, true, id]),
    ]);
    await markDivisionFinal(db, OPEN, true);
    expect(await view(db, OPEN)).toMatchObject({ final: true, canUndoBracket: false });
    expect((await loadDeskData(db, "desk")).divisions.find((division) => division.id === OPEN)?.progress).toBe("Final");
    // A final division's results stand until that is taken back.
    const final = await matchBetween(db, OPEN, "bracket", a1, a2);
    await expect(reopenMatch(db, final.id)).rejects.toThrow(/has been marked final, so its results stand/);
    await markDivisionFinal(db, OPEN, false);
    expect((await view(db, OPEN)).final).toBe(false);
    await reopenMatch(db, final.id);
    expect((await view(db, OPEN)).placings).toBeNull();
  });

  it("give two thirds when the division has no bronze match", async () => {
    await setDivisionFormat(db, OPEN, { bronzeMatch: false });
    const pools = await bracketMade();
    const [a1, a2] = pools.a;
    const [b1, b2] = pools.b;
    await beats(db, OPEN, "bracket", a1, b2);
    await beats(db, OPEN, "bracket", a2, b1);
    expect(await db.match.count({ where: { eventId: OPEN, stage: "bronze" } })).toBe(0);
    await beats(db, OPEN, "bracket", a1, a2);
    const shown = await view(db, OPEN);
    expect(shown.bracket?.bronze).toBeNull();
    expect(shown.placings?.slice(0, 5).map((item) => [item.place, item.shared, item.fighter.id])).toEqual([
      [1, false, a1],
      [2, false, a2],
      [3, true, b1],
      [3, true, b2],
      [5, false, pools.a[2]],
    ]);
  });

  it("come from the pool tables in a division with pools only", async () => {
    await setDivisionFormat(db, OPEN, { format: "poolsOnly" });
    const pools = await drawnAndListed();
    expect((await view(db, OPEN)).advance).toBeNull();
    await playPools(pools);
    const shown = await view(db, OPEN);
    expect(shown.placings?.map((item) => [item.place, item.fighter.id])).toEqual([
      [1, pools.a[0]],
      [2, pools.b[0]],
      [3, pools.a[1]],
      [4, pools.b[1]],
      [5, pools.a[2]],
      [6, pools.b[2]],
      ...[pools.a[3], pools.b[3]].sort().map((id) => [7, id]),
    ]);
    await expect(confirmAdvancement(db, OPEN, { ringNumber: 1, expect: [] })).rejects.toThrow(/pools only/);
    await markDivisionFinal(db, OPEN, true);
    expect((await view(db, OPEN)).final).toBe(true);
  });

  it("show shared places in a pools-only division until lots are drawn", async () => {
    await setDivisionFormat(db, OPEN, { format: "poolsOnly" });
    const pools = await drawnAndListed();
    await playPools(pools, 3, 3);
    const level = await view(db, OPEN);
    expect(level.placings?.slice(0, 2).map((item) => [item.place, item.shared])).toEqual([
      [1, true],
      [1, true],
    ]);
    expect(level.ties).toHaveLength(4);
    expect(level.ties[0]).toMatch(/are level on everything and share a place\.$/);
    await drawLots(db, OPEN);
    expect((await view(db, OPEN)).placings?.map((item) => [item.place, item.shared])).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((place) => [place, false]));
  });
});

describe("a division with elimination only", () => {
  it("seeds people with a seed number first and draws the rest, the same way each time until drawn again", async () => {
    await setEntrySeed(db, WOMENS, "demo-fighter-9", 1);
    await setEntrySeed(db, WOMENS, "demo-fighter-12", 2);
    const first = await view(db, WOMENS);
    expect(first.advance).toMatchObject({ kind: "direct", ready: true });
    expect(first.advance?.expect.slice(0, 2)).toEqual(["demo-fighter-9", "demo-fighter-12"]);
    expect(first.advance?.expect).toHaveLength(7);
    expect(first.advance?.bracketSummary).toBe("7 people in a bracket of 8. The top seed has a bye in the first round. There is no bronze match: both beaten semi-finalists are third.");
    expect(first.advance?.firstRound[0]).toBe("Freya Lindqvist (seed 1) has a bye");
    expect((await view(db, WOMENS)).advance?.expect).toEqual(first.advance?.expect);

    const orders = new Set<string>();
    for (let turn = 0; turn < 6; turn++) {
      await redrawSeeding(db, WOMENS);
      const again = await view(db, WOMENS);
      expect(again.advance?.expect.slice(0, 2)).toEqual(["demo-fighter-9", "demo-fighter-12"]);
      orders.add(again.advance?.expect.join(",") ?? "");
    }
    expect(orders.size).toBeGreaterThan(1);
    await redrawSeeding(db, WOMENS, 5150);
    expect((await view(db, WOMENS)).advance?.drawNumber).toBe(5150);
    await expect(redrawSeeding(db, OPEN)).rejects.toThrow(/comes from its pool tables/);
  });

  it("gives the top seed a bye, plays to the final, and gives two thirds", async () => {
    await setEntrySeed(db, WOMENS, "demo-fighter-9", 1);
    await redrawSeeding(db, WOMENS, 5150);
    const shown = await view(db, WOMENS);
    const seeds = shown.advance?.expect ?? [];
    await confirmAdvancement(db, WOMENS, { ringNumber: 2, expect: seeds });
    const bracket = (await view(db, WOMENS)).bracket;
    expect(bracket?.size).toBe(8);
    expect(bracket?.rounds.map((round) => [round.name, round.matches.length])).toEqual([
      ["Quarter-finals", 4],
      ["Semi-finals", 2],
      ["Final", 1],
    ]);
    expect(bracket?.rounds[0].matches[0]).toMatchObject({ status: "bye", red: { fighter: { id: "demo-fighter-9" }, seed: 1 }, blue: { fighter: null, from: "Bye" } });
    // Three quarter-finals are fought. The top seed is already in a semi-final.
    const quarters = await stageMatches(db, WOMENS, "bracket");
    expect(quarters).toHaveLength(3);
    expect(quarters.map((match) => match.round)).toEqual([8, 8, 8]);
    expect(bracket?.rounds[1].matches[0].red).toMatchObject({ fighter: { id: "demo-fighter-9" } });

    // The better seed wins every match.
    const seedOf = new Map(seeds.map((id, index) => [id, index + 1]));
    for (let turn = 0; turn < 10; turn++) {
      const open = (await stageMatches(db, WOMENS, "bracket")).filter((match) => match.status === "queued");
      if (open.length === 0) break;
      for (const match of open) {
        const redWins = (seedOf.get(match.redFighterId) ?? 99) < (seedOf.get(match.blueFighterId) ?? 99);
        await playMatch(db, match.id, redWins ? { red: 3 } : { blue: 3 });
      }
    }
    expect(await db.match.count({ where: { eventId: WOMENS, stage: "bracket" } })).toBe(6);
    expect(await db.match.count({ where: { eventId: WOMENS, stage: "bronze" } })).toBe(0);
    const done = await view(db, WOMENS);
    expect(done.placings?.map((item) => [item.place, item.shared, item.fighter.id])).toEqual([
      [1, false, seeds[0]],
      [2, false, seeds[1]],
      [3, true, seeds[2]],
      [3, true, seeds[3]],
      [5, false, seeds[4]],
      [6, false, seeds[5]],
      [7, false, seeds[6]],
    ]);
  });
});

describe("made-up results", () => {
  it("fill in the rest of a pool, so the bracket can be reached quickly", async () => {
    const pools = await drawnAndListed();
    await beats(db, OPEN, "pool", pools.a[0], pools.a[1]);
    expect(await fillPoolWithMadeUpResults(db, OPEN, 1, NOW)).toBe("Pool A: 5 matches were given made-up results.");
    expect(await fillPoolWithMadeUpResults(db, OPEN, 2, NOW)).toBe("Pool B: 6 matches were given made-up results.");
    expect(await fillPoolWithMadeUpResults(db, OPEN, 2, NOW)).toBe("Pool B has no matches left to fill in.");
    const shown = await view(db, OPEN);
    expect(shown.poolsComplete).toBe(true);
    expect(shown.pools.map((pool) => [pool.done, pool.total])).toEqual([
      [6, 6],
      [6, 6],
    ]);
    // The match scored by hand kept its own result.
    const byHand = await matchBetween(db, OPEN, "pool", pools.a[0], pools.a[1]);
    expect([byHand.redScore, byHand.blueScore].sort()).toEqual([0, 3]);
    // Every made-up match has a real record behind it, not a typed total.
    const made = (await stageMatches(db, OPEN, "pool")).filter((match) => match.id !== byHand.id);
    for (const match of made) {
      expect(match.status).toBe("finished");
      expect(await db.exchange.count({ where: { matchId: match.id } })).toBeGreaterThan(2);
    }
  });

  it("exist only for the made-up tournament", async () => {
    const rules = await db.ruleSet.findFirstOrThrow();
    await addDivision(db, { name: "Real division", ruleSetId: rules.id, format: "poolsOnly" });
    const real = await db.event.findFirstOrThrow({ where: { name: "Real division" } });
    for (const name of ["Ann", "Ben", "Cat", "Dee"]) await addPerson(db, { name, club: "", eventId: real.id });
    // Nobody here has been checked in: this division draws everyone entered.
    await setDivisionCheckIn(db, real.id, { drawNeedsCheckIn: false });
    await acceptDraw(db, real.id, { poolCount: 1, drawNumber: 1 });
    await makePoolMatches(db, real.id);
    await expect(fillPoolWithMadeUpResults(db, real.id, 1)).rejects.toThrow(/only for the made-up tournament/);
    expect(await db.match.count({ where: { eventId: real.id, status: "finished" } })).toBe(0);
  });

  it("leave a match that is on now at a ring alone", async () => {
    await db.match.deleteMany({ where: { stage: null } });
    await drawnAndListed();
    const [first] = (await stageMatches(db, OPEN, "pool")).filter((match) => match.pool?.number === 1);
    const { receiveEntries } = await import("./receive");
    await receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: 0, entries: [{ id: "on-now-00000001", matchId: first.id, kind: "clock_start", clockMs: 0, createdAt: 0 }], now: NOW });
    expect(await fillPoolWithMadeUpResults(db, OPEN, 1, NOW)).toBe("Pool A: 5 matches were given made-up results. 1 match is on now at a ring: finish it there.");
    expect((await db.match.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("queued");
  });
});

describe("the made-up tournament", () => {
  it("can be loaded twice without duplicating anything, pools and brackets included", async () => {
    await bracketMade();
    const count = async () => ({
      events: await db.event.count(),
      people: await db.person.count(),
      entries: await db.entry.count(),
      pools: await db.pool.count(),
      matches: await db.match.count(),
    });
    const before = await count();
    expect(before).toMatchObject({ events: 3, people: 12, pools: 2, matches: 4 + 12 + 2 });
    await loadDemo(db);
    await loadDemo(db);
    expect(await count()).toEqual(before);
    expect((await view(db, OPEN)).advanced).toBe(true);
  });

  it("clears completely, pools and brackets included", async () => {
    await bracketMade();
    await clearDemo(db);
    expect(await db.match.count()).toBe(0);
    expect(await db.pool.count()).toBe(0);
    expect(await db.entry.count()).toBe(0);
    expect(await db.person.count()).toBe(0);
    expect((await db.event.findMany()).map((event) => event.name)).toEqual(["Open"]);
  });
});

describe("the results file", () => {
  it("has the placings, the pool tables and every match with its score and how it ended", async () => {
    const pools = await bracketMade();
    const [a1, a2] = pools.a;
    const [b1, b2] = pools.b;
    await db.person.update({ where: { id: a1 }, data: { hemaRatingsId: "RATINGS-1001", ratingsConsent: true } });
    const semi = await matchBetween(db, OPEN, "bracket", a1, b2);
    const a1Side = semi.redFighterId === a1 ? "red" : "blue";
    await playMatch(db, semi.id, { [a1Side]: 2, couldNotContinue: { side: a1Side === "red" ? "blue" : "red", winner: a1Side, note: "PRIVATE-NOTE for the organiser" } });
    await beats(db, OPEN, "bracket", a2, b1);
    await beats(db, OPEN, "bronze", b1, b2);
    await beats(db, OPEN, "bracket", a1, a2, 4);

    const file = await divisionResultsCsv(db, OPEN);
    expect(file.fileName).toBe("try-it-longsword-results.csv");
    const rows = parseCsv(file.text);
    const nameOf = async (id: string) => (await db.person.findUniqueOrThrow({ where: { id } })).name;
    expect(rows.slice(0, 7)).toEqual([
      ["Event", "Test event"],
      ["Division", "Try-it longsword"],
      // The day it is fought on: one day, today, for this event.
      ["Day", dateText(localDate(Date.now()))],
      ["Format", "Pools, then elimination"],
      ["Rule set", "Priority targets longsword (version 6)"],
      ["Pool ranking", "Ranked by wins minus losses, then clean exchanges minus dirty ones. Every total is divided by the number of matches fought. If still level: drawing lots."],
      ["Placings", "Provisional: the organiser has not marked this division final"],
    ]);
    expect(rows[7][0]).toBe("Note");

    const start = (title: string) => rows.findIndex((row) => row.length === 1 && row[0] === title);
    const placings = rows.slice(start("Placings") + 2, start("Pool tables")).filter((row) => row.length > 1);
    expect(placings.slice(0, 4)).toEqual([
      ["1st", "", await nameOf(a1), expect.any(String), ""],
      ["2nd", "", await nameOf(a2), expect.any(String), ""],
      ["3rd", "", await nameOf(b1), expect.any(String), ""],
      ["4th", "", await nameOf(b2), expect.any(String), ""],
    ]);
    expect(placings).toHaveLength(8);

    const header = rows[start("Pool tables") + 1];
    expect(header).toEqual(["pool", "place", "level with another", "name", "club", "fought", "wins", "losses", "draws", "points for", "points against", "doubles", "clean exchanges", "dirty exchanges", "Win diff", "Clean diff", "placed by"]);
    const table = rows.slice(start("Pool tables") + 2, start("Matches")).filter((row) => row.length > 1);
    expect(table).toHaveLength(8);
    expect(table[0].slice(0, 9)).toEqual(["Pool A", "1", "", await nameOf(a1), expect.any(String), "3", "3", "0", "0"]);
    // The ranking values are per match fought (3 matches).
    expect(table[0].slice(9)).toEqual(["9", "0", "0", "9", "0", "1", "3", ""]);

    const matchHeader = rows[start("Matches") + 1];
    const matches = rows.slice(start("Matches") + 2).map((row) => Object.fromEntries(matchHeader.map((key, index) => [key, row[index]])));
    // Twelve pool matches, two semi-finals, the bronze match and the final.
    expect(matches).toHaveLength(16);
    expect(matches.filter((match) => match.stage.startsWith("Pool")).length).toBe(12);
    expect(matches.map((match) => match.stage).slice(12)).toEqual(["Semi-final", "Semi-final", "Bronze match", "Final"]);
    const stopped = matches.find((match) => match["match id"] === semi.id);
    expect(stopped).toMatchObject({
      stage: "Semi-final",
      ring: "3",
      status: "finished",
      winner: await nameOf(a1),
      "ended by": "couldNotContinue",
      result: a1Side,
    });
    expect(stopped?.["how it ended"]).toMatch(/could not continue/);
    const final = matches[15];
    expect(final).toMatchObject({ stage: "Final", "red score": "4", "blue score": "0", result: "red", "ended by": "endedEarly", "rule set": "Priority targets longsword (version 6)", "red hema ratings id": "RATINGS-1001", "red ratings consent": "yes", "blue ratings consent": "" });
    expect(final.day).toBe(dateText(localDate(Date.now())));
    expect(final.started).toMatch(/^2026-11-/);
    expect(final.finished).toMatch(/^2026-11-/);
    // The organiser's private note is not in the file.
    expect(file.text).not.toContain("PRIVATE-NOTE");

    await markDivisionFinal(db, OPEN, true);
    expect(parseCsv((await divisionResultsCsv(db, OPEN)).text)[6]).toEqual(["Placings", "Final"]);
  });

  it("can be downloaded before anything has happened", async () => {
    const rows = parseCsv((await divisionResultsCsv(db, WOMENS)).text);
    // The made-up women's division fights in black and white.
    expect(rows[3]).toEqual(["Corners", "Black is the first corner (red in the data file), White the second (blue)"]);
    expect(rows[4]).toEqual(["Format", "Elimination only"]);
    expect(rows[7]).toEqual(["Placings", "Not decided yet"]);
  });

  it("names the day, and the bracket's own day, on an event of several days", async () => {
    await addDay(db, {});
    const days = (await loadDayContext(db)).days;
    await setDivisionDay(db, OPEN, { bracketDayId: days[1].id });
    const rows = parseCsv((await divisionResultsCsv(db, OPEN)).text);
    expect(rows[2]).toEqual(["Day", `Day 1, ${dateText(days[0].date)}`]);
    expect(rows[3]).toEqual(["Bracket day", `Day 2, ${dateText(days[1].date)}`]);
  });
});

describe("what the public is sent about a division", () => {
  it("has the pool tables while the pools are on, then the bracket and the placings", async () => {
    let state = (await loadPublicState(db, NOW)) as PublicState;
    // Nothing is listed for a division that has no pools and no bracket yet.
    expect(state.divisions).toEqual([]);

    const pools = await drawnAndListed();
    await beats(db, OPEN, "pool", pools.a[0], pools.a[1]);
    state = (await loadPublicState(db, NOW)) as PublicState;
    expect(state.divisions).toHaveLength(1);
    expect(state.divisions[0]).toMatchObject({ id: OPEN, name: "Try-it longsword", format: "Pools, then elimination", bracket: null, placings: null, final: false, finalAt: null });
    expect(state.divisions[0].columns.map((column) => column.label)).toEqual(["Win diff", "Clean diff"]);
    expect(state.divisions[0].pools.map((pool) => [pool.name, pool.ringNumber, pool.done, pool.total, pool.rows.length])).toEqual([
      ["Pool A", 1, 1, 6, 4],
      ["Pool B", 2, 0, 6, 4],
    ]);
    expect(state.divisions[0].pools[0].rows[0]).toEqual({
      fighter: { id: pools.a[0], name: expect.any(String), club: expect.any(String) },
      rank: 1,
      tied: false,
      fought: 1,
      wins: 1,
      losses: 0,
      draws: 0,
      values: ["1", "3"],
      placedBy: null,
    });
    // Matches on the rings say which pool they belong to.
    const stages = state.rings.flatMap((ring) => [ring.current, ...ring.waiting]).map((match) => match?.stage ?? null);
    expect(stages.filter((stage) => stage === "Pool A")).toHaveLength(5);
    expect(state.finished[0]).toMatchObject({ stage: "Pool A" });
  });

  it("never carries a private note or anything else kept for the organiser", async () => {
    const pools = await bracketMade();
    const [a1] = pools.a;
    const [, b2] = pools.b;
    await db.person.update({ where: { id: a1 }, data: { hemaRatingsId: "PRIVATE-RATINGS-7", noPhotos: true } });
    const semi = await matchBetween(db, OPEN, "bracket", a1, b2);
    const a1Side = semi.redFighterId === a1 ? "red" : "blue";
    await playMatch(db, semi.id, { [a1Side]: 2, couldNotContinue: { side: a1Side === "red" ? "blue" : "red", winner: a1Side, note: "PRIVATE-NOTE seen by the medic" } });
    const state = (await loadPublicState(db, NOW)) as PublicState;
    const text = JSON.stringify(state);
    expect(text).not.toContain("PRIVATE");
    expect(text).not.toContain("lots");
    expect(state.divisions[0].bracket?.rounds[0].matches[0]).toMatchObject({ status: "finished", winner: "red", score: { red: 2, blue: 0 } });
    // It is on the desk, where the organiser can read it.
    expect(JSON.stringify(await loadDeskData(db, "desk"))).toContain("PRIVATE-NOTE seen by the medic");
  });
});

describe("the made-up practice matches", () => {
  it("are taken off when the pools go on the rings, and only the untouched ones of that division", async () => {
    const before = await db.match.findMany({ where: { stage: null } });
    const openPractice = before.filter((match) => match.eventId === OPEN);
    const womensPractice = before.filter((match) => match.eventId === WOMENS);
    expect(openPractice.length).toBeGreaterThan(1);
    expect(womensPractice.length).toBeGreaterThan(0);
    const touched = openPractice[0];
    await db.match.update({ where: { id: touched.id }, data: { startedAt: new Date(NOW) } });

    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    const result = await makePoolMatches(db, OPEN);
    expect(result.practiceRemoved).toBe(openPractice.length - 1);

    const after = await db.match.findMany({ where: { stage: null } });
    expect(after.filter((match) => match.eventId === OPEN).map((match) => match.id)).toEqual([touched.id]);
    expect(after.filter((match) => match.eventId === WOMENS)).toHaveLength(womensPractice.length);
  });

  it("are taken off when an elimination-only bracket is made", async () => {
    const shown = await view(db, WOMENS);
    const removed = await confirmAdvancement(db, WOMENS, { ringNumber: 2, expect: shown.advance?.expect ?? [] });
    expect(removed).toBeGreaterThan(0);
    expect(await db.match.count({ where: { eventId: WOMENS, stage: null } })).toBe(0);
  });

  it("are never touched in a real division", async () => {
    await db.event.update({ where: { id: OPEN }, data: { isDemo: false } });
    await db.match.updateMany({ where: { eventId: OPEN }, data: { isDemo: false } });
    const count = await db.match.count({ where: { eventId: OPEN, stage: null } });
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: DRAW });
    const result = await makePoolMatches(db, OPEN);
    expect(result.practiceRemoved).toBe(0);
    expect(await db.match.count({ where: { eventId: OPEN, stage: null } })).toBe(count);
  });
});
