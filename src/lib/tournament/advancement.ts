// Who goes from the pools to the bracket, and in what seeding order.
//
// planAdvancement reads the pool tables and the overall standings (both
// from standings.ts) and says who advances, how each tie at the cut was
// broken, and which ties still have to be settled before anyone can go
// through. It never settles a tie itself.
//
// Seeding:
//   "A number overall"         the overall standings, best first.
//   "A number from each pool"  every pool winner first, then every runner
//                              up, and so on. People with the same pool
//                              place are put in the order of the overall
//                              standings.
//
// Pure: no database or framework imports.
import type { AdvanceMode } from "./formats";
import { compareText, makeRandom, shuffled } from "./random";
import type { Separation } from "./ranking";
import type { StandingRow } from "./standings";

export interface PoolTable {
  number: number;
  rows: StandingRow[];
}

export interface Advancer {
  id: string;
  // 1 for the top seed.
  seed: number;
  poolNumber: number | null;
  // Their place in their own pool's table, 1 for the winner.
  poolPlace: number | null;
}

// A tie that the last resort has to settle before the bracket can be made.
export interface OpenTie {
  // "cut": some of these people advance and some do not.
  // "seeding": they all advance, but their order in the bracket is not settled.
  where: "cut" | "seeding";
  // The pool whose table they are level in. Null for the overall standings.
  poolNumber: number | null;
  ids: string[];
}

// How the last person in was separated from the first person out.
export interface CutNote {
  poolNumber: number | null;
  lastIn: string;
  firstOut: string;
  separatedBy: Separation;
}

export interface AdvancePlan {
  advancers: Advancer[];
  // Everyone who does not advance, best first, by the overall standings.
  staying: string[];
  openTies: OpenTie[];
  cutNotes: CutNote[];
}

// The run of rows around "index" that are level with each other.
function groupAround(rows: readonly StandingRow[], index: number): { start: number; end: number } {
  let start = index;
  while (start > 0 && rows[start].separatedBy === null) start -= 1;
  let end = index;
  while (end + 1 < rows.length && rows[end + 1].separatedBy === null) end += 1;
  return { start, end };
}

// Looks at one table and a number of people to take from the top of it.
function readTable(rows: readonly StandingRow[], take: number, poolNumber: number | null, openTies: OpenTie[], cutNotes: CutNote[]): void {
  const taken = Math.min(take, rows.length);
  const seen = new Set<number>();
  for (let index = 1; index < rows.length; index++) {
    if (rows[index].separatedBy !== null) continue;
    const { start, end } = groupAround(rows, index);
    if (seen.has(start)) continue;
    seen.add(start);
    const ids = rows.slice(start, end + 1).map((row) => row.id);
    if (start < taken && end >= taken) openTies.push({ where: "cut", poolNumber, ids });
    else if (end < taken) openTies.push({ where: "seeding", poolNumber, ids });
  }
  if (taken > 0 && taken < rows.length) {
    const by = rows[taken].separatedBy;
    if (by !== null) cutNotes.push({ poolNumber, lastIn: rows[taken - 1].id, firstOut: rows[taken].id, separatedBy: by });
  }
}

export function planAdvancement(input: { pools: readonly PoolTable[]; overall: readonly StandingRow[]; mode: AdvanceMode; count: number }): AdvancePlan {
  const { pools, overall, mode } = input;
  const count = Math.max(0, Math.floor(input.count));
  const openTies: OpenTie[] = [];
  const cutNotes: CutNote[] = [];
  const overallPlace = new Map(overall.map((row, index) => [row.id, index]));
  const poolOf = new Map<string, { number: number; place: number }>();
  for (const pool of pools) pool.rows.forEach((row, index) => poolOf.set(row.id, { number: pool.number, place: index + 1 }));

  let ordered: string[];
  if (mode === "overall") {
    readTable(overall, count, null, openTies, cutNotes);
    ordered = overall.slice(0, count).map((row) => row.id);
  } else {
    const through: string[] = [];
    for (const pool of pools) {
      readTable(pool.rows, count, pool.number, openTies, cutNotes);
      through.push(...pool.rows.slice(0, count).map((row) => row.id));
    }
    const place = (id: string) => poolOf.get(id)?.place ?? 0;
    const overallOf = (id: string) => overallPlace.get(id) ?? Number.MAX_SAFE_INTEGER;
    ordered = through.sort((a, b) => place(a) - place(b) || overallOf(a) - overallOf(b));
    // Two people with the same pool place are seeded by the overall
    // standings. If those cannot separate them, the order is not settled.
    const noted = new Set<string>();
    for (let index = 1; index < ordered.length; index++) {
      const above = ordered[index - 1];
      const below = ordered[index];
      if (place(above) !== place(below)) continue;
      const a = overallOf(above);
      const b = overallOf(below);
      if (a >= overall.length || b >= overall.length) continue;
      const group = groupAround(overall, a);
      if (b < group.start || b > group.end) continue;
      const ids = overall.slice(group.start, group.end + 1).map((row) => row.id);
      const key = ids.join("|");
      if (noted.has(key)) continue;
      noted.add(key);
      openTies.push({ where: "seeding", poolNumber: null, ids });
    }
  }

  const advancing = new Set(ordered);
  return {
    advancers: ordered.map((id, index) => ({
      id,
      seed: index + 1,
      poolNumber: poolOf.get(id)?.number ?? null,
      poolPlace: poolOf.get(id)?.place ?? null,
    })),
    staying: overall.filter((row) => !advancing.has(row.id)).map((row) => row.id),
    openTies,
    cutNotes,
  };
}

// Seeding a bracket that has no pools before it: people with a seed number
// first, strongest first, then everyone else in an order that is random but
// fixed by the draw number. Returns the person ids, top seed first.
export function seedDirect(entrants: readonly { id: string; seed: number | null }[], drawSeed: number): string[] {
  const everyone = [...entrants].sort((a, b) => compareText(a.id, b.id));
  const seeded = everyone.filter((entrant) => entrant.seed !== null).sort((a, b) => (a.seed as number) - (b.seed as number) || compareText(a.id, b.id));
  const rest = shuffled(
    everyone.filter((entrant) => entrant.seed === null),
    makeRandom(drawSeed),
  );
  return [...seeded, ...rest].map((entrant) => entrant.id);
}
