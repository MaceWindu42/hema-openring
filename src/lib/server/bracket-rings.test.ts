// A division run over three rings against a real data file: three pools,
// one on each ring, then a bracket of 16 shared by rings 1 to 3 with the
// closing matches on ring 1. Every turn, each ring starts the match it is
// on, and nobody may ever be in two live matches.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { roundName } from "@/lib/tournament/bracket";
import { closeDb, type Db } from "./db";
import { addDivision } from "./desk";
import { acceptDraw, confirmAdvancement, drawLots, makePoolMatches, previewDraw, setBracketRings, setDivisionFormat } from "./divisions";
import { receiveEntries } from "./receive";
import { loadBoardState } from "./ring-state";
import { beats, stageMatches, view } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";

let db: Db;
let eventId: string;
let counter = 0;
const id = () => `rings-entry-${String(++counter).padStart(5, "0")}`;

const CLUBS = ["North Hall", "River Guild", "Stone Bridge"];

beforeEach(async () => {
  db = await freshThreeRings();
  const ruleSet = await db.ruleSet.findFirstOrThrow({ where: { key: "priority-targets-longsword" }, orderBy: { version: "desc" } });
  await addDivision(db, { name: "Three ring longsword", ruleSetId: ruleSet.id, advanceCount: 16, bronzeMatch: true });
  eventId = (await db.event.findFirstOrThrow({ where: { name: "Three ring longsword" } })).id;
  for (let index = 1; index <= 18; index++) {
    const person = await db.person.create({ data: { tournamentId: "main", name: `Fighter ${String(index).padStart(2, "0")}`, club: CLUBS[index % 3] } });
    await db.entry.create({ data: { eventId, personId: person.id } });
  }
  // The made-up practice matches would only get in the way.
  await db.match.deleteMany({ where: { stage: null } });
});

afterAll(async () => {
  await closeDb();
});

// Who is in more than one live match right now.
async function doubleBooked(): Promise<string[]> {
  const live = await db.match.findMany({ where: { status: "queued", startedAt: { not: null } } });
  const seen = new Map<string, number>();
  for (const match of live) for (const person of [match.redFighterId, match.blueFighterId]) seen.set(person, (seen.get(person) ?? 0) + 1);
  return [...seen.entries()].filter(([, count]) => count > 1).map(([person]) => person);
}

