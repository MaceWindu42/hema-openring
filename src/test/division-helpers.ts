// Helpers for tests that run a division against a real (temporary) data
// file: finding its matches and giving them results the way a scorekeeper
// would, through the same code that receives entries from a ring.
import type { EntryVerdict } from "@/lib/ring-types";
import type { Db } from "@/lib/server/db";
import { loadDivisionView, type DivisionView } from "@/lib/server/divisions";
import { receiveEntries } from "@/lib/server/receive";

let counter = 0;
export const NOW = Date.UTC(2026, 10, 21, 10, 0, 0);

export interface Outcome {
  // Clean one-point hits for each fighter.
  red?: number;
  blue?: number;
  // Hits by red that blue answered with an afterblow. Each is one point to
  // red under the bundled priority rule set, and a dirty exchange for both.
  redWithAfterblow?: number;
  blueWithAfterblow?: number;
  doubles?: number;
  // Ends the match another way: a forfeit by this side, or this side could
  // not continue (with the referee's winner).
  forfeitBy?: "red" | "blue";
  couldNotContinue?: { side: "red" | "blue"; winner: "red" | "blue" | "draw"; note?: string };
}

const entry = (matchId: string, kind: string, extra: object = {}) => ({
  id: `division-entry-${String(++counter).padStart(6, "0")}`,
  matchId,
  kind,
  clockMs: 0,
  createdAt: 9_000_000,
  ...extra,
});

// Scores one match from start to confirmed result. The hits are recorded
// as the "low" category of the bundled rule set unless "category" says
// otherwise. Each call is a minute later than the one before, so results
// have an order.
export async function playMatch(db: Db, matchId: string, outcome: Outcome, options: { category?: string; answer?: string } = {}): Promise<EntryVerdict[]> {
  const match = await db.match.findUniqueOrThrow({ where: { id: matchId }, include: { ring: true } });
  const category = options.category ?? "low";
  const entries: object[] = [];
  if (outcome.forfeitBy) {
    // A forfeit that waited through a dropped connection: it is kept as it is.
    const verdicts = await receiveEntries(db, {
      ringNumber: match.ring.number,
      deviceId: null,
      sentAt: 9_000_000,
      entries: [{ ...entry(matchId, "result", { ending: "forfeit", side: outcome.forfeitBy }), createdAt: 9_000_000 - 60_000 }],
      now: NOW + counter * 60_000,
    });
    return verdicts;
  }
  let clockMs = 0;
  entries.push(entry(matchId, "clock_start"));
  const hit = (side: "red" | "blue", extra: object = {}) => {
    clockMs += 2_000;
    entries.push(entry(matchId, "hit", { side, categoryId: category, clockMs, ...extra }));
  };
  for (let index = 0; index < (outcome.red ?? 0); index++) hit("red");
  for (let index = 0; index < (outcome.blue ?? 0); index++) hit("blue");
  for (let index = 0; index < (outcome.redWithAfterblow ?? 0); index++) hit("red", { categoryId: "high", afterblow: { categoryId: options.answer ?? "low" } });
  for (let index = 0; index < (outcome.blueWithAfterblow ?? 0); index++) hit("blue", { categoryId: "high", afterblow: { categoryId: options.answer ?? "low" } });
  for (let index = 0; index < (outcome.doubles ?? 0); index++) {
    clockMs += 2_000;
    entries.push(entry(matchId, "double", { higher: "equal", clockMs }));
  }
  if (outcome.couldNotContinue) {
    entries.push(entry(matchId, "hold_start", { clockMs }));
    entries.push(entry(matchId, "result", { clockMs, ending: "couldNotContinue", ...outcome.couldNotContinue }));
  } else {
    entries.push(entry(matchId, "clock_stop", { clockMs }));
    entries.push(entry(matchId, "result", { clockMs }));
  }
  return receiveEntries(db, { ringNumber: match.ring.number, deviceId: null, sentAt: 9_000_000, entries, now: NOW + counter * 60_000 });
}

export const view = (db: Db, eventId: string): Promise<DivisionView> => loadDivisionView(db, eventId, "desk", NOW);

// The division's matches of one stage, in the order they were made.
export async function stageMatches(db: Db, eventId: string, stage: string) {
  return db.match.findMany({
    where: { eventId, stage },
    orderBy: [{ createdAt: "asc" }, { position: "asc" }],
    include: { red: true, blue: true, ring: true, pool: true },
  });
}

// The match between two people in a stage, whichever of them is red.
export async function matchBetween(db: Db, eventId: string, stage: string, a: string, b: string) {
  const found = (await stageMatches(db, eventId, stage)).find(
    (match) => (match.redFighterId === a && match.blueFighterId === b) || (match.redFighterId === b && match.blueFighterId === a),
  );
  if (!found) throw new Error(`No ${stage} match between ${a} and ${b}`);
  return found;
}

