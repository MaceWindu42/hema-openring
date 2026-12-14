// The schedule against a real data file: the tentative timetable, saving a
// division's place in it, the pool draw using its rings, and each
// fighter's own times.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { addDay, loadDayContext } from "./days";
import { addMadeUpFighters, loadTwoDayDemo } from "./demo";
import { addDivision, updateSettings } from "./desk";
import { acceptDraw, makePoolMatches, previewDraw } from "./divisions";
import { loadFighterSchedule, loadSchedule, saveDivisionSchedule } from "./schedule";

let db: Db;

beforeEach(async () => {
  db = await freshThreeRings();
  // The times below are on the 24-hour clock, which is easier to compare.
  // The 12-hour clock, the default, has a test of its own at the end.
  await db.tournament.update({ where: { id: "main" }, data: { hour24: true } });
});

afterAll(async () => {
  await closeDb();
});

async function newDivision(name: string, count: number, over: { format?: string } = {}): Promise<string> {
  const ruleSet = await db.ruleSet.findFirstOrThrow();
  const id = await addDivision(db, { name, ruleSetId: ruleSet.id, drawNeedsCheckIn: false, ...over });
  await addMadeUpFighters(db, { count, divisionIds: [id], ready: true }, () => 0.5);
  return id;
}

const itemOf = async (eventId: string) => (await loadSchedule(db)).schedule.days.flatMap((day) => day.items).find((item) => item.divisionId === eventId);

describe("the tentative schedule", () => {
  it("plans a division from its start, rings and the people expected", async () => {
    const id = await newDivision("Made-up rapier", 10, { format: "poolsOnly" });
    expect(await saveDivisionSchedule(db, id, { startTime: "10:00", rings: [3, 2], expected: 24, matchMinutes: 5 })).toBe("Made-up rapier: the schedule is saved.");
    const data = await loadSchedule(db);
    const row = data.divisions.find((item) => item.id === id);
    expect(row).toMatchObject({ rings: [2, 3], expected: 24, entered: 10, matchMinutes: 5, startTime: "10:00", second: null });
    const item = data.schedule.days[0].items.find((entry) => entry.divisionId === id);
    // 24 people in pools of 6: four pools of 15 matches, two pools on each ring.
    expect(item).toMatchObject({ people: 24, peopleFrom: "expected", rings: [2, 3], matches: 60, startSet: true });
    expect(((item?.end ?? 0) - (item?.start ?? 0)) / 60_000).toBe(150);
    expect(data.text).toContain(`10:00 Made-up rapier, Rings 2 and 3, about 10:00 to 12:30`);
  });

  it("goes by who is entered once the expected number is cleared", async () => {
    const id = await newDivision("Made-up sabre", 8, { format: "roundRobin" });
    await saveDivisionSchedule(db, id, { expected: 20 });
    expect(await itemOf(id)).toMatchObject({ people: 20, peopleFrom: "expected" });
    await saveDivisionSchedule(db, id, { expected: null });
    expect(await itemOf(id)).toMatchObject({ people: 8, peopleFrom: "entered", matches: 28 });
  });

  it("refuses what cannot be saved, in plain words", async () => {
    const id = await newDivision("Made-up dagger", 4);
    await expect(saveDivisionSchedule(db, id, { bracketStartTime: "after lunch" })).rejects.toThrow("Write the bracket's start as hours and minutes, such as 1:00 pm or 13:00.");
    await expect(saveDivisionSchedule(db, id, { rings: [4] })).rejects.toThrow("Choose rings from 1 to 3.");
    await expect(saveDivisionSchedule(db, id, { expected: 0 })).rejects.toThrow("Enter a whole number of people from 1 to 999, or leave it empty.");
    await expect(saveDivisionSchedule(db, id, { startTime: "25:00" })).rejects.toThrow("Write the start time as hours and minutes, such as 9:30 am or 14:00.");
    await expect(saveDivisionSchedule(db, "no-such-division", {})).rejects.toThrow("That division no longer exists.");
  });

  it("warns when two divisions use the same ring at the same time", async () => {
    const one = await newDivision("Made-up rapier", 6, { format: "poolsOnly" });
    const two = await newDivision("Made-up sabre", 6, { format: "poolsOnly" });
    await saveDivisionSchedule(db, one, { startTime: "09:00", rings: [1] });
    await saveDivisionSchedule(db, two, { startTime: "09:30", rings: [1, 2] });
    const warnings = (await loadSchedule(db)).schedule.warnings.filter((warning) => warning.text.startsWith("Made-up rapier and Made-up sabre"));
    expect(warnings).toHaveLength(1);
    expect(warnings[0].text).toMatch(/^Made-up rapier and Made-up sabre both use ring 1 from about 09:30 to /);
    await saveDivisionSchedule(db, two, { rings: [2, 3] });
    expect((await loadSchedule(db)).schedule.warnings.filter((warning) => warning.text.startsWith("Made-up rapier and Made-up sabre"))).toEqual([]);
  });

  it("puts a new pool draw on the division's rings in turn", async () => {
    await updateSettings(db, { ringCount: 4 });
    const id = await newDivision("Made-up rapier", 18);
    await saveDivisionSchedule(db, id, { rings: [3, 4] });
    const preview = await previewDraw(db, id, { poolCount: 3 });
    await acceptDraw(db, id, { poolCount: 3, drawNumber: preview.drawNumber });
    const pools = await db.pool.findMany({ where: { eventId: id }, orderBy: { number: "asc" } });
    expect(pools.map((pool) => pool.ringNumber)).toEqual([3, 4, 3]);
    // Drawn, the schedule follows the pools' own rings and sizes.
    expect(await itemOf(id)).toMatchObject({ rings: [3, 4] });
  });

  it("works over two days, with a bracket on the second", async () => {
    await loadTwoDayDemo(db);
    const context = await loadDayContext(db);
    const [first, second] = context.days;
    const id = await newDivision("Made-up rapier", 12);
    await saveDivisionSchedule(db, id, { dayId: first.id, startTime: "13:00", bracketDayId: second.id, bracketStartTime: "11:00", rings: [3] });
    const data = await loadSchedule(db);
    expect(data.days).toHaveLength(2);
    const onDays = data.schedule.days.map((day) => day.items.filter((item) => item.divisionId === id).map((item) => [item.laterPart, item.parts.map((part) => part.kind)]));
    expect(onDays).toEqual([[[false, ["pools"]]], [[true, ["bracket"]]]]);
    expect(data.text).toContain("Made-up rapier bracket, Ring 3, about 11:00 to ");
  });
});