describe("a division over three rings", () => {
  it("draws three pools on rings 1, 2 and 3, and spreads a bracket of 16 over them", async () => {
    const draw = await previewDraw(db, eventId, { poolCount: 3, drawNumber: 31337 });
    // Three clubs of six over three pools: two from each club in each pool.
    expect(draw.pools.map((pool) => pool.members.length)).toEqual([6, 6, 6]);
    await acceptDraw(db, eventId, { poolCount: 3, drawNumber: 31337 });
    await makePoolMatches(db, eventId);
    const drawn = await view(db, eventId);
    expect(drawn.pools.map((pool) => pool.ringNumber)).toEqual([1, 2, 3]);
    for (const [index, pool] of drawn.pools.entries()) {
      const matches = (await stageMatches(db, eventId, "pool")).filter((match) => match.pool?.number === pool.number);
      expect(matches).toHaveLength(15);
      expect(new Set(matches.map((match) => match.ring.number))).toEqual(new Set([index + 1]));
    }
    for (const pool of drawn.pools) {
      const members = pool.members.map((member) => member.id);
      for (let winner = 0; winner < members.length; winner++) {
        for (let loser = winner + 1; loser < members.length; loser++) await beats(db, eventId, "pool", members[winner], members[loser], 3);
      }
    }

    // The people who won nothing are level at the cut: settle it by lots.
    if ((await view(db, eventId)).ties.length > 0) await drawLots(db, eventId);
    const plan = await setBracketRings(db, eventId, { rings: [1, 2, 3] });
    expect(plan).toEqual({ rings: [1, 2, 3], closingRing: 1 });
    const ready = await view(db, eventId);
    expect(ready.bracketRingsText).toBe("Rings 1, 2 and 3 share the early rounds, top to bottom. The matches that join their parts, the final and the bronze match are on ring 1.");
    const seeds = ready.advance?.expect ?? [];
    expect(seeds).toHaveLength(16);
    await confirmAdvancement(db, eventId, { expect: seeds });

    const firstRound = (await stageMatches(db, eventId, "bracket")).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    expect(firstRound.map((match) => [match.round, match.ring.number])).toEqual([
      [16, 1], [16, 1], [16, 1], [16, 2], [16, 2], [16, 2], [16, 3], [16, 3],
    ]);

    // Run the bracket: each turn, every ring starts the match it is on, then
    // finishes it. The better seed wins.
    const seedOf = new Map(seeds.map((person, index) => [person, index + 1]));
    for (let turn = 0; turn < 20; turn++) {
      const started: { id: string; ring: number; red: string; blue: string }[] = [];
      for (const ring of [1, 2, 3]) {
        const current = (await loadBoardState(db, ring))?.current;
        if (!current) continue;
        const row = await db.match.findUniqueOrThrow({ where: { id: current.id } });
        const verdicts = await receiveEntries(db, { ringNumber: ring, deviceId: null, sentAt: 1_000, entries: [{ id: id(), matchId: row.id, kind: "clock_start", clockMs: 0, createdAt: 1_000 }] });
        expect(verdicts[0].status).toBe("accepted");
        started.push({ id: row.id, ring, red: row.redFighterId, blue: row.blueFighterId });
        expect(await doubleBooked()).toEqual([]);
      }
      if (started.length === 0) break;
      for (const match of started) {
        const redWins = (seedOf.get(match.red) ?? 99) < (seedOf.get(match.blue) ?? 99);
        await receiveEntries(db, {
          ringNumber: match.ring,
          deviceId: null,
          sentAt: 1_000,
          entries: [
            { id: id(), matchId: match.id, kind: "hit", side: redWins ? "red" : "blue", categoryId: "high", clockMs: 5_000, createdAt: 1_000 },
            { id: id(), matchId: match.id, kind: "clock_stop", clockMs: 6_000, createdAt: 1_000 },
            { id: id(), matchId: match.id, kind: "result", clockMs: 6_000, createdAt: 1_000 },
          ],
        });
      }
    }

    const all = [...(await stageMatches(db, eventId, "bracket")), ...(await stageMatches(db, eventId, "bronze"))];
    expect(all.every((match) => match.status === "finished")).toBe(true);
    const byRound = (round: number) =>
      all.filter((match) => match.stage === "bracket" && match.round === round).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0)).map((match) => match.ring.number);
    expect(byRound(8)).toEqual([1, 1, 2, 3]);
    expect(byRound(4)).toEqual([1, 1]);
    expect(byRound(2)).toEqual([1]);
    expect(all.find((match) => match.stage === "bronze")?.ring.number).toBe(1);
    const done = await view(db, eventId);
    expect(done.placings?.[0].fighter.id).toBe(seeds[0]);
    expect(roundName(8)).toBe("Quarter-final");
  });

  it("keeps the whole bracket on one ring for a data file that only knew one ring", async () => {
    await db.event.update({ where: { id: eventId }, data: { bracketRing: 2, bracketRings: "" } });
    const shown = await view(db, eventId);
    expect(shown.bracketRings).toEqual({ rings: [2], closingRing: 2 });
    expect(shown.bracketRingsText).toBe("The whole bracket is on ring 2.");
  });
});

describe("the organiser's switches", () => {
  it("leave clubmates where the draw puts them when spreading is off", async () => {
    // Six from each club over three pools: spreading puts two in each.
    const spread = await previewDraw(db, eventId, { poolCount: 3, drawNumber: 99 });
    expect(spread.notes).toHaveLength(9);
    const clubsIn = (pools: { members: { club: string }[] }[]) => pools.map((pool) => pool.members.map((member) => member.club).sort().join("|"));
    await setDivisionFormat(db, eventId, { spreadClubs: false });
    expect((await view(db, eventId)).spreadClubs).toBe(false);
    // Over a few draws, at least one puts clubmates in a way spreading would not.
    let different = false;
    for (const drawNumber of [99, 100, 101, 102, 103]) {
      const plain = await previewDraw(db, eventId, { poolCount: 3, drawNumber });
      expect(plain.pools.flatMap((pool) => pool.members)).toHaveLength(18);
      expect(plain.notes).toEqual([]);
      if (clubsIn(plain.pools).some((pool) => pool !== "North Hall|North Hall|River Guild|River Guild|Stone Bridge|Stone Bridge")) different = true;
    }
    expect(different).toBe(true);
  });

  it("only change the next draw, never pools already accepted", async () => {
    await acceptDraw(db, eventId, { poolCount: 3, drawNumber: 99 });
    const before = (await view(db, eventId)).pools.map((pool) => pool.members.map((member) => member.id));
    await setDivisionFormat(db, eventId, { spreadClubs: false, separatePools: false });
    const after = await view(db, eventId);
    expect(after.pools.map((pool) => pool.members.map((member) => member.id))).toEqual(before);
    expect(after).toMatchObject({ spreadClubs: false, separatePools: false });
  });
});
