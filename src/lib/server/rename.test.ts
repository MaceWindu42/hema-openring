// Renaming a division, or the event, after it is made: only what is shown
// changes. Everything points at the division's id, so its people, pools,
// matches, screens and the website link carry on as they were.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { loadDeskData, renameDivision, updateSettings } from "./desk";
import { acceptDraw, loadDivisionView, makePoolMatches } from "./divisions";
import { forgetPublicBody, loadPublicState } from "./public-state";
import { buildObjects } from "./website-link/build";

let db: Db;
const OPEN = "demo-division";

beforeEach(async () => {
  db = await freshThreeRings();
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

describe("renaming a division", () => {
  it("works after the pools are drawn and shows everywhere, with nothing else changed", async () => {
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 7 });
    await makePoolMatches(db, OPEN);
    await db.event.update({ where: { id: OPEN }, data: { websiteDivisionId: "web-division-1" } });
    const before = await loadDivisionView(db, OPEN, "desk");
    const linkedBefore = (await buildObjects(db)).length;

    expect(await renameDivision(db, OPEN, "  Open   longsword ")).toBe("Try-it longsword is now called Open longsword. Every screen shows the new name within a few seconds.");

    const after = await loadDivisionView(db, OPEN, "desk");
    expect(after.name).toBe("Open longsword");
    expect(after.pools.map((pool) => pool.members.map((member) => member.id))).toEqual(before.pools.map((pool) => pool.members.map((member) => member.id)));
    expect(after.matches.map((match) => match.id)).toEqual(before.matches.map((match) => match.id));
    const desk = await loadDeskData(db, "desk");
    expect(desk.divisions.find((division) => division.id === OPEN)?.name).toBe("Open longsword");
    expect(desk.rings[0].matches.filter((match) => match.division === "Open longsword").length).toBeGreaterThan(0);
    expect(desk.fighters.find((fighter) => fighter.id === "demo-fighter-1")?.divisions).toContain("Open longsword");
    const state = await loadPublicState(db);
    expect(JSON.stringify(state)).toContain("Open longsword");
    expect(JSON.stringify(state)).not.toContain("Try-it longsword");
    // The website link is keyed on the website's own id for the division,
    // so it still sends the same objects.
    expect((await db.event.findUniqueOrThrow({ where: { id: OPEN } })).websiteDivisionId).toBe("web-division-1");
    expect((await buildObjects(db)).length).toBe(linkedBefore);
  });

  it("refuses an empty name, a name another division has, and says when nothing changed", async () => {
    await expect(renameDivision(db, OPEN, "   ")).rejects.toThrow("Enter a name for the division.");
    await expect(renameDivision(db, OPEN, "try-it WOMEN'S longsword")).rejects.toThrow("There is already a division with that name.");
    await expect(renameDivision(db, OPEN, "x".repeat(81))).rejects.toThrow(/80 letters/);
    await expect(renameDivision(db, "gone", "Anything")).rejects.toThrow(/no longer exists/);
    expect(await renameDivision(db, OPEN, "Try-it longsword")).toBe("The division is already called Try-it longsword.");
    // Changing only the capitals of its own name is allowed.
    expect(await renameDivision(db, OPEN, "TRY-IT LONGSWORD")).toMatch(/is now called TRY-IT LONGSWORD/);
  });
});

describe("renaming the event", () => {
  it("shows the new name on the desk and the public screens", async () => {
    await updateSettings(db, { name: "Spring open" });
    expect((await loadDeskData(db, "desk")).tournament.name).toBe("Spring open");
    expect((await loadPublicState(db))?.tournamentName).toBe("Spring open");
  });
});
