// Check-in at the door and the gear check per division, against a real data
// file with the made-up tournament as a new event loads it: Oscar Whitlow
// and Yuki Tanabe not checked in, Rowan Pike's longsword gear to fix.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { STANDARD_GEAR_CHECKLIST, leftOutReason, readGearChecklist, writeGearChecklist } from "@/lib/check-in";
import { planImport } from "@/lib/contestants";
import { view } from "@/test/division-helpers";
import { freshDemo } from "@/test/helpers";
import { loadCheckIn, setCheckedIn, setGear } from "./check-in";
import { closeDb, type Db } from "./db";
import { loadDeskData } from "./desk";
import { acceptDraw, makePoolMatches, previewDraw, setDivisionCheckIn } from "./divisions";
import { forgetPublicBody } from "./public-state";
import { addPerson, applyImport, exportCsv } from "./people";
import { receiveEntries } from "./receive";

let db: Db;
const OPEN = "demo-division";
const WOMENS = "demo-division-2";
const OSCAR = "demo-fighter-8";
const ROWAN = "demo-fighter-5";
const YUKI = "demo-fighter-12";

beforeEach(async () => {
  db = await freshDemo();
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

const drawnIds = async (poolCount = 2) => (await previewDraw(db, OPEN, { poolCount, drawNumber: 7 })).pools.flatMap((pool) => pool.members.map((member) => member.id));

describe("the check-in page", () => {
  it("lists everyone with their check-in and gear for each division, and the counts", async () => {
    const data = await loadCheckIn(db);
    expect(data.people).toHaveLength(12);
    expect(data.people.find((person) => person.id === OSCAR)).toMatchObject({ checkedIn: false, entries: [{ division: "Try-it longsword", gear: "notYet" }] });
    expect(data.people.find((person) => person.id === ROWAN)).toMatchObject({
      checkedIn: true,
      entries: [{ divisionId: OPEN, gear: "needsFixing", gearNote: "Mask back strap worn through" }],
    });
    // Marit Solberg is in both divisions, with a gear check for each.
    expect(data.people.find((person) => person.name === "Marit Solberg")?.entries.map((entry) => [entry.divisionId, entry.gear])).toEqual([
      [OPEN, "passed"],
      [WOMENS, "passed"],
    ]);
    // The event's own "Open" division, made at setup, has nobody in it.
    expect(data.divisions.map((division) => [division.name, division.entered, division.checkedIn, division.gearPassed])).toEqual([
      ["Open", 0, 0, 0],
      ["Try-it longsword", 8, 7, 6],
      ["Try-it women's longsword", 7, 6, 6],
    ]);
    expect(data.divisions[1].checklist).toEqual(STANDARD_GEAR_CHECKLIST);
  });

  it("shows the same counts on the desk", async () => {
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.map((division) => division.checkIn)).toEqual([
      { entered: 0, checkedIn: 0, gearPassed: 0 },
      { entered: 8, checkedIn: 7, gearPassed: 6 },
      { entered: 7, checkedIn: 6, gearPassed: 6 },
    ]);
  });

  it("checks a person in with one step, and gear is checked for each division", async () => {
    expect(await setCheckedIn(db, OSCAR, true)).toBe("Oscar Whitlow is checked in.");
    expect(await setGear(db, OSCAR, OPEN, "needsFixing", "  Gloves   split at the thumb ")).toBe("Oscar Whitlow, Try-it longsword: gear needs fixing: Gloves split at the thumb.");
    let oscar = (await loadCheckIn(db)).people.find((person) => person.id === OSCAR);
    expect(oscar).toMatchObject({ checkedIn: true, entries: [{ gear: "needsFixing", gearNote: "Gloves split at the thumb" }] });
    expect(oscar?.checkedInAt).not.toBeNull();
    await setGear(db, OSCAR, OPEN, "passed", "left over");
    oscar = (await loadCheckIn(db)).people.find((person) => person.id === OSCAR);
    expect(oscar?.entries[0]).toMatchObject({ gear: "passed", gearNote: "" });
    await setGear(db, OSCAR, OPEN, "notYet");
    expect((await loadCheckIn(db)).people.find((person) => person.id === OSCAR)?.entries[0].gear).toBe("notYet");
    await expect(setGear(db, OSCAR, WOMENS, "passed")).rejects.toThrow(/not entered in that division/);
  });

  it("can undo a check-in until the person's first match starts", async () => {
    await setCheckedIn(db, OSCAR, true);
    expect(await setCheckedIn(db, OSCAR, false)).toBe("Oscar Whitlow is no longer checked in.");
    // Aldous Venn starts his match on ring 1.
    await receiveEntries(db, { ringNumber: 1, deviceId: null, sentAt: 1_000, entries: [{ id: "check-in-start-1", matchId: "demo-match-1", kind: "clock_start", clockMs: 0, createdAt: 1_000 }] });
    expect((await loadCheckIn(db)).people.find((person) => person.id === "demo-fighter-1")?.undoBlocked).toBe("Aldous Venn has already fought, so they stay checked in.");
    await expect(setCheckedIn(db, "demo-fighter-1", false)).rejects.toThrow(/already fought/);
  });

  it("starts someone added from this version on as not checked in, gear not checked", async () => {
    await addPerson(db, { name: "Wren Ashdown", club: "Lantern Row Fencing", eventId: OPEN });
    const wren = (await loadCheckIn(db)).people.find((person) => person.name === "Wren Ashdown");
    expect(wren).toMatchObject({ checkedIn: false, entries: [{ gear: "notYet" }] });
  });
});

describe("where each person fights, for the door", () => {
  it("says nothing before the draw, their pool and ring after it, and the live page's words once the matches are on the rings", async () => {
    await setDivisionCheckIn(db, OPEN, { drawNeedsCheckIn: false });
    const placeOf = async (personId: string) => (await loadCheckIn(db)).people.find((person) => person.id === personId)?.entries.find((entry) => entry.divisionId === OPEN)?.place;
    const before = await loadCheckIn(db);
    expect(before.people.flatMap((person) => person.entries).filter((entry) => entry.divisionId === OPEN && entry.place?.label?.startsWith("Pool"))).toEqual([]);

    // The made-up practice matches go, as they do when pool matches are made.
    await db.match.deleteMany({ where: { eventId: OPEN, stage: null } });
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 7 });
    const pools = await db.pool.findMany({ where: { eventId: OPEN }, include: { entries: true }, orderBy: { number: "asc" } });
    const someone = pools[1].entries[0].personId;
    forgetPublicBody();
    expect(await placeOf(someone)).toEqual({ label: "Pool B", ringNumber: pools[1].ringNumber, when: null });

    await makePoolMatches(db, OPEN);
    forgetPublicBody();
    const place = await placeOf(someone);
    expect(place?.label).toBe("Pool B");
    expect(place?.ringNumber).toBe(pools[1].ringNumber);
    // A withdrawn entry has no place.
    expect((await loadCheckIn(db)).people.flatMap((person) => person.entries).filter((entry) => entry.status === "withdrawn" && entry.place !== null)).toEqual([]);
  });
});

