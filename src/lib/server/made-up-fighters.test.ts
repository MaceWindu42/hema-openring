// More made-up fighters for trying the app with a big event: invented
// names, no repeats, marked as made up, cleared with the made-up
// tournament, and enough of them in one division for big pools and a big
// bracket.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { MADE_UP_CLUBS, MADE_UP_NAME_COUNT, madeUpPeople } from "@/lib/made-up-names";
import { makeRandom } from "@/lib/tournament/random";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { addMadeUpFighters, clearDemo } from "./demo";
import { addDivision, loadDeskData } from "./desk";
import { acceptDraw, confirmAdvancement, loadDivisionView, makePoolMatches, previewDraw, setDivisionFormat } from "./divisions";
import { loadPublicDivisions } from "./divisions";

let db: Db;
const OPEN = "demo-division";
const WOMENS = "demo-division-2";

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

describe("invented names", () => {
  it("never repeats a name, nor uses one already taken", () => {
    const random = makeRandom(7);
    const first = madeUpPeople(200, ["Aldous Venn"], random);
    expect(first).toHaveLength(200);
    expect(new Set(first.map((person) => person.name.toLowerCase())).size).toBe(200);
    const second = madeUpPeople(200, first.map((person) => person.name.toUpperCase()), random);
    expect(second.some((person) => first.some((other) => other.name === person.name))).toBe(false);
    for (const person of [...first, ...second]) {
      expect(person.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
      expect(MADE_UP_CLUBS).toContain(person.club);
    }
  });

  it("gives fewer only once every invented name is taken", () => {
    const all = madeUpPeople(MADE_UP_NAME_COUNT + 5, [], makeRandom(1));
    expect(all).toHaveLength(MADE_UP_NAME_COUNT);
    expect(madeUpPeople(3, all.map((person) => person.name), makeRandom(2))).toEqual([]);
  });
});

describe("adding made-up fighters", () => {
  it("adds them checked in with their gear passed, to each chosen division, and marks them made up", async () => {
    const message = await addMadeUpFighters(db, { count: 10, divisionIds: [OPEN, WOMENS], ready: true }, makeRandom(3));
    expect(message).toBe("10 made-up fighters were added to Try-it longsword and Try-it women's longsword, checked in with their gear passed. Clearing the made-up tournament removes them.");
    const people = await db.person.findMany({ where: { id: { startsWith: "madeup-" } }, include: { entries: true } });
    expect(people).toHaveLength(10);
    for (const person of people) {
      expect(person).toMatchObject({ isDemo: true, checkedIn: true });
      expect(person.entries.map((entry) => [entry.eventId, entry.gearStatus]).sort()).toEqual([
        [OPEN, "passed"],
        [WOMENS, "passed"],
      ]);
    }
    const view = await loadDivisionView(db, OPEN, "desk");
    expect(view.entrants).toHaveLength(18);
    expect(view.checkIn.leftOut).toEqual([]);
  });

  it("can add them not checked in yet", async () => {
    await addMadeUpFighters(db, { count: 3, divisionIds: [WOMENS], ready: false }, makeRandom(4));
    const people = await db.person.findMany({ where: { id: { startsWith: "madeup-" } }, include: { entries: true } });
    expect(people.map((person) => [person.checkedIn, person.entries[0].gearStatus])).toEqual([
      [false, "notYet"],
      [false, "notYet"],
      [false, "notYet"],
    ]);
  });

  it("never repeats a name over several additions, and refuses what cannot be done", async () => {
    await addMadeUpFighters(db, { count: 50, divisionIds: [OPEN], ready: true }, makeRandom(5));
    await addMadeUpFighters(db, { count: 50, divisionIds: [OPEN], ready: true }, makeRandom(5), new Date(Date.now() + 1000));
    const names = (await db.person.findMany({ select: { name: true } })).map((row) => row.name.toLowerCase());
    expect(names).toHaveLength(112);
    expect(new Set(names).size).toBe(112);

    await expect(addMadeUpFighters(db, { count: 0, divisionIds: [OPEN], ready: true })).rejects.toThrow(/1 to 200/);
    await expect(addMadeUpFighters(db, { count: 201, divisionIds: [OPEN], ready: true })).rejects.toThrow(/1 to 200/);
    await expect(addMadeUpFighters(db, { count: 5, divisionIds: [], ready: true })).rejects.toThrow(/at least one division/);
    await expect(addMadeUpFighters(db, { count: 5, divisionIds: ["gone"], ready: true })).rejects.toThrow(/no longer exists/);
  });

  it("goes into a real division too, and clearing the made-up tournament takes every one of them away", async () => {
    await addDivision(db, { name: "Open sabre", ruleSetId: (await db.ruleSet.findFirstOrThrow({ where: { builtIn: true } })).id });
    const sabre = await db.event.findFirstOrThrow({ where: { name: "Open sabre" } });
    await db.person.create({ data: { tournamentId: "main", name: "Real Person", club: "", checkedIn: true } });
    await addMadeUpFighters(db, { count: 12, divisionIds: [sabre.id, OPEN], ready: true }, makeRandom(6));
    expect((await loadDeskData(db, "desk")).demoLoaded).toBe(true);
    await clearDemo(db);
    expect(await db.person.count({ where: { isDemo: true } })).toBe(0);
    expect(await db.entry.count({ where: { eventId: sabre.id } })).toBe(0);
    expect((await db.person.findMany()).map((row) => row.name)).toEqual(["Real Person"]);
    expect(await db.event.findUnique({ where: { id: sabre.id } })).not.toBeNull();
    expect((await loadDeskData(db, "desk")).demoLoaded).toBe(false);
  });
});

describe("big divisions", () => {
  it("draws 64 people into eight pools and puts every pool match on the rings", async () => {
    await addDivision(db, { name: "Big longsword", ruleSetId: (await db.ruleSet.findFirstOrThrow({ where: { builtIn: true } })).id });
    const big = await db.event.findFirstOrThrow({ where: { name: "Big longsword" } });
    await addMadeUpFighters(db, { count: 64, divisionIds: [big.id], ready: true }, makeRandom(8));
    const draw = await previewDraw(db, big.id, { poolCount: 8, drawNumber: 99 });
    expect(draw.sizes).toBe("8 pools: 8 of 8");
    await acceptDraw(db, big.id, { poolCount: 8, drawNumber: 99 });
    const made = await makePoolMatches(db, big.id);
    expect(made.made).toBe(8 * 28);
    const view = await loadDivisionView(db, big.id, "desk");
    expect(view.pools).toHaveLength(8);
    expect(view.pools.every((pool) => pool.total === 28 && pool.rows.length === 8)).toBe(true);
  });

  it("makes a 64 person bracket from the start, single and double elimination, with every part shown", async () => {
    const id = (await db.ruleSet.findFirstOrThrow({ where: { builtIn: true } })).id;
    await addDivision(db, { name: "Big bracket", ruleSetId: id, format: "eliminationOnly" });
    const big = await db.event.findFirstOrThrow({ where: { name: "Big bracket" } });
    await addMadeUpFighters(db, { count: 64, divisionIds: [big.id], ready: true }, makeRandom(9));
    await setDivisionFormat(db, big.id, { advanceCount: 64 });
    let view = await loadDivisionView(db, big.id, "desk");
    expect(view.advance?.advancers).toHaveLength(64);
    await setDivisionFormat(db, big.id, { bracketType: "double" });
    view = await loadDivisionView(db, big.id, "desk");
    await confirmAdvancement(db, big.id, { rings: [1, 2, 3], closingRing: 1, expect: view.advance?.expect ?? [] });
    const shown = (await loadPublicDivisions(db)).find((division) => division.id === big.id);
    expect(shown?.bracket?.kind).toBe("double");
    expect(shown?.bracket?.size).toBe(64);
    expect(shown?.bracket?.rounds.map((round) => round.matches.length)).toEqual([32, 16, 8, 4, 2, 1]);
    expect(shown?.bracket?.losers).toHaveLength(10);
    expect(shown?.bracket?.grandFinal).not.toBeNull();
    expect(await db.match.count({ where: { eventId: big.id, stage: "bracket" } })).toBe(32);
  });
});
