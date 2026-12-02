// A whole division worked out from plain facts: its pool tables, the
// overall standings, who would advance, the bracket as it stands and the
// placings. The server reads the facts from the data file and hands them
// here, so every screen and the results file agree, and all of it can be
// tested with no data file at all.
//
// Pure: no database or framework imports.
import { planAdvancement, type AdvancePlan } from "./advancement";
import {
  BRONZE_KEY,
  bracketCells,
  bracketComplete,
  bracketPlacings,
  bracketSize,
  cellKey,
  placeTheRest,
  standingsGroups,
  standingsPlacings,
  viewBracket,
  type BracketCell,
  type BracketView,
  type CellResult,
  type Placing,
} from "./bracket";
import { doubleCells, doublePlacings, isBracketPart, partKey, viewDouble, type BracketPart, type DoubleView } from "./double-elimination";
import { advancesFromPools, hasBracket, hasFinalPool, hasPools, type AdvanceMode, type FormatId } from "./formats";
import type { RankingRules } from "./ranking";
import { poolMatchCount } from "./round-robin";
import type { MatchStage } from "./stage";
import { rankFighters, tiedGroups, type MatchFacts, type StandingRow } from "./standings";

export interface DivisionEntrant {
  id: string;
  // The pool the person was drawn into, and their place in its drawn order.
  poolNumber: number | null;
  poolPosition: number | null;
  // The lot they drew, if the organiser drew lots for a tie they were in.
  lots: number | null;
  // Set once the organiser has confirmed who advances. A person in a final
  // pool has a seed (their place in its drawn order, 1 first) and no slot.
  bracketSeed: number | null;
  bracketSlot: number | null;
  // Set when the person withdrew after the draw. "setAside" is true when
  // the organiser chose to set their pool results aside: their matches are
  // then left out of every table, as if they had never been in the pool.
  // Otherwise their results stay where they are (the matches they had not
  // fought are forfeits), and they keep the place those results earn.
  // Either way they never advance from the pools.
  withdrawn?: { setAside: boolean } | null;
}

export interface DivisionMatch {
  id: string;
  stage: MatchStage;
  // The part of a double elimination bracket. Null for a single elimination
  // bracket and every other match.
  part?: BracketPart | null;
  poolNumber: number | null;
  round: number | null;
  slot: number | null;
  red: string;
  blue: string;
  // "waiting" has not started. "on" has started (or has a final call out)
  // and has no confirmed result. "finished" has a confirmed result.
  status: "waiting" | "on" | "finished";
  // The confirmed result, when finished.
  facts: MatchFacts | null;
}

export type BracketType = "single" | "double";

export function bracketTypeOf(value: string | null | undefined): BracketType {
  return value === "double" ? "double" : "single";
}

export interface DivisionInput {
  format: FormatId;
  // "single" when left out.
  bracketType?: BracketType;
  // Double elimination only: a second grand final when the losers bracket
  // champion wins the first. On when left out.
  bracketReset?: boolean;
  bronzeMatch: boolean;
  advanceMode: AdvanceMode;
  advanceCount: number;
  ranking: RankingRules;
  entrants: readonly DivisionEntrant[];
  poolNumbers: readonly number[];
  matches: readonly DivisionMatch[];
}

export interface PoolComputed {
  number: number;
  // The people in the pool in their drawn order, apart from anyone whose
  // pool results were set aside.
  members: string[];
  // People drawn into the pool whose results were set aside when they
  // withdrew. They are in no table.
  setAside: string[];
  rows: StandingRow[];
  matchesMade: number;
  matchesDone: number;
  // How many matches the pool has once they are all on a ring.
  matchesWanted: number;
}

// The final pool of "Pools, then a final pool": the people who went
// through, everyone against everyone, and its table, which decides the top
// placings.
export interface FinalPoolComputed {
  // In their drawn order (their seed from the pools, best first).
  members: string[];
  rows: StandingRow[];
  matchesMade: number;
  matchesDone: number;
  matchesWanted: number;
  // Its tie-break matches that have no result yet.
  tieBreaksOpen: number;
  // Every final pool match and tie-break match has a confirmed result.
  complete: boolean;
  // Groups of people its table cannot separate, once every final pool
  // match has a result: a tie-break match can be added for them before the
  // placings are final. Unsettled, they share the place.
  levelGroups: string[][];
}

