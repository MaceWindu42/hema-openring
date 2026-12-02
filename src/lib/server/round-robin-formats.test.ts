// A round robin and "Pools, then a final pool", made through the "Add a
// division" wizard's call and run from the draw to the final placings
// against a real (temporary) data file, with the made-up tournament loaded
// on three rings. The people are invented.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { checkData } from "../../../scripts/fake-website.mjs";
import { parseCsv } from "@/lib/csv";
import { SETUP_DEFAULTS, type DivisionSetup } from "@/lib/division-setup";
import { divisionSteps, drawBlocked, type DivisionFacts } from "@/lib/division-steps";
import { MADE_UP_FAMILY_NAMES, MADE_UP_FIRST_NAMES } from "@/lib/made-up-names";
import { beats, matchBetween, playMatch, stageMatches, view } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { createDivision, loadDeskData, reopenMatch } from "./desk";
import {
  acceptDraw,
  addTieBreakMatches,
  confirmAdvancement,
  divisionResultsCsv,
  drawLots,
  makePoolMatches,
  markDivisionFinal,
  previewDraw,
  setDivisionFormat,
  undoAdvancement,
  type DivisionView,
} from "./divisions";
import { loadPublicState } from "./public-state";
import { loadRingSnapshot } from "./ring-state";
import { buildObjects } from "./website-link/build";
import { withdrawFromDivision } from "./withdrawals";

let db: Db;
let ruleSetId: string;

beforeEach(async () => {
  db = await freshThreeRings();
  ruleSetId = (await db.ruleSet.findFirstOrThrow({ where: { builtIn: true } })).id;
});

afterAll(async () => {
  await closeDb();
});

// Invented people, one club for every three.
const invented = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ name: `${MADE_UP_FIRST_NAMES[index % MADE_UP_FIRST_NAMES.length]} ${MADE_UP_FAMILY_NAMES[index + 7]}`, club: index % 3 === 0 ? "Riverside Blades" : "" }));

// A division made the way the wizard makes it, with no gear check so the
// draw takes everyone entered.
async function wizard(name: string, format: DivisionSetup["format"], people: number, extra: Partial<DivisionSetup> = {}): Promise<string> {
  const made = await createDivision(db, {
    ...SETUP_DEFAULTS,
    name,
    dayId: null,
    ruleSetId,
    recordingLevel: null,
    format,
    gear: "none",
    ...extra,
    people: { personIds: [], added: invented(people) },
  });
  return made.id;
}

const factsOf = (shown: DivisionView): DivisionFacts => ({
  id: shown.id,
  format: shown.format,
  entered: shown.entrants.length,
  drawNeedsCheckIn: shown.checkIn.drawNeedsCheckIn,
  gearAtDoor: true,
  ready: shown.drawReady,
  notCheckedIn: 0,
  gearToPass: 0,
  poolsDrawn: shown.poolsDrawn,
  poolMatchesMade: shown.poolMatchesMade,
  poolsComplete: shown.poolsComplete,
  tieBreaksOpen: shown.tieBreaksOpen,
  advanced: shown.advanced,
  complete: shown.placings !== null,
  final: shown.final,
  poolDone: shown.pools.reduce((sum, pool) => sum + pool.done, 0),
  poolTotal: shown.pools.reduce((sum, pool) => sum + pool.total, 0),
  finalDone: shown.finalPool?.done ?? 0,
  finalTotal: shown.finalPool?.total ?? 0,
  finalTieBreaksOpen: shown.finalPool?.tieBreaksOpen ?? 0,
});
const stepsOf = async (eventId: string) => divisionSteps(factsOf(await view(db, eventId)));
const current = async (eventId: string) => (await stepsOf(eventId)).find((step) => step.state === "current")?.id ?? null;

// Everyone beats the people drawn after them, in every pool.
async function playPools(eventId: string, hits: (poolIndex: number) => number = (index) => 3 - index): Promise<void> {
  const shown = await view(db, eventId);
  for (const [index, pool] of shown.pools.entries()) {
    const members = pool.members.map((member) => member.id);
    for (let winner = 0; winner < members.length; winner++) {
      for (let loser = winner + 1; loser < members.length; loser++) await beats(db, eventId, "pool", members[winner], members[loser], hits(index));
    }
  }
}

