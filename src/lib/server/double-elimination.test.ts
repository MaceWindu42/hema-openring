// A double elimination division run on the server against a real
// (temporary) data file: made, fought from the first round to the placings
// through the same code a scorekeeper's entries go through, with the grand
// final's second match both played and not, matches reopened in the losers
// bracket and at the grand final, the rings, the names on every screen and
// the results file.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshThreeRings } from "@/test/helpers";
import { playMatch, runDoubleToTheEnd, stageMatches, view } from "@/test/division-helpers";
import { closeDb, type Db } from "./db";
import { reopenMatch } from "./desk";
import { confirmAdvancement, divisionResultsCsv, setBracketRings, setDivisionFormat } from "./divisions";
import { loadBoardState, loadRingSnapshot } from "./ring-state";

let db: Db;
const EVENT = "demo-division-2";

beforeEach(async () => {
  db = await freshThreeRings();
});

afterAll(async () => {
  await closeDb();
});

// The people of the division in seed order, once it is made a double
// elimination bracket on the given rings.
async function makeDouble(options: { reset?: boolean; rings?: number[]; closingRing?: number } = {}): Promise<string[]> {
  await setDivisionFormat(db, EVENT, { bracketType: "double", ...(options.reset === undefined ? {} : { bracketReset: options.reset }) });
  const seeds = (await view(db, EVENT)).advance?.expect ?? [];
  await confirmAdvancement(db, EVENT, { expect: seeds, rings: options.rings ?? [1], closingRing: options.closingRing });
  return seeds;
}

const openMatches = async () => (await stageMatches(db, EVENT, "bracket")).filter((match) => match.status === "queued");

// Plays the first waiting match: the better seed wins unless "upset".
async function playNext(seeds: string[], upset = false) {
  const [match] = await openMatches();
  const seedOf = (id: string) => seeds.indexOf(id) + 1;
  const redBetter = seedOf(match.redFighterId) < seedOf(match.blueFighterId);
  const verdicts = await playMatch(db, match.id, redBetter !== upset ? { red: 3 } : { blue: 3 });
  expect(verdicts.every((verdict) => verdict.status === "accepted")).toBe(true);
  return match;
}

// Plays until the first waiting match is of this part and round.
async function playUntil(seeds: string[], part: string, round: number) {
  for (let turn = 0; turn < 40; turn++) {
    const [match] = await openMatches();
    if (!match || (match.bracketPart === part && match.round === round)) return match;
    await playNext(seeds);
  }
  throw new Error(`Never reached ${part} ${round}`);
}