export interface DivisionComputed {
  pools: PoolComputed[];
  poolsDrawn: boolean;
  // True once the pool matches have been put on the rings.
  poolMatchesMade: boolean;
  // True once any pool match has started. The pools can then no longer be
  // changed.
  poolsLocked: boolean;
  // True when every pool match and every tie-break match has a confirmed
  // result.
  poolsComplete: boolean;
  // Tie-break matches that have no result yet.
  tieBreaksOpen: number;
  // Everyone who is in a pool, ranked together. Null when there are no pools.
  overall: StandingRow[] | null;
  // Who would advance. Null when the format has no pools or no bracket.
  plan: AdvancePlan | null;
  // Groups of people the pool tables cannot separate, when the division
  // has pools only: lots can be drawn for them before the placings are final.
  levelGroups: string[][];
  // True once the organiser has confirmed who advances (to a bracket or to
  // a final pool).
  advanced: boolean;
  // The final pool, once it has been drawn. Null for every other format.
  finalPool: FinalPoolComputed | null;
  // A single elimination bracket as it stands. Null until it has been made,
  // and for double elimination.
  bracket: BracketView | null;
  // A double elimination bracket as it stands. Null until it has been made,
  // and for single elimination.
  double: DoubleView | null;
  // Every place of whichever bracket there is, by its key (see matchKey), in
  // the order matches are made. Empty until the bracket is made.
  cells: { key: string; cell: BracketCell & { part?: BracketPart } }[];
  // A bracket match confirmed with no winner. Nobody can move on from it.
  stalled: { round: number; slot: number; stage: "bracket" | "bronze"; part: BracketPart | null }[];
  // Null until the division's last match is confirmed. A person who
  // withdrew keeps the place their results earned, marked "withdrawn".
  placings: Placing[] | null;
  // Everyone who withdrew after the draw, in the order they were listed.
  withdrawn: string[];
}

const isPoolStage = (match: DivisionMatch) => match.stage === "pool" || match.stage === "tiebreak";
const isFinalPoolStage = (match: DivisionMatch) => match.stage === "finalPool" || match.stage === "finalTiebreak";

// How a bracket match is found in its bracket: "8:0" for the winners
// bracket (and a single elimination bracket), "bronze", "losers:2:1",
// "grandFinal:1:0", "reset:1:0".
export function matchKey(match: { stage: string | null; round: number | null; slot: number | null; part?: string | null }): string {
  if (match.stage === "bronze") return BRONZE_KEY;
  if (isBracketPart(match.part) && match.part !== "winners") return partKey(match.part, match.round ?? 1, match.slot ?? 0);
  return cellKey(match.round ?? 0, match.slot ?? 0);
}

// The result of a bracket match as person ids.
function cellResult(match: DivisionMatch): CellResult {
  const facts = match.facts;
  if (!facts || (facts.winner !== "red" && facts.winner !== "blue")) return { winner: null, loser: null };
  return facts.winner === "red" ? { winner: match.red, loser: match.blue } : { winner: match.blue, loser: match.red };
}

// Rows of a table with some people taken out. The person below someone who
// is taken out keeps the reason they were placed below them, or takes the
// taken-out person's own reason when the two were level, so that ties are
// still read correctly.
export function withoutRows(rows: readonly StandingRow[], out: ReadonlySet<string>): StandingRow[] {
  const kept: StandingRow[] = [];
  let carried: StandingRow["separatedBy"] | undefined;
  for (const row of rows) {
    if (out.has(row.id)) {
      if (carried === undefined || row.separatedBy !== null) carried = row.separatedBy;
      continue;
    }
    if (carried !== undefined && kept.length > 0) {
      kept.push({ ...row, separatedBy: row.separatedBy ?? carried });
    } else {
      kept.push(kept.length === 0 ? { ...row, separatedBy: null } : row);
    }
    carried = undefined;
  }
  return kept;
}