describe("the gear checklist", () => {
  it("is the standard list until the organiser changes it, and can be changed in the browser", async () => {
    expect((await view(db, OPEN)).checkIn.checklist).toEqual(STANDARD_GEAR_CHECKLIST);
    await setDivisionCheckIn(db, OPEN, { gearChecklist: ["Mask", "  Jacket  ", "", "Rapier checked"] });
    expect((await view(db, OPEN)).checkIn.checklist).toEqual(["Mask", "Jacket", "Rapier checked"]);
    expect((await loadCheckIn(db)).divisions.find((division) => division.id === OPEN)?.checklist).toEqual(["Mask", "Jacket", "Rapier checked"]);
    // Back to the standard list: stored as empty.
    await setDivisionCheckIn(db, OPEN, { gearChecklist: [...STANDARD_GEAR_CHECKLIST] });
    expect((await db.event.findUniqueOrThrow({ where: { id: OPEN } })).gearChecklist).toBe("");
    await expect(setDivisionCheckIn(db, OPEN, { gearChecklist: ["x".repeat(81)] })).rejects.toThrow(/80 letters/);
  });

  it("reads a damaged setting as the standard list", () => {
    expect(readGearChecklist("not json")).toEqual(STANDARD_GEAR_CHECKLIST);
    expect(readGearChecklist("[]")).toEqual(STANDARD_GEAR_CHECKLIST);
    expect(writeGearChecklist([])).toBe("");
  });
});

