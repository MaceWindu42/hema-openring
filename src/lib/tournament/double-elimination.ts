// Double elimination: a winners bracket, a losers bracket and a grand final.
//
// The winners bracket is the usual knockout bracket (see bracket.ts), drawn
// and seeded the same way, with the top seeds taking the byes. A fighter's
// first loss sends them to the losers bracket. A second loss puts them out.
//
// With a first round of N places (N = 2, 4, 8, 16, ...) the losers bracket
// has 2 x (log2 N - 1) rounds, numbered 1, 2, 3 from the start:
//   - round 1 pairs the losers of the winners bracket's first round: the
//     losers of matches 1 and 2 meet, then 3 and 4, and so on;
//   - each even round (2, 4, 6) takes the winners of the round before, and
//     the losers of the next winners round drop in against them;
//   - each odd round after the first (3, 5, 7) pairs the winners of the
//     round before.
// The last losers round is the losers final. Its winner is the losers
// bracket champion. With N = 2 there is no losers bracket: the loser of the
// winners final is the losers bracket champion straight away.
//
// The order in which losers drop in alternates between rounds, so that a
// fighter does not meet the same person again straight away where that can
// be helped: the first drop-in round takes the losers in reverse order, the
// next swaps the two halves, the next reverses again, and so on.
//
// Byes: a place nobody will ever reach (a first-round bye has no loser) is
// "never". A match with one side never is a bye: the other person goes
// straight on. A match with both sides never is empty and nobody comes out
// of it. So a bracket works for any number of people from 2 upwards.
//
// The grand final is the winners bracket champion against the losers
// bracket champion. When the organiser wants a bracket reset (the usual
// choice) and the losers bracket champion wins the grand final, both have
// lost once, so a second match decides it. Without a reset the grand final
// decides it. There is no bronze match: third is the loser of the losers
// final.
//
// Pure: no database or framework imports.
import { bracketSize, cellKey, roundName, type BracketCell, type CellResult, type Placing } from "./bracket";

export type BracketPart = "winners" | "losers" | "grandFinal" | "reset";
export const BRACKET_PARTS: readonly BracketPart[] = ["winners", "losers", "grandFinal", "reset"];

export function isBracketPart(value: string | null | undefined): value is BracketPart {
  return (BRACKET_PARTS as readonly string[]).includes(value ?? "");
}

// How a bracket match is found. The winners bracket keeps the keys of a
// single elimination bracket ("8:0"), so both read the same way. The others
// are "losers:2:1", "grandFinal:1:0" and "reset:1:0".
export function partKey(part: BracketPart, round: number, index: number): string {
  return part === "winners" ? cellKey(round, index) : `${part}:${round}:${index}`;
}
export const GRAND_FINAL_KEY = partKey("grandFinal", 1, 0);
export const RESET_KEY = partKey("reset", 1, 0);

// ---------------------------------------------------------------------------
// The shape
// ---------------------------------------------------------------------------

// How many rounds the losers bracket has for a first round of this size.
export function losersRoundCount(size: number): number {
  return size <= 2 ? 0 : 2 * (Math.round(Math.log2(size)) - 1);
}

// How many matches a losers round has: N/4, N/4, N/8, N/8, ... , 1, 1.
export function losersMatchCount(size: number, round: number): number {
  return Math.max(1, size / 2 ** (Math.ceil(round / 2) + 1));
}

// The winners round whose losers drop into this losers round, as the
// number of people in it (its "roundOf"). Round 1 takes the first round's
// losers. An odd round after the first takes nobody from the winners
// bracket: null.
export function droppingRoundOf(size: number, losersRound: number): number | null {
  if (losersRound === 1) return size;
  if (losersRound % 2 === 1) return null;
  return size / 2 ** (losersRound / 2);
}

// Which winners match's loser drops in against each match of an even
// losers round, by its place in the winners round. "count" is how many
// matches both rounds have. The first drop-in round is reversed, the next
// has its halves swapped, and so on in turn.
export function dropOrder(losersRound: number, count: number): number[] {
  const turn = losersRound / 2;
  return Array.from({ length: count }, (_, index) => {
    if (count <= 1) return 0;
    return turn % 2 === 1 ? count - 1 - index : (index + count / 2) % count;
  });
}

