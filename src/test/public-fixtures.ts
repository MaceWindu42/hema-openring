// Small builders for the public picture of an event, for tests of the
// overview screen and the live page. Every name is invented.
import type {
  PublicBracket,
  PublicBracketMatch,
  PublicCurrent,
  PublicDivision,
  PublicFighter,
  PublicPool,
  PublicResult,
  PublicRing,
  PublicState,
  PublicTableRow,
  PublicWaiting,
} from "@/lib/public-types";
import { DEFAULT_LOOK } from "@/lib/look";
import { roundHeading } from "@/lib/tournament/bracket";
import { losersMatchCount, losersRoundCount, partRoundHeading } from "@/lib/tournament/double-elimination";
import { poolName } from "@/lib/tournament/pools";
import { fromText } from "@/lib/tournament/words";

export const person = (id: string, name: string, club = "Ironwood Fencing Guild"): PublicFighter => ({ id, name, club });

export const VENN = person("p1", "Aldous Venn");
export const SOLBERG = person("p2", "Marit Solberg", "Harbour Lane Historical Fencing");
export const ACHTERBERG = person("p3", "Tobias Achterberg", "Three Rivers Sword School");
export const CARVALHO = person("p4", "Ines Carvalho", "Greywater Fencing Society");
export const PIKE = person("p5", "Rowan Pike");
export const DARZI = person("p6", "Kaveh Darzi", "Harbour Lane Historical Fencing");

export function current(id: string, red: PublicFighter, blue: PublicFighter, extra: Partial<PublicCurrent> = {}): PublicCurrent {
  return {
    id,
    division: "Open longsword",
    divisionId: "open",
    stage: null,
    red,
    blue,
    started: true,
    score: { red: 0, blue: 0 },
    clock: { running: false, elapsedMs: 0, anchorAt: null },
    timeLimitMs: 120_000,
    suddenDeathFromMs: null,
    phase: "regular",
    onHold: false,
    finishText: null,
    call: null,
    ...extra,
  };
}

export function waiting(id: string, red: PublicFighter, blue: PublicFighter, waitingFor: string | null = null): PublicWaiting {
  return { id, division: "Open longsword", divisionId: "open", stage: null, red, blue, waitingFor };
}

export function result(id: string, ringNumber: number, red: PublicFighter, blue: PublicFighter, extra: Partial<PublicResult> = {}): PublicResult {
  return {
    id,
    ringNumber,
    division: "Open longsword",
    divisionId: "open",
    stage: null,
    red,
    blue,
    score: { red: 7, blue: 3 },
    winner: "red",
    reason: "lead",
    text: `${red.name} (Red) wins by a 7 point lead`,
    finishedAt: 1_000_000,
    ...extra,
  };
}

export function ring(number: number, extra: Partial<PublicRing> = {}): PublicRing {
  return { number, connected: true, current: null, waiting: [], lastResult: null, ...extra };
}

// A ring with a match under way between two people made up for that ring.
export function busyRing(number: number): PublicRing {
  return ring(number, {
    current: current(`m${number}`, person(`r${number}`, `Red ${number}`), person(`b${number}`, `Blue ${number}`)),
  });
}

export function publicState(rings: PublicRing[], finished: PublicResult[] = [], pageSeconds = 12, divisions: PublicDivision[] = []): PublicState {
  return { serverNow: 2_000_000, tournamentName: "Test event", look: DEFAULT_LOOK, divisionLooks: [], pageSeconds, scorecardSeconds: 8, rings, finished, divisions };
}

// ---------------------------------------------------------------------------
// Pools, brackets and placings
// ---------------------------------------------------------------------------

export function tableRow(fighter: PublicFighter, rank: number, extra: Partial<PublicTableRow> = {}): PublicTableRow {
  return { fighter, rank, tied: false, fought: 0, wins: 0, losses: 0, draws: 0, values: ["0", "0"], placedBy: null, ...extra };
}