// Gives the match between two people a result in which "winner" beats
// "loser" by this many clean one-point hits to nothing.
export async function beats(db: Db, eventId: string, stage: string, winner: string, loser: string, hits = 3, extra: Outcome = {}): Promise<void> {
  const match = await matchBetween(db, eventId, stage, winner, loser);
  const side = match.redFighterId === winner ? "red" : "blue";
  const verdicts = await playMatch(db, match.id, { [side]: hits, ...extra });
  const refused = verdicts.find((verdict) => verdict.status !== "accepted");
  if (refused) throw new Error(`An entry was not accepted: ${JSON.stringify(refused)}`);
}

// Runs a division with pools and a bracket from the draw to the last match:
// two pools, everyone beats the people drawn after them, the bracket is
// made on the given ring, and the better seed wins every bracket match.
// Returns the people in seed order.
export async function runToTheEnd(db: Db, eventId: string, options: { bracketRing?: number; drawNumber?: number } = {}): Promise<string[]> {
  const { acceptDraw, confirmAdvancement, makePoolMatches } = await import("@/lib/server/divisions");
  await acceptDraw(db, eventId, { poolCount: 2, drawNumber: options.drawNumber ?? 424242 });
  await makePoolMatches(db, eventId);
  const drawn = await view(db, eventId);
  for (const [index, pool] of drawn.pools.entries()) {
    const members = pool.members.map((member) => member.id);
    for (let winner = 0; winner < members.length; winner++) {
      for (let loser = winner + 1; loser < members.length; loser++) await beats(db, eventId, "pool", members[winner], members[loser], 3 - index);
    }
  }
  const seeds = (await view(db, eventId)).advance?.expect ?? [];
  await confirmAdvancement(db, eventId, { ringNumber: options.bracketRing ?? 1, expect: seeds });
  const seedOf = new Map(seeds.map((id, index) => [id, index + 1]));
  for (let turn = 0; turn < 12; turn++) {
    const open = [...(await stageMatches(db, eventId, "bracket")), ...(await stageMatches(db, eventId, "bronze"))].filter((match) => match.status === "queued");
    if (open.length === 0) break;
    for (const match of open) {
      const redWins = (seedOf.get(match.redFighterId) ?? 999) < (seedOf.get(match.blueFighterId) ?? 999);
      await playMatch(db, match.id, redWins ? { red: 3 } : { blue: 3 });
    }
  }
  return seeds;
}

// Runs an elimination-only division as a double elimination bracket from
// the seeding to the last match. "pick" chooses each winner (the better
// seed unless given). Returns the people in seed order and every bracket
// match in the order it was fought.
export async function runDoubleToTheEnd(
  db: Db,
  eventId: string,
  options: {
    reset?: boolean;
    rings?: number[];
    closingRing?: number;
    pick?: (match: { red: string; blue: string; part: string; seedOf: (id: string) => number }) => "red" | "blue";
  } = {},
): Promise<{ seeds: string[]; fought: { id: string; part: string; round: number | null; red: string; blue: string; winner: string; ring: number }[] }> {
  const { confirmAdvancement, setDivisionFormat } = await import("@/lib/server/divisions");
  await setDivisionFormat(db, eventId, { bracketType: "double", ...(options.reset === undefined ? {} : { bracketReset: options.reset }) });
  const seeds = (await view(db, eventId)).advance?.expect ?? [];
  await confirmAdvancement(db, eventId, { expect: seeds, rings: options.rings ?? [1], closingRing: options.closingRing });
  const seedOf = (id: string) => seeds.indexOf(id) + 1 || 999;
  const pick = options.pick ?? (({ red, blue }) => (seedOf(red) < seedOf(blue) ? "red" : "blue"));
  const fought: { id: string; part: string; round: number | null; red: string; blue: string; winner: string; ring: number }[] = [];
  for (let turn = 0; turn < 200; turn++) {
    const open = (await stageMatches(db, eventId, "bracket")).filter((match) => match.status === "queued");
    if (open.length === 0) break;
    const match = open[0];
    const side = pick({ red: match.redFighterId, blue: match.blueFighterId, part: match.bracketPart, seedOf });
    const verdicts = await playMatch(db, match.id, { [side]: 3 });
    const refused = verdicts.find((verdict) => verdict.status !== "accepted");
    if (refused) throw new Error(`An entry was not accepted: ${JSON.stringify(refused)}`);
    fought.push({
      id: match.id,
      part: match.bracketPart,
      round: match.round,
      red: match.redFighterId,
      blue: match.blueFighterId,
      winner: side === "red" ? match.redFighterId : match.blueFighterId,
      ring: match.ring.number,
    });
  }
  return { seeds, fought };
}