// ---------------------------------------------------------------------------
// The bracket as it stands
// ---------------------------------------------------------------------------

export interface DoubleCell extends BracketCell {
  part: BracketPart;
  // For the winners bracket "roundOf" is how many people can still be in the
  // round, as in a single elimination bracket. For the losers bracket it is
  // the losers round's number, 1 first. The grand final and the reset are 1.
  //
  // True when nobody will ever be in this place: both its feeders were byes
  // or empty. Such a place is also a "bye".
  empty: boolean;
  // For a bye: the side nobody will ever come from ("both" when empty).
  never: "a" | "b" | "both" | null;
  // Who leaves the bracket part through this match's defeat: the loser of a
  // winners match drops to the losers bracket. Null until known, and for a
  // bye.
  loser: string | null;
}

export interface DoubleView {
  size: number;
  winners: DoubleCell[][];
  losers: DoubleCell[][];
  grandFinal: DoubleCell;
  // The second grand final. Null when the organiser switched the reset off,
  // or when the grand final was won by the winners bracket champion so no
  // second match is needed. While the grand final is undecided it is there
  // with nobody in it yet: it may or may not be needed.
  reset: DoubleCell | null;
  resetWanted: boolean;
  // Null until the whole bracket is decided.
  champion: string | null;
  runnerUp: string | null;
}

// Somebody, nobody yet, or nobody ever.
interface Who {
  id: string | null;
  never: boolean;
}
const NOBODY_YET: Who = { id: null, never: false };
const NEVER: Who = { id: null, never: true };
const person = (id: string | null): Who => (id === null ? NOBODY_YET : { id, never: false });

interface Resolved {
  cell: DoubleCell;
  through: Who;
  loser: Who;
}

// A result only counts when it is between the two people now in the place.
function resultFor(results: ReadonlyMap<string, CellResult>, key: string, a: string, b: string): CellResult | null {
  const result = results.get(key);
  if (!result) return null;
  if (result.winner === null) return result;
  const pair = new Set([a, b]);
  return pair.has(result.winner) && pair.has(result.loser ?? "") ? result : null;
}

function resolve(part: BracketPart, round: number, index: number, a: Who, b: Who, results: ReadonlyMap<string, CellResult>): Resolved {
  const base = { part, roundOf: round, index, a: a.id, b: b.id };
  if (a.never && b.never) {
    return { cell: { ...base, bye: true, empty: true, never: "both", through: null, result: null, loser: null }, through: NEVER, loser: NEVER };
  }
  if (a.never || b.never) {
    const other = a.never ? b : a;
    return { cell: { ...base, bye: true, empty: false, never: a.never ? "a" : "b", through: other.id, result: null, loser: null }, through: other, loser: NEVER };
  }
  const result = a.id !== null && b.id !== null ? resultFor(results, partKey(part, round, index), a.id, b.id) : null;
  const winner = result?.winner ?? null;
  const loser = winner === null ? null : (result?.loser ?? null);
  return {
    cell: { ...base, bye: false, empty: false, never: null, through: winner, result, loser },
    through: person(winner),
    loser: person(loser),
  };
}