// A pool whose table is the people given, in that order.
export function pool(number: number, fighters: PublicFighter[], extra: Partial<PublicPool> = {}): PublicPool {
  return {
    number,
    name: poolName(number),
    ringNumber: number,
    done: 0,
    total: (fighters.length * (fighters.length - 1)) / 2,
    rows: fighters.map((fighter, index) => tableRow(fighter, index + 1)),
    ...extra,
  };
}

export function bracketMatch(round: number, slot: number, red: PublicFighter | null, blue: PublicFighter | null, extra: Partial<PublicBracketMatch> = {}): PublicBracketMatch {
  return {
    part: "winners",
    round,
    slot,
    red: { fighter: red, seed: null, from: red ? null : fromText(round * 2, slot * 2) },
    blue: { fighter: blue, seed: null, from: blue ? null : fromText(round * 2, slot * 2 + 1) },
    status: red && blue ? "ready" : "waiting",
    matchId: red && blue ? `bm-${round}-${slot}` : null,
    ringNumber: red && blue ? 1 : null,
    score: null,
    winner: null,
    ...extra,
  };
}

// A bracket of the given size with made-up people in the first round and
// nobody known after it. "replace" swaps in particular matches, by
// "round:slot" (or "bronze").
export function bracketOf(
  size: number,
  replace: Record<string, PublicBracketMatch> = {},
  bronze = true,
  ringPlan: PublicBracket["ringPlan"] = { rings: [1], closingRing: 1 },
): PublicBracket {
  const rounds = [];
  for (let round = size; round >= 2; round /= 2) {
    const matches = [];
    for (let slot = 0; slot < round / 2; slot++) {
      const first = round === size;
      const made = bracketMatch(round, slot, first ? person(`s${slot * 2 + 1}`, `Seed ${slot * 2 + 1}`) : null, first ? person(`s${slot * 2 + 2}`, `Seed ${slot * 2 + 2}`) : null);
      matches.push(replace[`${round}:${slot}`] ?? made);
    }
    rounds.push({ round, name: roundHeading(round), matches });
  }
  const third: PublicBracketMatch = {
    ...bracketMatch(4, 0, null, null),
    red: { fighter: null, seed: null, from: fromText(4, 0, "Loser") },
    blue: { fighter: null, seed: null, from: fromText(4, 1, "Loser") },
  };
  return { size, ringPlan, kind: "single", rounds, bronze: bronze && size >= 4 ? (replace.bronze ?? third) : null, losers: [], grandFinal: null, reset: null };
}

// A double elimination bracket of the given size with made-up people in the
// winners bracket's first round and nobody known after it.
export function doubleBracketOf(size: number, ringPlan: PublicBracket["ringPlan"] = { rings: [1], closingRing: 1 }): PublicBracket {
  const winners = bracketOf(size, {}, false, ringPlan).rounds.map((round) => ({
    ...round,
    name: partRoundHeading("winners", round.round, losersRoundCount(size)),
  }));
  const losers = Array.from({ length: losersRoundCount(size) }, (_, depth) => {
    const round = depth + 1;
    return {
      round,
      name: partRoundHeading("losers", round, losersRoundCount(size)),
      matches: Array.from({ length: losersMatchCount(size, round) }, (_, slot) => ({ ...bracketMatch(round, slot, null, null), part: "losers" as const })),
    };
  });
  return {
    size,
    ringPlan,
    kind: "double",
    rounds: winners,
    bronze: null,
    losers,
    grandFinal: { ...bracketMatch(1, 0, null, null), part: "grandFinal" },
    reset: { ...bracketMatch(1, 0, null, null), part: "reset" },
  };
}

export function division(id: string, extra: Partial<PublicDivision> = {}): PublicDivision {
  return {
    id,
    name: "Open longsword",
    format: "Pools, then elimination",
    columns: [
      { label: "Win diff", hint: "Wins less losses." },
      { label: "Clean diff", hint: "Clean less dirty." },
    ],
    pools: [],
    bracket: null,
    placings: null,
    final: false,
    finalAt: null,
    ...extra,
  };
}
