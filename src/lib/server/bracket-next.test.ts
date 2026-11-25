// "Next" in a bracket: only on the match its ring is really offering now,
// and "Final call" on the match being called (finding M8 of the design
// review: every ready match used to say "Next").
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { statusOf } from "@/components/division/Bracket";
import { markBracketNext } from "@/lib/bracket-next";
import type { PublicBracket, PublicBracketMatch, PublicState } from "@/lib/public-types";
import { view } from "@/test/division-helpers";
import { freshThreeRings } from "@/test/helpers";
import { closeDb, type Db } from "./db";
import { confirmAdvancement, setDivisionFormat } from "./divisions";
import { loadPublicState } from "./public-state";
import { receiveEntries } from "./receive";
import { loadBoardState } from "./ring-state";

let db: Db;
const EVENT = "demo-division-2";
const NOW = Date.UTC(2026, 10, 21, 10, 0, 0);

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

const everyMatch = (bracket: PublicBracket): PublicBracketMatch[] =>
  [...bracket.rounds.flatMap((round) => round.matches), ...bracket.losers.flatMap((round) => round.matches), bracket.bronze, bracket.grandFinal, bracket.reset].filter(
    (match): match is PublicBracketMatch => match !== null,
  );

// A double elimination bracket alone on ring 3, so its first round has
// several matches ready on one ring.
async function bracketOnRingThree(): Promise<void> {
  await db.match.deleteMany({ where: { ring: { number: 3 }, status: "queued" } });
  await setDivisionFormat(db, EVENT, { bracketType: "double" });
  const seeds = (await view(db, EVENT)).advance?.expect ?? [];
  await confirmAdvancement(db, EVENT, { expect: seeds, rings: [3] });
}

describe("which bracket match says Next", () => {
  it("marks only the match ring 3 is offering, on the desk and in the public picture", async () => {
    await bracketOnRingThree();
    const board = await loadBoardState(db, 3, NOW);
    const currentId = board?.current?.id;
    expect(currentId).toBeTruthy();

    const desk = (await view(db, EVENT)).bracket as PublicBracket;
    const ready = everyMatch(desk).filter((match) => match.status === "ready" && match.ringNumber === 3);
    expect(ready.length).toBeGreaterThan(1);
    const next = everyMatch(desk).filter((match) => match.upNext);
    expect(next.map((match) => match.matchId)).toEqual([currentId]);
    expect(ready.filter((match) => statusOf(match).chip === "Next")).toHaveLength(1);
    expect(ready.filter((match) => !match.upNext).every((match) => statusOf(match).chip === null && statusOf(match).where === "Ring 3")).toBe(true);

    const state = (await loadPublicState(db, NOW)) as PublicState;
    const shown = state.divisions.find((division) => division.id === EVENT)?.bracket as PublicBracket;
    expect(everyMatch(shown).filter((match) => match.upNext).map((match) => match.matchId)).toEqual([currentId]);
  });

  it("says Final call on the match whose fighter is being called", async () => {
    await bracketOnRingThree();
    const currentId = (await loadBoardState(db, 3, NOW))?.current?.id as string;
    await receiveEntries(db, {
      ringNumber: 3,
      deviceId: null,
      sentAt: 9_000_000,
      entries: [{ id: "next-call-0001", matchId: currentId, kind: "call_start", side: "red", clockMs: 0, createdAt: 9_000_000 }],
      now: NOW,
    });
    const desk = (await view(db, EVENT)).bracket as PublicBracket;
    const called = everyMatch(desk).find((match) => match.matchId === currentId) as PublicBracketMatch;
    expect(called.called).toBe(true);
    expect(statusOf(called).chip).toBe("Final call");
    expect(everyMatch(desk).filter((match) => statusOf(match).chip === "Next")).toHaveLength(0);
  });

  it("never marks a match that has started or is not ready", () => {
    const base = { part: "winners", round: 4, slot: 0, red: { fighter: null, seed: null, from: "x" }, blue: { fighter: null, seed: null, from: "y" }, score: null, winner: null, ringNumber: 1 } as const;
    const bracket: PublicBracket = {
      size: 4,
      ringPlan: { rings: [1], closingRing: 1 },
      kind: "single",
      rounds: [
        {
          round: 4,
          name: "Semi-finals",
          matches: [
            { ...base, status: "on", matchId: "a" },
            { ...base, slot: 1, status: "waiting", matchId: "b" },
          ],
        },
      ],
      bronze: null,
      losers: [],
      grandFinal: null,
      reset: null,
    };
    const marked = markBracketNext(bracket, new Map([["a", { called: false }], ["b", { called: true }]])) as PublicBracket;
    expect(marked.rounds[0].matches.map((match) => [match.upNext, match.called])).toEqual([
      [false, false],
      [false, false],
    ]);
  });
});