describe("the draw", () => {
  it("leaves out people who are not checked in or whose gear has not passed, and says why", async () => {
    const preview = await previewDraw(db, OPEN, { poolCount: 2, drawNumber: 7 });
    expect(preview.pools.flatMap((pool) => pool.members)).toHaveLength(6);
    expect(preview.leftOut).toEqual([
      { id: OSCAR, name: "Oscar Whitlow", reason: "Not checked in" },
      { id: ROWAN, name: "Rowan Pike", reason: "Gear needs fixing: Mask back strap worn through" },
    ]);
    expect((await view(db, OPEN)).checkIn.leftOut).toEqual(preview.leftOut);

    await setCheckedIn(db, OSCAR, true);
    expect((await previewDraw(db, OPEN, { poolCount: 2, drawNumber: 7 })).leftOut[0]).toEqual({ id: OSCAR, name: "Oscar Whitlow", reason: "Gear not checked yet" });
    await setGear(db, OSCAR, OPEN, "passed");
    await setGear(db, ROWAN, OPEN, "passed");
    const ids = await drawnIds();
    expect(ids).toHaveLength(8);
    expect(ids).toEqual(expect.arrayContaining([OSCAR, ROWAN]));
  });

  it("takes everyone entered when the organiser switches the check off", async () => {
    await setDivisionCheckIn(db, OPEN, { drawNeedsCheckIn: false });
    expect(await drawnIds()).toHaveLength(8);
    expect((await previewDraw(db, OPEN, { poolCount: 2, drawNumber: 7 })).leftOut).toEqual([]);
  });

  it("saves only the people it showed", async () => {
    const preview = await previewDraw(db, OPEN, { poolCount: 2, drawNumber: 7 });
    const expected = preview.pools.map((pool) => pool.members.map((member) => member.id));
    await setCheckedIn(db, OSCAR, true);
    await setGear(db, OSCAR, OPEN, "passed");
    await expect(acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 7, expect: expected })).rejects.toThrow(/changed after it was shown/);
  });

  it("leaves people out of a bracket with no pools the same way", async () => {
    const shown = await view(db, WOMENS);
    expect(shown.advance?.expect).toHaveLength(6);
    expect(shown.advance?.expect).not.toContain(YUKI);
    expect(shown.checkIn.leftOut).toEqual([{ id: YUKI, name: "Yuki Tanabe", reason: "Not checked in" }]);
  });

  it("words each reason plainly", () => {
    expect(leftOutReason({ checkedIn: false }, { gearStatus: "passed", gearNote: "" })).toBe("Not checked in");
    expect(leftOutReason({ checkedIn: true }, { gearStatus: "needsFixing", gearNote: "" })).toBe("Gear needs fixing");
    expect(leftOutReason({ checkedIn: true }, { gearStatus: "notYet", gearNote: "" })).toBe("Gear not checked yet");
    expect(leftOutReason({ checkedIn: true }, { gearStatus: "passed", gearNote: "" })).toBeNull();
  });
});

describe("the people file", () => {
  it("carries check-in both ways, and a blank cell leaves it alone", async () => {
    const exported = await exportCsv(db);
    const header = exported.split("\r\n")[0];
    expect(header.endsWith(",checked_in")).toBe(true);
    expect(exported).toMatch(/Oscar Whitlow,[^\r]*,no\r\n/);
    expect(exported).toMatch(/Aldous Venn,[^\r]*,yes\r\n/);

    const file = "name,club,checked_in\r\nOscar Whitlow,Greywater Fencing Society,yes\r\nYuki Tanabe,Greywater Fencing Society,\r\nNew Person,Lantern Row Fencing,yes\r\n";
    await applyImport(db, file, []);
    const data = await loadCheckIn(db);
    expect(data.people.find((person) => person.id === OSCAR)?.checkedIn).toBe(true);
    expect(data.people.find((person) => person.id === YUKI)?.checkedIn).toBe(false);
  });

  it("does not take back the check-in of someone who has fought, and does not withdraw someone already drawn", () => {
    const existing = {
      people: [
        { id: "p1", name: "Ann Fell", club: "", hemaRatingsId: null, ratingsConsent: null, noPhotos: false, checkedIn: true, hasFought: true, entries: [{ eventId: "e1", tier: null, status: "entered", placed: true }] },
      ],
      events: [{ id: "e1", name: "Open" }],
    };
    const plan = planImport("name,Open,checked_in\r\nAnn Fell,,no\r\n", existing);
    expect(plan.people[0]).toMatchObject({ withdraw: [], set: {} });
    expect(plan.problems).toEqual([
      "Line 2: Ann Fell has already fought, so they stay checked in.",
      "Line 2: Ann Fell has been drawn into a pool or a bracket in Open, so the import does not withdraw them. Withdraw them on the division's page, where you choose what happens to their matches.",
    ]);
  });
});