describe("a double elimination division of 7", () => {
  it("can be chosen before the bracket is made, and not after", async () => {
    await setDivisionFormat(db, EVENT, { bracketType: "double" });
    const before = await view(db, EVENT);
    expect(before.bracketType).toBe("double");
    expect(before.advance?.bracketSummary).toBe(
      "7 people in a double elimination bracket of 8. The top seed has a bye in the first round. A first loss sends a fighter to the losers bracket, a second puts them out. The two bracket champions meet in the grand final. If the losers bracket champion wins it, a second match decides it. Third is the loser of the losers final.",
    );
    await confirmAdvancement(db, EVENT, { expect: before.advance?.expect ?? [], rings: [1] });
    await expect(setDivisionFormat(db, EVENT, { bracketType: "single" })).rejects.toThrow(/its kind cannot change/);
    const made = await view(db, EVENT);
    expect(made.locks.bracketType).not.toBeNull();
    expect(made.bracket?.kind).toBe("double");
    expect(made.bracket?.rounds.map((round) => round.name)).toEqual(["Winners quarter-finals", "Winners semi-finals", "Winners final"]);
    expect(made.bracket?.losers.map((round) => round.name)).toEqual(["Losers round 1", "Losers round 2", "Losers round 3", "Losers final"]);
    // Seed 1 has a bye, so the first place of losers round 1 is a bye too.
    expect(made.bracket?.losers[0].matches[0]).toMatchObject({ part: "losers", status: "bye", red: { from: "Bye" }, blue: { from: "Loser of winners quarter-final 2" } });
    expect(made.bracket?.grandFinal).toMatchObject({ part: "grandFinal", red: { from: "Winner of the winners final" }, blue: { from: "Winner of the losers final" } });
    expect(made.bracket?.reset).toMatchObject({ part: "reset", status: "waiting", red: { from: "If needed" } });
    expect(made.format).toBe("eliminationOnly");
  });

  it("runs from the first round to the placings, with the grand final deciding it when the winners bracket champion wins", async () => {
    const { seeds, fought } = await runDoubleToTheEnd(db, EVENT);
    // 7 people: everyone but the champion loses twice, except the
    // runner-up who may lose once: 2 x (7 - 1) matches, no second final.
    expect(fought).toHaveLength(12);
    expect(fought.some((match) => match.part === "reset")).toBe(false);
    const losses = new Map<string, number>();
    for (const match of fought) {
      const loser = match.winner === match.red ? match.blue : match.red;
      losses.set(loser, (losses.get(loser) ?? 0) + 1);
    }
    expect(Math.max(...losses.values())).toBe(2);
    expect(losses.get(seeds[0])).toBeUndefined();

    const done = await view(db, EVENT);
    expect(done.placings?.map((item) => item.fighter.id)).toHaveLength(7);
    expect(done.placings?.[0].fighter.id).toBe(seeds[0]);
    expect(done.placings?.[1].fighter.id).toBe(seeds[1]);
    const losersFinal = fought.find((match) => match.part === "losers" && match.round === 4);
    expect(done.placings?.[2].fighter.id).toBe(losersFinal?.winner === losersFinal?.red ? losersFinal?.blue : losersFinal?.red);
    expect(done.placings?.map((item) => item.place)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(done.bracket?.reset).toBeNull();
    expect(done.bracket?.grandFinal?.status).toBe("finished");
  });

  it("plays a second grand final when the losers bracket champion wins the first", async () => {
    const { seeds, fought } = await runDoubleToTheEnd(db, EVENT, {
      pick: ({ red, blue, part, seedOf }) => (part === "grandFinal" ? "blue" : seedOf(red) < seedOf(blue) ? "red" : "blue"),
    });
    expect(fought).toHaveLength(13);
    const second = fought[fought.length - 1];
    expect(second.part).toBe("reset");
    // The same two fight again, the winners bracket champion in the first corner.
    expect(second.red).toBe(seeds[0]);
    const done = await view(db, EVENT);
    expect(done.placings?.[0].fighter.id).toBe(second.winner);
    expect(done.bracket?.reset?.status).toBe("finished");
    expect(done.matches.find((match) => match.id === second.id)?.stage).toBe("Grand final, second match");
  });

  it("lets the grand final decide it when the organiser switched the second match off", async () => {
    const { fought } = await runDoubleToTheEnd(db, EVENT, {
      reset: false,
      pick: ({ red, blue, part, seedOf }) => (part === "grandFinal" ? "blue" : seedOf(red) < seedOf(blue) ? "red" : "blue"),
    });
    expect(fought).toHaveLength(12);
    const final = fought[fought.length - 1];
    expect(final.part).toBe("grandFinal");
    const done = await view(db, EVENT);
    expect(done.placings?.[0].fighter.id).toBe(final.blue);
    expect(done.placings?.[1].fighter.id).toBe(final.red);
    expect(done.bracket?.reset).toBeNull();
  });

  it("never has anybody due in two matches at once, in either bracket", async () => {
    const seeds = await makeDouble();
    for (let turn = 0; turn < 20; turn++) {
      const open = await openMatches();
      if (open.length === 0) break;
      const due = open.flatMap((match) => [match.redFighterId, match.blueFighterId]);
      expect(new Set(due).size).toBe(due.length);
      await playNext(seeds, turn % 3 === 1);
    }
    expect((await view(db, EVENT)).placings).toHaveLength(7);
  });

  it("names each match on the scorekeeper and the scoreboard, and lets every one of them go to sudden death", async () => {
    const seeds = await makeDouble();
    const losersMatch = await playUntil(seeds, "losers", 2);
    const snapshot = await loadRingSnapshot(db, 1);
    const shown = snapshot?.matches.find((match) => match.id === losersMatch?.id);
    expect(shown?.stage).toBe("Losers round 2");
    expect(shown?.needsWinner).toBe(true);
    // The other made-up division's practice matches are first on ring 1.
    await db.match.deleteMany({ where: { stage: null } });
    const board = await loadBoardState(db, 1);
    expect(board?.current?.stage).toBe("Losers round 2");
    await playUntil(seeds, "losers", 4);
    expect((await loadBoardState(db, 1))?.current?.stage).toBe("Losers final");
    await playUntil(seeds, "grandFinal", 1);
    expect((await loadBoardState(db, 1))?.current?.stage).toBe("Grand final");
    expect((await loadRingSnapshot(db, 1))?.matches[0].needsWinner).toBe(true);
  });

  it("puts the early rounds of both brackets on the chosen rings by section, and the late ones on the closing ring", async () => {
    const { fought } = await runDoubleToTheEnd(db, EVENT, { rings: [2, 3], closingRing: 1 });
    const ringOf = (part: string, round: number) => fought.filter((match) => match.part === part && match.round === round).map((match) => match.ring);
    expect(ringOf("winners", 8).sort()).toEqual([2, 3, 3]);
    expect(ringOf("winners", 4)).toEqual([2, 3]);
    expect(ringOf("winners", 2)).toEqual([1]);
    // Losers round 1 has one real match (seed 1's bye leaves the other
    // place a bye): the losers of the bottom two first-round matches, on ring 3.
    expect(ringOf("losers", 1)).toEqual([3]);
    expect(ringOf("losers", 2).sort()).toEqual([2, 3]);
    expect(ringOf("losers", 3)).toEqual([1]);
    expect(ringOf("losers", 4)).toEqual([1]);
    expect(ringOf("grandFinal", 1)).toEqual([1]);
    const shown = await view(db, EVENT);
    expect(shown.bracketRingsText).toBe(
      "Rings 2 and 3 share the early rounds of both brackets, top to bottom. The matches that join their parts, the late losers rounds and the grand final are on ring 1.",
    );
  });

  it("writes the part of the bracket on each match in the results file", async () => {
    await runDoubleToTheEnd(db, EVENT);
    const { text } = await divisionResultsCsv(db, EVENT);
    const lines = text.split("\r\n");
    const header = lines.findIndex((line) => line.startsWith("stage,round,ring"));
    const columns = lines[header].split(",");
    const partColumn = columns.indexOf("bracket part");
    expect(partColumn).toBeGreaterThan(0);
    const rows = lines.slice(header + 1).filter(Boolean).map((line) => line.split(","));
    expect(new Set(rows.map((row) => row[partColumn]))).toEqual(new Set(["winners", "losers", "grand final"]));
    expect(rows.find((row) => row[0] === "Losers final")?.[partColumn]).toBe("losers");
    expect(text).toContain("Format,Double elimination only");
  });
});

describe("reopening a match in a double elimination bracket", () => {
  it("takes the next losers match off when a losers match is reopened, and makes it again when it is decided", async () => {
    const seeds = await makeDouble();
    const next = await playUntil(seeds, "losers", 3);
    expect(next).toBeDefined();
    const feeder = (await stageMatches(db, EVENT, "bracket")).find((match) => match.bracketPart === "losers" && match.round === 2 && match.status === "finished");
    expect(feeder).toBeDefined();
    const message = await reopenMatch(db, feeder?.id as string);
    expect(message).toMatch(/taken off the list/);
    expect((await stageMatches(db, EVENT, "bracket")).some((match) => match.bracketPart === "losers" && match.round === 3)).toBe(false);
    // Decided again, the same way: the next losers match is back.
    await playMatch(db, feeder?.id as string, { red: 1 });
    expect((await stageMatches(db, EVENT, "bracket")).some((match) => match.bracketPart === "losers" && match.round === 3)).toBe(true);
  });

  it("takes both the winner's next match and the loser's drop-in match off when a winners match is reopened", async () => {
    const seeds = await makeDouble();
    await playUntil(seeds, "winners", 4);
    // Every first-round match is done, so their losers have dropped in.
    const firstRound = (await stageMatches(db, EVENT, "bracket")).filter((match) => match.bracketPart === "winners" && match.round === 8);
    const reopened = firstRound[firstRound.length - 1];
    const before = await stageMatches(db, EVENT, "bracket");
    await reopenMatch(db, reopened.id);
    const after = await stageMatches(db, EVENT, "bracket");
    const gone = before.filter((match) => !after.some((item) => item.id === match.id));
    expect(gone.map((match) => `${match.bracketPart} ${match.round}`).sort()).toEqual(["losers 1", "winners 4"]);
  });

  it("refuses when the next match has started", async () => {
    const seeds = await makeDouble();
    const next = await playUntil(seeds, "losers", 3);
    await playMatch(db, next?.id as string, { red: 1 });
    const feeder = (await stageMatches(db, EVENT, "bracket")).find((match) => match.bracketPart === "losers" && match.round === 2 && match.status === "finished");
    await expect(reopenMatch(db, feeder?.id as string)).rejects.toThrow(/has already finished, so this result stands/);
  });

  it("takes the second grand final away when the grand final is reopened and won the other way", async () => {
    const seeds = await makeDouble();
    const final = await playUntil(seeds, "grandFinal", 1);
    // The losers bracket champion wins: a second match is listed.
    await playMatch(db, final?.id as string, { blue: 3 });
    const listed = await stageMatches(db, EVENT, "bracket");
    expect(listed.some((match) => match.bracketPart === "reset")).toBe(true);
    expect((await view(db, EVENT)).locks.reset).not.toBeNull();
    await expect(setDivisionFormat(db, EVENT, { bracketReset: false })).rejects.toThrow(/grand final has already been listed/);

    const message = await reopenMatch(db, final?.id as string);
    expect(message).toMatch(/taken off the list/);
    expect((await stageMatches(db, EVENT, "bracket")).some((match) => match.bracketPart === "reset")).toBe(false);
    expect((await view(db, EVENT)).bracket?.reset).toMatchObject({ status: "waiting" });

    // This time the winners bracket champion wins it: no second match.
    await playMatch(db, final?.id as string, { red: 5 });
    const done = await view(db, EVENT);
    expect((await stageMatches(db, EVENT, "bracket")).some((match) => match.bracketPart === "reset")).toBe(false);
    expect(done.bracket?.reset).toBeNull();
    expect(done.placings?.[0].fighter.id).toBe(seeds[0]);
  });

  it("takes the grand final off when the losers final is reopened", async () => {
    const seeds = await makeDouble();
    await playUntil(seeds, "grandFinal", 1);
    const losersFinal = (await stageMatches(db, EVENT, "bracket")).find((match) => match.bracketPart === "losers" && match.round === 4);
    await reopenMatch(db, losersFinal?.id as string);
    expect((await stageMatches(db, EVENT, "bracket")).some((match) => match.bracketPart === "grandFinal")).toBe(false);
  });
});

describe("the rings offered for a new bracket", () => {
  it("are the ring or rings with the shortest queue, until the organiser chooses", async () => {
    // Ring 2 is cleared of its waiting matches, so it is the quietest.
    await db.match.deleteMany({ where: { ring: { number: 2 }, startedAt: null } });
    const offered = await view(db, EVENT);
    expect(offered.bracketRingsSuggested).toBe(true);
    expect(offered.bracketRings).toEqual({ rings: [2], closingRing: 2 });

    await setBracketRings(db, EVENT, { rings: [3] });
    const chosen = await view(db, EVENT);
    expect(chosen.bracketRingsSuggested).toBe(false);
    expect(chosen.bracketRings).toEqual({ rings: [3], closingRing: 3 });
  });

  it("offers every idle ring when several are equally quiet", async () => {
    await db.match.deleteMany({ where: { startedAt: null } });
    expect((await view(db, EVENT)).bracketRings).toEqual({ rings: [1, 2, 3], closingRing: 1 });
  });
});
