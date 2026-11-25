// A ring fighting a semi-final with nothing else in its list is not
// finished: the final and the bronze match will be made there (finding M9
// of the design review).
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { PublicState } from "@/lib/public-types";
import { toComeText } from "@/lib/to-come";
import { playMatch, stageMatches, view } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { confirmAdvancement } from "./divisions";
import { loadPublicState } from "./public-state";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;
const EVENT = "demo-division-2";
const NOW = Date.UTC(2026, 10, 21, 10, 0, 0);

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

const openBracket = async () => (await stageMatches(db, EVENT, "bracket")).filter((match) => match.status === "queued");

// The bracket shared by rings 2 and 3, with the final and the bronze match
// on ring 3, played to the semi-finals: one semi-final on ring 2, the other
// on ring 3. Nothing else is listed on rings 2 and 3.
async function semiFinals(): Promise<void> {
  await db.match.deleteMany({ where: { ring: { number: { in: [2, 3] } }, status: "queued" } });
  await db.event.update({ where: { id: EVENT }, data: { bronzeMatch: true } });
  const seeds = (await view(db, EVENT)).advance?.expect ?? [];
  await confirmAdvancement(db, EVENT, { expect: seeds, rings: [2, 3], closingRing: 3 });
  for (let turn = 0; turn < 4; turn++) {
    const open = await openBracket();
    if (open.length === 0 || open.every((match) => match.round === 4)) break;
    for (const match of open.filter((item) => item.round !== 4)) await playMatch(db, match.id, { red: 3 });
  }
}

describe("bracket matches still to come on a ring", () => {
  it("are named on the board, the scorekeeper's picture and the public picture during a semi-final", async () => {
    await semiFinals();
    const board = await loadBoardState(db, 3, NOW);
    expect(board?.current?.stage).toBe("Semi-final");
    expect(board?.queued).toBe(0);
    expect(board?.toCome).toEqual(["Final", "Bronze match"]);
    const snapshot = await loadRingSnapshot(db, 3, NOW);
    expect(snapshot?.toCome).toEqual(["Final", "Bronze match"]);
    // Ring 2 has its semi-final and nothing more to come.
    expect((await loadBoardState(db, 2, NOW))?.toCome).toEqual([]);
    const state = (await loadPublicState(db, NOW)) as PublicState;
    expect(state.rings.map((ring) => ring.toCome)).toEqual([[], [], ["Final", "Bronze match"]]);
  });

  it("are gone once they are made, and the ring is finished after the last one", async () => {
    await semiFinals();
    for (const match of await openBracket()) await playMatch(db, match.id, { red: 3 });
    // Both semi-finals are confirmed: the final and the bronze match exist.
    expect((await loadBoardState(db, 3, NOW))?.toCome).toEqual([]);
    for (const stage of ["bracket", "bronze"]) {
      for (const match of (await stageMatches(db, EVENT, stage)).filter((item) => item.status === "queued")) await playMatch(db, match.id, { red: 3 });
    }
    const board = await loadBoardState(db, 3, NOW);
    expect(board?.current).toBeNull();
    expect(board?.toCome).toEqual([]);
  });

  it("are worded plainly", () => {
    expect(toComeText(["Final"])).toBe("the final");
    expect(toComeText(["Semi-final", "Final", "Bronze match"])).toBe("the semi-final, the final and the bronze match");
    expect(toComeText(["Losers round 1", "Losers round 2", "Losers final", "Grand final"])).toBe("the losers round 1, the losers round 2 and 2 more");
    expect(toComeText([])).toBeNull();
  });
});