describe("a round robin", () => {
  it("is one pool of everyone, survives the draw and a change of other settings, and is placed by its table", async () => {
    const id = await wizard("Round robin longsword", "roundRobin", 6);
    expect((await db.event.findUniqueOrThrow({ where: { id } })).format).toBe("roundRobin");
    const before = await view(db, id);
    expect(before.format).toBe("roundRobin");
    expect(before.advance).toBeNull();
    // Its steps never offer a bracket or anyone going through.
    expect((await stepsOf(id)).map((step) => step.id)).toEqual(["setup", "people", "checkIn", "draw", "poolMatches", "poolsDone", "final"]);
    expect((await stepsOf(id)).find((step) => step.id === "draw")?.label).toBe("Round robin drawn");

    // Asking for three pools still gives one: a round robin is one pool.
    const preview = await previewDraw(db, id, { poolCount: 3 });
    expect(preview.pools).toHaveLength(1);
    expect(preview.pools[0].members).toHaveLength(6);
    await acceptDraw(db, id, { poolCount: 3, drawNumber: preview.drawNumber });
    await setDivisionFormat(db, id, { spreadClubs: false, poolSize: 5 });
    await makePoolMatches(db, id);
    const drawn = await view(db, id);
    expect(drawn.format).toBe("roundRobin");
    expect(drawn.pools).toHaveLength(1);
    expect(drawn.locks.format).toMatch(/pools have been drawn/);
    const matches = await stageMatches(db, id, "pool");
    expect(matches).toHaveLength(15);
    // One pool is fought on one ring.
    expect(new Set(matches.map((match) => match.ring.number)).size).toBe(1);
    expect(await current(id)).toBe("poolsDone");

    await playPools(id);
    const done = await view(db, id);
    expect(done.poolsComplete).toBe(true);
    expect(done.placings?.map((item) => item.fighter.id)).toEqual(drawn.pools[0].members.map((member) => member.id));
    expect(await current(id)).toBe("final");
    await markDivisionFinal(db, id, true);
    expect(await current(id)).toBeNull();

    const publicDivision = (await loadPublicState(db, Date.now()))?.divisions.find((item) => item.id === id);
    expect(publicDivision?.format).toBe("Round robin");
    expect(publicDivision?.bracket).toBeNull();
    expect(publicDivision?.finalPool).toBeNull();
    const rows = parseCsv((await divisionResultsCsv(db, id)).text);
    expect(rows.some((row) => row.includes("Round robin"))).toBe(true);
    expect(rows.filter((row) => row[0] === "Pool A").length).toBeGreaterThanOrEqual(15);
  });

  it("takes up to 16 people, and says plainly why it will not draw more", async () => {
    const sixteen = await wizard("Sixteen", "roundRobin", 16);
    const preview = await previewDraw(db, sixteen, {});
    expect(preview.pools[0].members).toHaveLength(16);
    await acceptDraw(db, sixteen, { poolCount: 1, drawNumber: preview.drawNumber });
    await makePoolMatches(db, sixteen);
    expect(await stageMatches(db, sixteen, "pool")).toHaveLength(120);

    const seventeen = await wizard("Seventeen", "roundRobin", 17);
    await expect(previewDraw(db, seventeen, {})).rejects.toThrow("17 people would fight 136 matches, all on one ring. A round robin takes at most 16 people (120 matches).");
    const blocked = drawBlocked(factsOf(await view(db, seventeen)));
    expect(blocked?.reason).toMatch(/at most 16 people/);
    expect((await stepsOf(seventeen)).find((step) => step.id === "draw")?.blocked).not.toBeNull();
  });

  it("is a choice the desk's guide follows with no bracket step", async () => {
    const id = await wizard("Guided", "roundRobin", 4);
    const desk = await loadDeskData(db, "desk");
    const division = desk.divisions.find((item) => item.id === id);
    expect(division?.run).toMatchObject({ format: "roundRobin", pooled: true, bracketed: false, finalPool: false });
  });
});