describe("the fighter schedule", () => {
  it("gives each person their pool and ring once drawn, and the bracket if they go through", async () => {
    const id = await newDivision("Made-up rapier", 12);
    await saveDivisionSchedule(db, id, { rings: [2, 3], startTime: "09:30" });
    const preview = await previewDraw(db, id, { poolCount: 2 });
    await acceptDraw(db, id, { poolCount: 2, drawNumber: preview.drawNumber });
    await makePoolMatches(db, id);
    const data = await loadFighterSchedule(db);
    const entered = await db.entry.findMany({ where: { eventId: id }, include: { person: true } });
    for (const entry of entered) {
      const person = data.people.find((item) => item.id === entry.personId);
      const lines = person?.lines.filter((line) => line.startsWith("Made-up rapier")) ?? [];
      expect(lines[0]).toMatch(/^Made-up rapier: Pool [AB] about \d\d:\d\d to \d\d:\d\d, Ring [23]$/);
      expect(lines[1]).toMatch(/^Made-up rapier: bracket from about \d\d:\d\d if they go through, Rings? /);
    }
    expect(data.people.map((person) => person.name)).toEqual([...data.people.map((person) => person.name)].sort((a, b) => a.localeCompare(b)));
    expect(data.clubs.flatMap((group) => group.people)).toHaveLength(data.people.length);
  });

  it("says a person left out of the draw is not in it, with no bracket times", async () => {
    const id = await newDivision("Made-up sabre", 8);
    await saveDivisionSchedule(db, id, { rings: [1], startTime: "09:30" });
    // One person had not checked in when the pools were drawn.
    await db.event.update({ where: { id }, data: { drawNeedsCheckIn: true } });
    const late = (await db.entry.findFirstOrThrow({ where: { eventId: id }, orderBy: { createdAt: "asc" } })).personId;
    await db.person.update({ where: { id: late }, data: { checkedIn: false } });
    const preview = await previewDraw(db, id, { poolCount: 1 });
    await acceptDraw(db, id, { poolCount: 1, drawNumber: preview.drawNumber });
    const data = await loadFighterSchedule(db);
    expect(data.people.find((item) => item.id === late)?.lines).toEqual(["Made-up sabre: not in the draw"]);
    // Everyone drawn still has the bracket, if they go through.
    const drawn = data.people.find((item) => item.id !== late && item.lines.some((line) => line.startsWith("Made-up sabre")));
    expect(drawn?.lines.some((line) => /bracket from about .* if they go through/.test(line))).toBe(true);
  });

  it("says a part is not drawn yet, from the tentative times", async () => {
    const id = await newDivision("Made-up sabre", 6, { format: "poolsOnly" });
    await saveDivisionSchedule(db, id, { rings: [1], startTime: "14:00" });
    const data = await loadFighterSchedule(db);
    const person = (await db.entry.findFirstOrThrow({ where: { eventId: id } })).personId;
    expect(data.people.find((item) => item.id === person)?.lines).toEqual(["Made-up sabre: pools about 14:00 to 15:00, Ring 1 (not drawn yet)"]);
  });

  it("names the day on an event of several days", async () => {
    await addDay(db, {});
    const id = await newDivision("Made-up sabre", 4, { format: "poolsOnly" });
    await saveDivisionSchedule(db, id, { startTime: "09:00" });
    const data = await loadFighterSchedule(db);
    expect(data.multi).toBe(true);
    const person = (await db.entry.findFirstOrThrow({ where: { eventId: id } })).personId;
    expect(data.people.find((item) => item.id === person)?.lines[0]).toMatch(/^Day 1: Made-up sabre: pools about 09:00 to /);
  });
});

describe("the schedule on the 12-hour clock, the event's default", () => {
  it("writes its times with am and pm, in the text to paste as on the fighter schedule", async () => {
    await db.tournament.update({ where: { id: "main" }, data: { hour24: false } });
    const id = await newDivision("Made-up rapier", 10, { format: "poolsOnly" });
    await saveDivisionSchedule(db, id, { startTime: "1:30 pm", rings: [1, 2], expected: 12, matchMinutes: 5 });
    const data = await loadSchedule(db);
    expect(data.hour24).toBe(false);
    expect(data.divisions.find((item) => item.id === id)?.startTime).toBe("13:30");
    expect(data.text).toMatch(/\n1:30 pm Made-up rapier, Rings 1 and 2, about 1:30 pm to \d{1,2}:\d\d [ap]m$/m);
    const people = await loadFighterSchedule(db);
    expect(people.people[0].lines[0]).toMatch(/about 1:30 pm to \d{1,2}:\d\d [ap]m/);
  });
});