// "slots" is the winners bracket's first round, top to bottom, null for a
// bye, as laid out by layoutBracket. "results" is keyed by partKey.
export function viewDouble(slots: readonly (string | null)[], results: ReadonlyMap<string, CellResult>, options: { reset: boolean }): DoubleView {
  const size = slots.length;

  // ---- Winners bracket ----------------------------------------------------
  const winners: DoubleCell[][] = [];
  const winnersOut: Who[][] = [];
  let carried: Who[] = slots.map((slot) => (slot === null ? NEVER : person(slot)));
  for (let roundOf = size; roundOf >= 2; roundOf /= 2) {
    const cells: DoubleCell[] = [];
    const through: Who[] = [];
    const losers: Who[] = [];
    for (let index = 0; index < roundOf / 2; index++) {
      const resolved = resolve("winners", roundOf, index, carried[index * 2], carried[index * 2 + 1], results);
      cells.push(resolved.cell);
      through.push(resolved.through);
      losers.push(resolved.loser);
    }
    winners.push(cells);
    winnersOut.push(losers);
    carried = through;
  }
  const winnersChampion = carried[0];
  const winnersLosersOf = (roundOf: number) => winnersOut[Math.round(Math.log2(size / roundOf))];

  // ---- Losers bracket -----------------------------------------------------
  const losers: DoubleCell[][] = [];
  const rounds = losersRoundCount(size);
  let survivors: Who[] = [];
  for (let round = 1; round <= rounds; round++) {
    const count = losersMatchCount(size, round);
    const cells: DoubleCell[] = [];
    const through: Who[] = [];
    let pairs: [Who, Who][];
    if (round === 1) {
      const dropped = winnersLosersOf(size);
      pairs = Array.from({ length: count }, (_, index) => [dropped[index * 2], dropped[index * 2 + 1]]);
    } else if (round % 2 === 0) {
      const dropped = winnersLosersOf(droppingRoundOf(size, round) as number);
      const order = dropOrder(round, count);
      pairs = Array.from({ length: count }, (_, index) => [survivors[index], dropped[order[index]]]);
    } else {
      pairs = Array.from({ length: count }, (_, index) => [survivors[index * 2], survivors[index * 2 + 1]]);
    }
    pairs.forEach(([a, b], index) => {
      const resolved = resolve("losers", round, index, a, b, results);
      cells.push(resolved.cell);
      through.push(resolved.through);
    });
    losers.push(cells);
    survivors = through;
  }
  const losersChampion = rounds === 0 ? winnersOut[winnersOut.length - 1][0] : survivors[0];

  // ---- Grand final and reset ----------------------------------------------
  const final = resolve("grandFinal", 1, 0, winnersChampion, losersChampion, results);
  const grandFinal = final.cell;
  let reset: DoubleCell | null = null;
  let champion: string | null = null;
  let runnerUp: string | null = null;
  const decided = grandFinal.result?.winner ?? null;
  if (decided !== null && decided === grandFinal.a) {
    champion = grandFinal.a;
    runnerUp = grandFinal.b;
  } else if (decided !== null && !options.reset) {
    champion = grandFinal.b;
    runnerUp = grandFinal.a;
  } else if (options.reset) {
    // Undecided: the place is shown empty, as it may or may not be needed.
    // Decided by the losers bracket champion: the same two fight again.
    const second = decided === null ? resolve("reset", 1, 0, NOBODY_YET, NOBODY_YET, results) : resolve("reset", 1, 0, person(grandFinal.a), person(grandFinal.b), results);
    reset = second.cell;
    if (decided !== null && second.cell.result?.winner) {
      champion = second.cell.result.winner;
      runnerUp = second.cell.result.loser;
    }
  }
  return { size, winners, losers, grandFinal, reset, resetWanted: options.reset, champion, runnerUp };
}

// Every place of the bracket with its key, in the order matches are made:
// winners round 1, losers round 1, winners round 2, losers rounds 2 and 3,
// winners round 3, losers rounds 4 and 5, and so on, then the grand final
// and the reset.
export function doubleCells(view: DoubleView): { key: string; cell: DoubleCell }[] {
  const order: DoubleCell[][] = [];
  const winners = view.winners;
  const losers = view.losers;
  order.push(winners[0] ?? []);
  for (let step = 1; step < winners.length; step++) {
    if (losers[2 * step - 2]) order.push(losers[2 * step - 2]);
    order.push(winners[step]);
    if (losers[2 * step - 1]) order.push(losers[2 * step - 1]);
  }
  for (const round of losers.slice(Math.max(0, 2 * winners.length - 2))) order.push(round);
  order.push([view.grandFinal]);
  if (view.reset) order.push([view.reset]);
  return order.flat().map((cell) => ({ key: partKey(cell.part, cell.roundOf, cell.index), cell }));
}

export interface WantedDoubleMatch {
  part: BracketPart;
  round: number;
  index: number;
  red: string;
  blue: string;
}

