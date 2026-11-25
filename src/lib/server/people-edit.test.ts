// Correcting a person from the desk's Fighters page (finding M12 of the
// design review: a typo in a name could only be fixed through the
// spreadsheet, and a person in a match not at all).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { addDivision, loadDeskData } from "./desk";
import { acceptDraw } from "./divisions";
import { addPerson, updatePerson } from "./people";
import { loadBoardState } from "./ring-state";

let db: Db;

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

const fighter = async (name: string) => (await loadDeskData(db, "desk")).fighters.find((item) => item.name === name);

describe("editing a person", () => {
  it("corrects the name and club of someone already in a match, everywhere", async () => {
    const board = await loadBoardState(db, 1);
    const current = await db.match.findUniqueOrThrow({ where: { id: board?.current?.id ?? "" }, include: { red: true } });
    const before = await fighter(current.red.name);
    expect(before?.inMatches).toBe(true);
    const message = await updatePerson(db, { personId: current.red.id, name: "Rowena Pikestaff", club: "Lanternfield Fencing Hall", divisionIds: before!.entries.map((entry) => entry.divisionId) });
    expect(message).toBe("Rowena Pikestaff is saved. Every screen shows the change within a few seconds.");
    expect((await loadBoardState(db, 1))?.current?.red.name).toBe("Rowena Pikestaff");
    expect(await fighter("Rowena Pikestaff")).toMatchObject({ club: "Lanternfield Fencing Hall", divisions: before!.divisions });
  });

  it("keeps the HEMA Ratings id unless it is given, and clears it when emptied", async () => {
    const person = (await loadDeskData(db, "desk")).fighters[0];
    const divisionIds = person.entries.map((entry) => entry.divisionId);
    await updatePerson(db, { personId: person.id, name: person.name, club: person.club, hemaRatingsId: "12345", divisionIds });
    expect((await fighter(person.name))?.hemaRatingsId).toBe("12345");
    await updatePerson(db, { personId: person.id, name: person.name, club: person.club, divisionIds });
    expect((await fighter(person.name))?.hemaRatingsId).toBe("12345");
    await updatePerson(db, { personId: person.id, name: person.name, club: person.club, hemaRatingsId: "", divisionIds });
    expect((await fighter(person.name))?.hemaRatingsId).toBeNull();
  });

  it("refuses a name and club that someone else already has", async () => {
    const [one, two] = (await loadDeskData(db, "desk")).fighters;
    await expect(updatePerson(db, { personId: one.id, name: two.name, club: two.club, divisionIds: [] })).rejects.toThrow(/already on the list/);
  });

  it("enters and takes out divisions not drawn yet, and refuses to take out one already drawn", async () => {
    await addDivision(db, { name: "Sabre", ruleSetId: (await db.ruleSet.findFirstOrThrow()).id });
    const sabre = await db.event.findFirstOrThrow({ where: { name: "Sabre" } });
    await addPerson(db, { name: "Quill Juniperridge", club: "Owlbridge School of Arms" });
    const quill = await fighter("Quill Juniperridge");
    expect(quill?.entries).toEqual([]);
    await updatePerson(db, { personId: quill!.id, name: quill!.name, club: quill!.club, divisionIds: [sabre.id, "demo-division"] });
    const open = (await db.event.findUniqueOrThrow({ where: { id: "demo-division" } })).name;
    expect((await fighter("Quill Juniperridge"))?.divisions.sort()).toEqual([open, "Sabre"].sort());
    await updatePerson(db, { personId: quill!.id, name: quill!.name, club: quill!.club, divisionIds: ["demo-division"] });
    expect((await fighter("Quill Juniperridge"))?.divisions).toEqual([open]);

    // Once the open division is drawn, its entries are locked.
    await db.person.update({ where: { id: quill!.id }, data: { checkedIn: true } });
    await db.entry.updateMany({ where: { personId: quill!.id }, data: { gearStatus: "passed" } });
    await db.match.deleteMany({ where: { eventId: "demo-division", startedAt: null } });
    await acceptDraw(db, "demo-division", { poolCount: 2, drawNumber: 424242 });
    const drawn = await fighter("Quill Juniperridge");
    expect(drawn?.entries.find((entry) => entry.divisionId === "demo-division")?.locked).toBe(true);
    await expect(updatePerson(db, { personId: quill!.id, name: quill!.name, club: quill!.club, divisionIds: [] })).rejects.toThrow(/Withdraw them on the division's page/);
  });
});