describe("pools, then a final pool", () => {
  it("runs from the pools to the final pool's placings, with the final pool on its own ring and shown like any pool", async () => {
    const id = await wizard("Final pool longsword", "poolsThenFinalPool", 10, { advanceCount: 4 });
    expect((await stepsOf(id)).map((step) => step.id)).toEqual(["setup", "people", "checkIn", "draw", "poolMatches", "poolsDone", "advance", "finalPool", "final"]);
    await acceptDraw(db, id, { poolCount: 2, drawNumber: 424242 });
    await makePoolMatches(db, id);
    await playPools(id);
    const ready = await view(db, id);
    expect(ready.advanceText).toBe("The best 4 overall go on to the final pool");
    expect(ready.advance?.ready).toBe(true);
    expect(ready.advance?.bracketSummary).toBe(
      "4 people in the final pool: 6 matches, everyone against everyone, all on one ring. Its table decides 1st, 2nd, 3rd and onwards. Everyone else is placed after them by the pool standings.",
    );
    expect(ready.advance?.firstRound).toEqual([]);
    expect(await current(id)).toBe("advance");
    const finalists = ready.advance?.expect ?? [];
    expect(finalists).toHaveLength(4);

    await confirmAdvancement(db, id, { ringNumber: 2, expect: finalists });
    const drawn = await view(db, id);
    expect(drawn.advanced).toBe(true);
    expect(drawn.bracket).toBeNull();
    expect(drawn.finalPool?.name).toBe("Final pool");
    expect(drawn.finalPool?.rows.map((row) => row.fighter.id)).toEqual(finalists);
    expect(drawn.finalPool?.total).toBe(6);
    expect(drawn.bracketRingsText).toBe("The final pool is fought on ring 2.");
    expect(drawn.locks.format).toBe("The final pool has been drawn.");
    expect(await current(id)).toBe("finalPool");
    const finalMatches = await stageMatches(db, id, "finalPool");
    expect(finalMatches).toHaveLength(6);
    expect(finalMatches.every((match) => match.ring.number === 2)).toBe(true);
    // The scoreboard names the stage in plain words.
    const snapshot = await loadRingSnapshot(db, 2, Date.now());
    expect(snapshot?.matches.filter((match) => match.stage === "Final pool").length).toBeGreaterThan(0);
    expect(snapshot?.matches.find((match) => match.stage === "Final pool")?.needsWinner).toBe(false);
    // A pool match cannot be reopened while the final pool stands.
    const poolMatch = (await stageMatches(db, id, "pool"))[0];
    await expect(reopenMatch(db, poolMatch.id)).rejects.toThrow(/final pool has been drawn/);

    // The fourth seed wins everything, the others in seed order.
    const order = [finalists[3], finalists[0], finalists[1], finalists[2]];
    for (let winner = 0; winner < order.length; winner++) {
      for (let loser = winner + 1; loser < order.length; loser++) await beats(db, id, "finalPool", order[winner], order[loser]);
    }
    const done = await view(db, id);
    expect(done.finalPool?.complete).toBe(true);
    expect(done.placings?.slice(0, 4).map((item) => item.fighter.id)).toEqual(order);
    expect(done.placings).toHaveLength(10);
    // Everyone else follows by the pool standings: nobody from the final
    // pool below 4th, nobody else above 5th.
    expect(done.placings?.slice(4).every((item) => !finalists.includes(item.fighter.id) && item.place >= 5)).toBe(true);
    expect(await current(id)).toBe("final");

    // The public picture, the overview's tables and the live page read it.
    const shown = (await loadPublicState(db, Date.now()))?.divisions.find((item) => item.id === id);
    expect(shown?.format).toBe("Pools, then a final pool");
    expect(shown?.finalPool?.name).toBe("Final pool");
    expect(shown?.finalPool?.ringNumber).toBe(2);
    expect(shown?.finalPool?.done).toBe(6);

    // The results file: the final pool's table after the pools, and its
    // matches named "Final pool".
    const csv = parseCsv((await divisionResultsCsv(db, id)).text);
    expect(csv.some((row) => row.includes("Pools, then a final pool"))).toBe(true);
    const headings = csv.map((row) => row[0]);
    expect(headings.lastIndexOf("Final pool")).toBeGreaterThan(headings.indexOf("Pool B"));
    expect(csv.filter((row) => row[0] === "Final pool").length).toBeGreaterThanOrEqual(6);

    await markDivisionFinal(db, id, true);
    expect(await current(id)).toBeNull();
  });

  it("settles a tie across the cut first, then shares a tie for 1st until a sudden death tie-break settles it", async () => {
    const id = await wizard("Tied final", "poolsThenFinalPool", 8, { advanceCount: 3 });
    await acceptDraw(db, id, { poolCount: 2, drawNumber: 424242 });
    await makePoolMatches(db, id);
    // Both pools won by the same score: the second of each pool are level
    // across the cut for the third place.
    await playPools(id, () => 3);
    const tied = await view(db, id);
    expect(tied.advance?.ready).toBe(false);
    expect(tied.advance?.openTies).toHaveLength(1);
    await drawLots(db, id);
    const settled = await view(db, id);
    expect(settled.advance?.ready).toBe(true);
    const finalists = settled.advance?.expect ?? [];
    await confirmAdvancement(db, id, { expect: finalists });
    expect((await stageMatches(db, id, "finalPool")).every((match) => match.ring.number === 1)).toBe(true);

    // A circle: each beats one. Level on everything for 1st.
    const [x, y, z] = finalists;
    await beats(db, id, "finalPool", x, y);
    await beats(db, id, "finalPool", y, z);
    await beats(db, id, "finalPool", z, x);
    const level = await view(db, id);
    expect(level.placings?.slice(0, 3).map((item) => [item.place, item.shared])).toEqual([
      [1, true],
      [1, true],
      [1, true],
    ]);
    expect(level.ties).toHaveLength(1);
    expect(level.ties[0]).toMatch(/are level on everything in the final pool and share a place/);
    // Lots are not drawn in the final pool: a tie there is fought off.
    await expect(drawLots(db, id)).rejects.toThrow(/Lots are not drawn in the final pool/);
    expect(await addTieBreakMatches(db, id)).toBe("3 sudden death tie-break matches were added. The tie is settled when their results are confirmed.");
    const tieBreaks = await stageMatches(db, id, "finalTiebreak");
    expect(tieBreaks).toHaveLength(3);
    expect(tieBreaks.every((match) => match.suddenDeath && match.ring.number === 1 && match.poolId === null)).toBe(true);
    const snapshot = await loadRingSnapshot(db, 1, Date.now());
    expect(snapshot?.matches.find((match) => match.stage === "Final pool tie-break")?.needsWinner).toBe(true);
    const waiting = await view(db, id);
    expect(waiting.placings).toBeNull();
    expect(waiting.finalPool?.tieBreaksOpen).toBe(3);
    expect(await current(id)).toBe("finalPool");
    expect((await stepsOf(id)).find((step) => step.id === "finalPool")?.todo).toBe("3 tie-break matches are waiting to be fought.");

    await beats(db, id, "finalTiebreak", z, x, 1);
    await beats(db, id, "finalTiebreak", z, y, 1);
    await beats(db, id, "finalTiebreak", x, y, 1);
    const placed = await view(db, id);
    expect(placed.placings?.slice(0, 3).map((item) => [item.fighter.id, item.place, item.shared])).toEqual([
      [z, 1, false],
      [x, 2, false],
      [y, 3, false],
    ]);
    // The pool tables did not change.
    expect(placed.pools.map((pool) => pool.rows.map((row) => row.fighter.id))).toEqual(tied.pools.map((pool) => pool.rows.map((row) => row.fighter.id)));
  });

  it("can be taken back until a final pool match starts, and lets the next person up when a finalist withdraws", async () => {
    const id = await wizard("Taken back", "poolsThenFinalPool", 8, { advanceCount: 4 });
    await acceptDraw(db, id, { poolCount: 2, drawNumber: 424242 });
    await makePoolMatches(db, id);
    await playPools(id);
    const finalists = (await view(db, id)).advance?.expect ?? [];
    await confirmAdvancement(db, id, { expect: finalists });
    await undoAdvancement(db, id);
    expect(await stageMatches(db, id, "finalPool")).toHaveLength(0);
    expect((await view(db, id)).advanced).toBe(false);

    await confirmAdvancement(db, id, { expect: finalists });
    // A finalist withdraws before any final pool match: the final pool is
    // taken back and the next person in the standings moves up.
    const message = await withdrawFromDivision(db, id, { personId: finalists[1], reason: "injury", bracket: "remake" });
    expect(message).toMatch(/final pool was taken back/);
    const after = await view(db, id);
    expect(after.advanced).toBe(false);
    expect(after.advance?.expect).not.toContain(finalists[1]);
    expect(after.advance?.expect).toHaveLength(4);

    // Once a match has started, a finalist who withdraws loses the rest of
    // their final pool matches as forfeits, and keeps their place.
    const next = after.advance?.expect ?? [];
    await confirmAdvancement(db, id, { expect: next });
    await beats(db, id, "finalPool", next[0], next[1]);
    await expect(undoAdvancement(db, id)).rejects.toThrow(/final pool match has already started/);
    await withdrawFromDivision(db, id, { personId: next[3], reason: "left" });
    const forfeits = (await stageMatches(db, id, "finalPool")).filter((match) => match.endReason === "forfeit");
    expect(forfeits).toHaveLength(3);
    for (const [a, b] of [
      [next[0], next[2]],
      [next[1], next[2]],
    ]) {
      const match = await matchBetween(db, id, "finalPool", a, b);
      await playMatch(db, match.id, match.redFighterId === a ? { red: 3 } : { blue: 3 });
    }
    const done = await view(db, id);
    expect(done.placings?.slice(0, 4).map((item) => [item.fighter.id, item.withdrawn === true])).toEqual([
      [next[0], false],
      [next[1], false],
      [next[2], false],
      [next[3], true],
    ]);
  });

  it("is sent over the website link as one more pool, named Final pool, after the pools", async () => {
    const id = await wizard("Linked final", "poolsThenFinalPool", 6, { advanceCount: 3 });
    await db.event.update({ where: { id }, data: { websiteDivisionId: "web-division-1" } });
    await acceptDraw(db, id, { poolCount: 2, drawNumber: 424242 });
    await makePoolMatches(db, id);
    await playPools(id);
    await confirmAdvancement(db, id, { expect: (await view(db, id)).advance?.expect ?? [] });
    const objects = await buildObjects(db, Date.now());
    const pools = objects.filter((item) => item.kind === "pool");
    expect(pools.map((item) => item.data?.name)).toEqual(["Pool A", "Pool B", "Final pool"]);
    const final = pools[2];
    expect(final.id).toBe(`${id}.final-pool`);
    expect((final.data?.matchIds as string[]).length).toBe(3);
    for (const object of objects) expect(checkData(object.kind, object.data).problems, `${object.kind} ${object.id}`).toEqual([]);
    const finalMatches = objects.filter((item) => item.kind === "match" && item.data?.poolId === final.id);
    expect(finalMatches).toHaveLength(3);
    expect(finalMatches.every((item) => String(item.data?.label).startsWith("Final pool"))).toBe(true);
  });

  it("refuses more than 16 going through to a final pool", async () => {
    const id = await wizard("Too many", "poolsThenFinalPool", 6, { advanceCount: 4 });
    await expect(setDivisionFormat(db, id, { advanceCount: 20 })).rejects.toThrow(/From 2 to 16 people can go through to a final pool/);
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.find((item) => item.id === id)?.run).toMatchObject({ format: "poolsThenFinalPool", bracketed: false, finalPool: true });
  });
});
