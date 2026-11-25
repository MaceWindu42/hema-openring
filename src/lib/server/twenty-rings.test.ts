// Up to 20 rings: big events run 8, 9 or even 12. The desk, the ring
// screens, the overview and the planner all take 20.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_PANELS, chooseLayout, intoPages, UP_NEXT_RINGS } from "@/lib/overview";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { addMatch, loadDeskData, MAX_RINGS, moveMatch, updateSettings } from "./desk";
import { loadPlanner } from "./planner";
import { forgetPublicBody, loadPublicState } from "./public-state";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;

beforeEach(async () => {
  db = await freshThreeRings();
  forgetPublicBody();
});

afterAll(async () => {
  await closeDb();
});

describe("twenty rings", () => {
  it("is the most the desk allows", () => {
    expect(MAX_RINGS).toBe(20);
  });

  it("sets up twenty rings, each with its own list, screens and scoreboard", async () => {
    await updateSettings(db, { ringCount: 20 });
    await addMatch(db, { ringNumber: 20, eventId: "demo-division", redFighterId: "demo-fighter-1", blueFighterId: "demo-fighter-3" });
    await moveMatch(db, "demo-match-2", 17);

    const desk = await loadDeskData(db, "desk");
    expect(desk.tournament.ringCount).toBe(20);
    expect(desk.rings.map((ring) => ring.number)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    expect(desk.rings[19].matches.map((match) => match.red)).toEqual(["Aldous Venn"]);
    expect(desk.rings[16].matches.map((match) => match.red)).toEqual(["Tobias Achterberg"]);

    expect((await loadRingSnapshot(db, 20))?.matches).toHaveLength(1);
    expect((await loadBoardState(db, 20))?.ringNumber).toBe(20);
    expect(await loadRingSnapshot(db, 21)).toBeNull();

    const planner = await loadPlanner(db);
    expect(planner.rings).toHaveLength(20);
    const state = await loadPublicState(db);
    expect(state?.rings).toHaveLength(20);
  });

  it("fits twenty busy rings on the overview in pages of at most nine panels", () => {
    const rings = Array.from({ length: 20 }, (_, index) => index + 1);
    const pages = intoPages(rings, MAX_PANELS);
    expect(pages.map((page) => page.length)).toEqual([7, 7, 6]);
    for (const page of pages) expect(chooseLayout(page.length).columns * chooseLayout(page.length).rows).toBeGreaterThanOrEqual(page.length);
    expect(intoPages(rings, UP_NEXT_RINGS).flat()).toEqual(rings);
  });
});
