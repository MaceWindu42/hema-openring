// How a confirmed result is worded in the desk's Recent activity (finding
// M11 of the design review): the same words as the public screens, so a
// forfeit reads as a forfeit and not as a win 0 to 0.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { activityResult, loadDeskData } from "./desk";
import { receiveEntries } from "./receive";

const pair = { red: { name: "Thea Cinderthorn" }, blue: { name: "Nell Embermere" } };

describe("a result in Recent activity", () => {
  it("names the winner once, with the score", () => {
    expect(activityResult({ ...pair, redScore: 9, blueScore: 1, winner: "red", endReason: "lead" })).toBe("Thea Cinderthorn beat Nell Embermere 9 to 1");
    expect(activityResult({ ...pair, redScore: 2, blueScore: 5, winner: "blue", endReason: "time" })).toBe("Nell Embermere beat Thea Cinderthorn 5 to 2");
  });

  it("says a forfeit is a forfeit, with no score", () => {
    expect(activityResult({ ...pair, redScore: 0, blueScore: 0, winner: "red", endReason: "forfeit" })).toBe("Thea Cinderthorn beat Nell Embermere by forfeit");
  });

  it("adds how it ended when that is not the usual way, and words draws", () => {
    expect(activityResult({ ...pair, redScore: 5, blueScore: 4, winner: "red", endReason: "suddenDeath" })).toBe("Thea Cinderthorn beat Nell Embermere 5 to 4 (sudden death)");
    expect(activityResult({ ...pair, redScore: 3, blueScore: 3, winner: "draw", endReason: "time" })).toBe("Thea Cinderthorn and Nell Embermere drew 3 to 3");
    expect(activityResult({ ...pair, redScore: 0, blueScore: 0, winner: null, endReason: null })).toBe("Thea Cinderthorn against Nell Embermere, result confirmed");
  });
});

describe("Recent activity on the desk", () => {
  let db: Db;
  beforeEach(async () => {
    db = await freshThreeRings();
  });
  afterAll(async () => {
    await closeDb();
  });

  it("words a match given as a forfeit after a final call", async () => {
    const match = await db.match.findUniqueOrThrow({ where: { id: "demo-match-1" }, include: { red: true, blue: true } });
    const at = Date.now();
    await receiveEntries(db, {
      ringNumber: 1,
      deviceId: null,
      sentAt: at,
      now: at,
      entries: [
        { id: "activity-entry-0001", matchId: match.id, kind: "call_start", side: "blue", clockMs: 0, createdAt: at - 61_000 },
        { id: "activity-entry-0002", matchId: match.id, kind: "result", clockMs: 0, ending: "forfeit", side: "blue", createdAt: at },
      ],
    });
    const desk = await loadDeskData(db, "desk");
    expect(desk.activity.find((item) => item.kind === "result")?.text).toBe(`Ring 1: ${match.red.name} beat ${match.blue.name} by forfeit`);
  });
});