export function computeDivision(input: DivisionInput): DivisionComputed {
  const pooled = hasPools(input.format);
  const knockout = hasBracket(input.format);
  const advances = advancesFromPools(input.format);
  const finalFormat = hasFinalPool(input.format);
  const lots = new Map<string, number>();
  for (const entrant of input.entrants) if (entrant.lots !== null) lots.set(entrant.id, entrant.lots);
  const withdrawn = input.entrants.filter((entrant) => entrant.withdrawn).map((entrant) => entrant.id);
  const setAside = new Set(input.entrants.filter((entrant) => entrant.withdrawn?.setAside).map((entrant) => entrant.id));

  // ---- Pools ---------------------------------------------------------------
  // Matches of anyone whose pool results were set aside count for nothing.
  const poolMatches = input.matches.filter(isPoolStage);
  const counted = poolMatches.filter((match) => !setAside.has(match.red) && !setAside.has(match.blue));
  const facts = counted.filter((match) => match.status === "finished" && match.facts).map((match) => match.facts as MatchFacts);
  const pools: PoolComputed[] = [...input.poolNumbers]
    .sort((a, b) => a - b)
    .map((number) => {
      const drawn = input.entrants
        .filter((entrant) => entrant.poolNumber === number)
        .sort((a, b) => (a.poolPosition ?? 0) - (b.poolPosition ?? 0) || (a.id < b.id ? -1 : 1))
        .map((entrant) => entrant.id);
      const members = drawn.filter((id) => !setAside.has(id));
      const own = counted.filter((match) => match.stage === "pool" && match.poolNumber === number);
      const inPool = new Set(members);
      const ownFacts = facts.filter((item) => inPool.has(item.red) && inPool.has(item.blue));
      // A pool is ranked on the matches between its own people. Before any
      // of them has a result everyone is level, and the table simply lists
      // the pool in its drawn order.
      const ranked = rankFighters(members, ownFacts, input.ranking, lots);
      const rows = ownFacts.length > 0 ? ranked : members.map((id) => ranked.find((row) => row.id === id) as (typeof ranked)[number]);
      return {
        number,
        members,
        setAside: drawn.filter((id) => setAside.has(id)),
        rows,
        matchesMade: own.length,
        matchesDone: own.filter((match) => match.status === "finished").length,
        matchesWanted: poolMatchCount(members.length),
      };
    });
  const poolsDrawn = pools.length > 0;
  const poolMatchesMade = input.matches.some((match) => match.stage === "pool");
  const poolsLocked = poolMatches.some((match) => match.status !== "waiting");
  const tieBreaksOpen = counted.filter((match) => match.stage === "tiebreak" && match.status !== "finished").length;
  const poolsComplete =
    poolsDrawn && poolMatchesMade && pools.every((pool) => pool.matchesMade >= pool.matchesWanted && pool.matchesDone === pool.matchesMade) && tieBreaksOpen === 0;

  const everyone = pools.flatMap((pool) => pool.members);
  const overall = poolsDrawn ? rankFighters(everyone, facts, input.ranking, lots) : null;
  // Nobody who withdrew goes through: the next person in the standings
  // moves up in their place.
  const out = new Set(withdrawn);
  const plan =
    pooled && advances && overall
      ? planAdvancement({
          pools: pools.map((pool) => ({ number: pool.number, rows: withoutRows(pool.rows, out) })),
          overall: withoutRows(overall, out),
          mode: input.advanceMode,
          count: input.advanceCount,
        })
      : null;
  // Everyone in a final pool fights everyone else, so the order they go in
  // decides nothing: only a tie across the cut has to be settled.
  if (plan && finalFormat) plan.openTies = plan.openTies.filter((tie) => tie.where === "cut");
  const levelGroups = pooled && !advances && overall ? tiedGroups(overall) : [];

  // ---- Final pool ----------------------------------------------------------
  // Ranked on its own matches only, by the same recipe as the pools. Its
  // last resort is tie-break matches: lots drawn in the pools never carry
  // over into it.
  let finalPool: FinalPoolComputed | null = null;
  const finalists = finalFormat
    ? input.entrants
        .filter((entrant) => entrant.bracketSeed !== null && entrant.bracketSlot === null)
        .sort((a, b) => (a.bracketSeed as number) - (b.bracketSeed as number) || (a.id < b.id ? -1 : 1))
    : [];
  if (finalists.length > 0) {
    const members = finalists.map((entrant) => entrant.id);
    const inFinal = new Set(members);
    const own = input.matches.filter(isFinalPoolStage);
    const ownFacts = own
      .filter((match) => match.status === "finished" && match.facts && inFinal.has(match.red) && inFinal.has(match.blue))
      .map((match) => match.facts as MatchFacts);
    const ranked = rankFighters(members, ownFacts, input.ranking);
    const rows = ownFacts.length > 0 ? ranked : members.map((id) => ranked.find((row) => row.id === id) as StandingRow);
    const poolOwn = own.filter((match) => match.stage === "finalPool");
    const matchesMade = poolOwn.length;
    const matchesDone = poolOwn.filter((match) => match.status === "finished").length;
    const matchesWanted = poolMatchCount(members.length);
    const tieBreaksOpenHere = own.filter((match) => match.stage === "finalTiebreak" && match.status !== "finished").length;
    const fought = matchesMade >= matchesWanted && matchesDone === matchesMade;
    finalPool = {
      members,
      rows,
      matchesMade,
      matchesDone,
      matchesWanted,
      tieBreaksOpen: tieBreaksOpenHere,
      complete: fought && tieBreaksOpenHere === 0,
      levelGroups: fought ? tiedGroups(rows) : [],
    };
  }

  // ---- Bracket -------------------------------------------------------------
  const seeded = input.entrants.filter((entrant) => entrant.bracketSlot !== null);
  const advanced = seeded.length > 0 || finalists.length > 0;
  const double = (input.bracketType ?? "single") === "double";
  let bracket: BracketView | null = null;
  let doubleView: DoubleView | null = null;
  let cells: DivisionComputed["cells"] = [];
  const stalled: DivisionComputed["stalled"] = [];
  if (seeded.length > 0) {
    const size = Math.max(bracketSize(seeded.length), ...seeded.map((entrant) => bracketSize((entrant.bracketSlot as number) + 1)));
    const slots: (string | null)[] = new Array(size).fill(null);
    for (const entrant of seeded) slots[entrant.bracketSlot as number] = entrant.id;
    const results = new Map<string, CellResult>();
    for (const match of input.matches) {
      if ((match.stage !== "bracket" && match.stage !== "bronze") || match.status !== "finished") continue;
      const result = cellResult(match);
      if (result.winner === null) stalled.push({ round: match.round ?? 0, slot: match.slot ?? 0, stage: match.stage, part: match.part ?? null });
      results.set(matchKey(match), result);
    }
    if (double) {
      doubleView = viewDouble(slots, results, { reset: input.bracketReset ?? true });
      cells = doubleCells(doubleView);
    } else {
      bracket = viewBracket(slots, results, input.bronzeMatch);
      cells = bracketCells(bracket);
    }
  }

  // ---- Placings ------------------------------------------------------------
  let placings: Placing[] | null = null;
  if (knockout) {
    const seedOf = new Map(seeded.map((entrant) => [entrant.id, entrant.bracketSeed ?? Number.MAX_SAFE_INTEGER]));
    const top = doubleView ? doublePlacings(doubleView, seedOf) : bracket && bracketComplete(bracket) ? bracketPlacings(bracket, seedOf) : null;
    if (top) {
      const inBracket = new Set(seeded.map((entrant) => entrant.id));
      const rest = overall ? standingsGroups(overall.filter((row) => !inBracket.has(row.id))) : [];
      placings = placeTheRest(top, rest);
    }
  } else if (finalFormat) {
    // The final pool's table decides the top places. Everyone else follows
    // by the overall standings from the pools.
    if (finalPool?.complete) {
      const inFinal = new Set(finalPool.members);
      const rest = overall ? standingsGroups(overall.filter((row) => !inFinal.has(row.id))) : [];
      placings = placeTheRest(standingsPlacings(finalPool.rows), rest);
    }
  } else if (overall && poolsComplete) {
    placings = standingsPlacings(overall);
  }
  if (placings && out.size > 0) placings = placings.map((item) => (out.has(item.id) ? { ...item, withdrawn: true } : item));

  return {
    pools,
    poolsDrawn,
    poolMatchesMade,
    poolsLocked,
    poolsComplete,
    tieBreaksOpen,
    overall,
    plan,
    levelGroups,
    advanced,
    finalPool,
    bracket,
    double: doubleView,
    cells,
    stalled,
    placings,
    withdrawn,
  };
}
