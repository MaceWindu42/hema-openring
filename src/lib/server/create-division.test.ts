// The "Add a division" wizard (createDivision) makes the same division the
// old one-card form (addDivision) made for the same choices, and enters the
// people picked on its last step.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshDb } from "@/test/helpers";
import { gearChoiceOf, gearSettings, SETUP_DEFAULTS, type DivisionSetup } from "@/lib/division-setup";
import { FORMATS } from "@/lib/tournament/formats";
import { closeDb, type Db } from "./db";
import { addDivision, createDivision, setUpTournament } from "./desk";
import { loadDivisionView } from "./divisions";
import { addPerson } from "./people";

let db: Db;
let ruleSetId: string;

beforeEach(async () => {
  db = await freshDb();
  await setUpTournament(db, { eventName: "Test event", organiserName: "desk", password: "correct horse battery", eventCode: "RING42" });
  ruleSetId = (await db.ruleSet.findFirstOrThrow({ where: { builtIn: true } })).id;
});

afterAll(async () => {
  await closeDb();
});

const setup = (extra: Partial<DivisionSetup>): DivisionSetup => ({ ...SETUP_DEFAULTS, name: "Wizard", dayId: null, ruleSetId, recordingLevel: null, ...extra });

// Everything stored about a division except what is its own.
const settingsOf = async (name: string) => {
  const row: Record<string, unknown> = { ...(await db.event.findFirstOrThrow({ where: { name } })) };
  for (const own of ["id", "name", "createdAt"]) delete row[own];
  return row;
};

describe("the wizard against the old form", () => {
  it("makes the same division for the same name, rule set and format, pressing Next on every other step", async () => {
    for (const format of FORMATS.map((item) => item.id)) {
      await addDivision(db, { name: `Form ${format}`, ruleSetId, format });
      await createDivision(db, setup({ name: `Wizard ${format}`, format }));
      expect(await settingsOf(`Wizard ${format}`), format).toEqual(await settingsOf(`Form ${format}`));
    }
  });

  it("makes the same division for the same bronze match and who goes through", async () => {
    await addDivision(db, { name: "Form", ruleSetId, format: "poolsThenElimination", bronzeMatch: false, advanceMode: "perPool", advanceCount: 2 });
    await createDivision(db, setup({ name: "Wizard", bronzeMatch: false, advanceMode: "perPool", advanceCount: 2 }));
    expect(await settingsOf("Wizard")).toEqual(await settingsOf("Form"));
  });

  it("stores every other choice the wizard makes", async () => {
    const made = await createDivision(db, setup({ format: "eliminationOnly", bracketType: "double", bracketReset: false, recordingLevel: "points", poolSize: 5, gear: "sticker" }));
    const row = await db.event.findUniqueOrThrow({ where: { id: made.id } });
    expect(row).toMatchObject({ format: "eliminationOnly", bracketType: "double", bracketReset: false, recordingLevel: "points", poolSize: 5, gearAtRing: "sticker", drawNeedsCheckIn: true });
    expect(made.message).toBe("Wizard is set up. Add its people next.");
  });

  it("refuses a name already used, and a pool size out of range", async () => {
    await createDivision(db, setup({}));
    await expect(createDivision(db, setup({ name: " wizard " }))).rejects.toThrow(/already a division with that name/);
    await expect(createDivision(db, setup({ name: "Other", poolSize: 40 }))).rejects.toThrow(/from 3 to 12/);
  });
});

describe("the gear choice", () => {
  it("maps each choice onto the division's settings and back", () => {
    for (const gear of ["table", "sticker", "full", "none"] as const) {
      const stored = gearSettings(gear);
      expect(gearChoiceOf(stored.gearAtRing, stored.drawNeedsCheckIn)).toBe(gear);
    }
    expect(gearSettings("table")).toEqual({ gearAtRing: "none", drawNeedsCheckIn: true });
    expect(gearSettings("none")).toEqual({ gearAtRing: "none", drawNeedsCheckIn: false });
  });
});

describe("people entered from the wizard", () => {
  it("enters people already in the event and new ones, once each", async () => {
    await addPerson(db, { name: "Ada Quill", club: "North Hall" });
    await addPerson(db, { name: "Bram Orrin", club: "" });
    const people = await db.person.findMany({ orderBy: { name: "asc" } });
    const made = await createDivision(
      db,
      {
        ...setup({}),
        people: {
          personIds: people.map((person) => person.id),
          // The first is already on the list: entered, not added twice.
          added: [
            { name: "Ada  Quill", club: "North Hall" },
            { name: "Cora Venn", club: "South Yard" },
            { name: " ", club: "" },
          ],
        },
      },
    );
    expect(made.message).toBe("Wizard is set up with 3 people entered.");
    expect(await db.person.count()).toBe(3);
    const view = await loadDivisionView(db, made.id, "desk");
    expect(view.entrants.map((person) => person.name)).toEqual(["Ada Quill", "Bram Orrin", "Cora Venn"]);
    expect(view.others).toEqual([]);
    // Someone added here starts not checked in, with gear not checked yet.
    expect(view.people.every((person) => !person.checkedIn && person.gear === "notYet")).toBe(true);
  });
});