// The matches whose two fighters are both known and that do not exist yet.
// "existing" holds the partKeys of the matches already made.
export function doubleMatchesToMake(view: DoubleView, existing: ReadonlySet<string>): WantedDoubleMatch[] {
  const wanted: WantedDoubleMatch[] = [];
  for (const { key, cell } of doubleCells(view)) {
    if (cell.bye || cell.a === null || cell.b === null || existing.has(key)) continue;
    wanted.push({ part: cell.part, round: cell.roundOf, index: cell.index, red: cell.a, blue: cell.b });
  }
  return wanted;
}

// The places that take a fighter from this one, by the shape of the bracket
// alone: where its winner goes and where its loser goes. A bye on the way
// passes a fighter straight through, so the match they really fight next
// can be further on: see staleMatches for that.
export function doubleFollowers(size: number, part: BracketPart, round: number, index: number): string[] {
  const rounds = losersRoundCount(size);
  if (part === "reset") return [];
  if (part === "grandFinal") return [RESET_KEY];
  if (part === "losers") {
    if (round >= rounds) return [GRAND_FINAL_KEY];
    return [partKey("losers", round + 1, round % 2 === 1 ? index : Math.floor(index / 2))];
  }
  const next = round <= 2 ? GRAND_FINAL_KEY : partKey("winners", round / 2, Math.floor(index / 2));
  let drop: string;
  if (size <= 2) drop = GRAND_FINAL_KEY;
  else if (round === size) drop = partKey("losers", 1, Math.floor(index / 2));
  else {
    const losersRound = 2 * Math.round(Math.log2(size / round));
    const order = dropOrder(losersRound, round / 2);
    drop = partKey("losers", losersRound, order.indexOf(index));
  }
  return [next, drop];
}

// How many matches a double elimination bracket of this many people has,
// not counting a reset that may not be needed: everyone but the champion
// loses twice, the runner-up maybe only once.
export function doubleMatchCount(people: number): number {
  if (people < 2) return 0;
  return 2 * (people - 1);
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

// "Winners quarter-final", "Losers round 2", "Losers final", "Grand final",
// "Grand final, second match". "losersRounds" is how many rounds the losers
// bracket has (losersRoundCount).
export function partMatchName(part: BracketPart, round: number, losersRounds: number | null): string {
  switch (part) {
    case "winners":
      return `Winners ${roundName(round).toLowerCase()}`;
    case "losers":
      return losersRounds !== null && round === losersRounds ? "Losers final" : `Losers round ${round}`;
    case "grandFinal":
      return "Grand final";
    case "reset":
      return "Grand final, second match";
  }
}

// The heading for a whole round: "Winners quarter-finals", "Losers round 2".
export function partRoundHeading(part: BracketPart, round: number, losersRounds: number | null): string {
  if (part === "winners") {
    if (round === 2) return "Winners final";
    if (round === 4) return "Winners semi-finals";
    if (round === 8) return "Winners quarter-finals";
    return `Winners round of ${round}`;
  }
  return partMatchName(part, round, losersRounds);
}

// ---------------------------------------------------------------------------
// Placings
// ---------------------------------------------------------------------------

// The placings once the bracket is decided: the champion, the runner-up,
// then everyone else by the losers round they went out in, later rounds
// first, and inside a round by seed. Third is the loser of the losers
// final. Returns null until the bracket is decided.
export function doublePlacings(view: DoubleView, seedOf: ReadonlyMap<string, number>): Placing[] | null {
  if (view.champion === null || view.runnerUp === null) return null;
  const placings: Placing[] = [
    { id: view.champion, place: 1, shared: false },
    { id: view.runnerUp, place: 2, shared: false },
  ];
  const bySeed = (a: string, b: string) => (seedOf.get(a) ?? Infinity) - (seedOf.get(b) ?? Infinity);
  for (let depth = view.losers.length - 1; depth >= 0; depth--) {
    const out = view.losers[depth]
      .filter((cell) => !cell.bye)
      .map((cell) => cell.loser)
      .filter((id): id is string => id !== null)
      .sort(bySeed);
    for (const id of out) placings.push({ id, place: placings.length + 1, shared: false });
  }
  return placings;
}

export const doubleComplete = (view: DoubleView): boolean => view.champion !== null;

// The size of the first round for this many people, as for single
// elimination.
export const doubleSize = bracketSize;
