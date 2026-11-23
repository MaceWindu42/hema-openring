// Single elimination brackets: who is drawn against whom, who gets a bye,
// which match follows which, and the final placings.
//
// A bracket is described by its "slots": the first round written out from
// top to bottom, two slots to a match. An empty slot is a bye: the person
// beside it goes straight to the next round with no match.
//
// A round is named by how many people can still be in it: 2 is the final,
// 4 the semi-finals, 8 the quarter-finals, 16 the round of 16. A match is
// found by its round and its place in that round, counting from 0 at the
// top. The match after (round, place) is (round / 2, place / 2 rounded down).
//
// Seeding is the usual one: first against last, second against second to
// last, with the top seeds kept apart until the latest round they can be.
// When the number of people is not 2, 4, 8, 16 and so on, the top seeds get
// the byes.
//
// Pure: no database or framework imports.

export interface BracketEntrant {
  id: string;
  // 1 for the top seed. Seeds run 1, 2, 3 with none missing.
  seed: number;
  // The pool the person came from, when there were pools.
  poolNumber: number | null;
}

// The smallest bracket that holds this many people: 2, 4, 8, 16, ...
export function bracketSize(people: number): number {
  let size = 2;
  while (size < people) size *= 2;
  return size;
}

// Which seed goes in which slot. For 8: 1, 8, 4, 5, 2, 7, 3, 6.
export function seedPositions(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2;
    order = order.flatMap((seed) => [seed, next + 1 - seed]);
  }
  return order;
}

export type BracketNote =
  // Two people swapped places so that two from one pool do not meet at once.
  | { kind: "swapped"; a: string; b: string; poolNumber: number }
  // Two from one pool meet in the first round and no swap could avoid it.
  | { kind: "samePool"; a: string; b: string; poolNumber: number };

export interface BracketLayout {
  size: number;
  // Person ids in first-round order, or null for a bye.
  slots: (string | null)[];
  notes: BracketNote[];
}

// Puts the seeds into the bracket.
//
// Then it looks for first-round matches between two people from the same
// pool. For each, it swaps the lower seed with the lower seed of another
// first-round match, the nearest in seeding that leaves neither match with
// two people from one pool. Only people who are already fighting in the
// first round are moved, so who gets a bye never changes. When no swap
// works, the meeting is left and reported.
//
// Keeping people from one pool apart is the organiser's choice
// ("separatePools", on unless switched off). Switched off, the bracket is the
// seeding as it is, with no swaps and no notes.
export function layoutBracket(entrants: readonly BracketEntrant[], options: { separatePools?: boolean } = {}): BracketLayout {
  const separatePools = options.separatePools ?? true;
  const bySeed = [...entrants].sort((a, b) => a.seed - b.seed);
  const size = bracketSize(bySeed.length);
  const slots: (BracketEntrant | null)[] = seedPositions(size).map((seed) => bySeed[seed - 1] ?? null);
  const notes: BracketNote[] = [];

  // First-round matches that will really be fought, best seed first. Each
  // is the two slot numbers: the higher seed's, then the lower seed's.
  const fought: { high: number; low: number }[] = [];
  for (let index = 0; index < size; index += 2) {
    const a = slots[index];
    const b = slots[index + 1];
    if (a && b) fought.push(a.seed < b.seed ? { high: index, low: index + 1 } : { high: index + 1, low: index });
  }
  fought.sort((a, b) => (slots[a.high] as BracketEntrant).seed - (slots[b.high] as BracketEntrant).seed);

  const at = (slot: number) => slots[slot] as BracketEntrant;
  const samePool = (a: BracketEntrant, b: BracketEntrant) => a.poolNumber !== null && a.poolNumber === b.poolNumber;

  for (const match of separatePools ? fought : []) {
    const high = at(match.high);
    const low = at(match.low);
    if (!samePool(high, low)) continue;
    let best: { high: number; low: number } | null = null;
    for (const other of fought) {
      if (other === match) continue;
      const otherHigh = at(other.high);
      const otherLow = at(other.low);
      if (samePool(high, otherLow) || samePool(otherHigh, low)) continue;
      const distance = Math.abs(otherLow.seed - low.seed);
      const bestDistance = best ? Math.abs(at(best.low).seed - low.seed) : Infinity;
      if (distance < bestDistance || (distance === bestDistance && best && otherLow.seed < at(best.low).seed)) best = other;
    }
    if (best) {
      const moved = at(best.low);
      slots[match.low] = moved;
      slots[best.low] = low;
      notes.push({ kind: "swapped", a: low.id, b: moved.id, poolNumber: low.poolNumber as number });
    } else {
      notes.push({ kind: "samePool", a: high.id, b: low.id, poolNumber: low.poolNumber as number });
    }
  }

  return { size, slots: slots.map((slot) => slot?.id ?? null), notes };
}

// ---------------------------------------------------------------------------
// The bracket as it stands
// ---------------------------------------------------------------------------

export type RoundOf = number;

export const cellKey = (roundOf: RoundOf, index: number) => `${roundOf}:${index}`;
export const BRONZE_KEY = "bronze";

// The confirmed result of a bracket match. Null winner means the match was
// confirmed with no winner (a draw, or both fighters lost), so nobody can
// move on from it until it is reopened and decided.
export interface CellResult {
  winner: string | null;
  loser: string | null;
}

export interface BracketCell {
  roundOf: RoundOf;
  index: number;
  // The two people, when they are known. "a" is the upper one.
  a: string | null;
  b: string | null;
  // A first-round place with only one person: no match is fought.
  bye: boolean;
  // Who goes on from here: the winner, or the person with the bye.
  through: string | null;
  result: CellResult | null;
}

export interface BracketView {
  size: number;
  // The rounds in order, first round first. Each is that round's matches
  // from top to bottom.
  rounds: BracketCell[][];
  // The bronze match, when one is wanted and both semi-finals are real
  // matches. Its people are the two who lost the semi-finals.
  bronze: BracketCell | null;
}

// "results" is keyed by cellKey(roundOf, index), and by BRONZE_KEY for the
// bronze match.
export function viewBracket(slots: readonly (string | null)[], results: ReadonlyMap<string, CellResult>, bronzeMatch: boolean): BracketView {
  const size = slots.length;
  const rounds: BracketCell[][] = [];
  let before: BracketCell[] | null = null;
  for (let roundOf = size; roundOf >= 2; roundOf /= 2) {
    const cells: BracketCell[] = [];
    for (let index = 0; index < roundOf / 2; index++) {
      const a: string | null = before ? before[index * 2].through : slots[index * 2];
      const b: string | null = before ? before[index * 2 + 1].through : slots[index * 2 + 1];
      const bye = before === null && (a === null) !== (b === null);
      const result = (!bye && a !== null && b !== null && results.get(cellKey(roundOf, index))) || null;
      cells.push({ roundOf, index, a, b, bye, through: bye ? (a ?? b) : (result?.winner ?? null), result });
    }
    rounds.push(cells);
    before = cells;
  }

  let bronze: BracketCell | null = null;
  const semis = rounds.find((round) => round[0].roundOf === 4);
  // A semi-final place can only lack a match when one of its two feeders
  // was a bye for the whole way, which happens with three people.
  if (bronzeMatch && semis && semis.every((cell) => !cell.bye) && slots.filter((slot) => slot !== null).length >= 4) {
    const a = semis[0].result?.loser ?? null;
    const b = semis[1].result?.loser ?? null;
    const result = (a !== null && b !== null && results.get(BRONZE_KEY)) || null;
    bronze = { roundOf: 4, index: 0, a, b, bye: false, through: result?.winner ?? null, result };
  }
  return { size, rounds, bronze };
}

export interface WantedMatch {
  stage: "bracket" | "bronze";
  roundOf: RoundOf;
  index: number;
  red: string;
  blue: string;
}

// The matches whose two fighters are both known and that do not exist yet.
// "existing" holds the keys of the matches already made. The bronze match
// comes before the final, so it is fought first when both go to one ring.
export function matchesToMake(view: BracketView, existing: ReadonlySet<string>): WantedMatch[] {
  const wanted: WantedMatch[] = [];
  const add = (cell: BracketCell, stage: "bracket" | "bronze", key: string) => {
    if (cell.bye || cell.a === null || cell.b === null || existing.has(key)) return;
    wanted.push({ stage, roundOf: cell.roundOf, index: cell.index, red: cell.a, blue: cell.b });
  };
  for (const round of view.rounds) {
    if (round[0].roundOf === 2 && view.bronze) add(view.bronze, "bronze", BRONZE_KEY);
    for (const cell of round) add(cell, "bracket", cellKey(cell.roundOf, cell.index));
  }
  return wanted;
}

// The matches that take their fighters from a match: the next round's, and
// for a semi-final the bronze match too.
export function followers(roundOf: RoundOf, index: number, stage: "bracket" | "bronze" = "bracket"): string[] {
  if (stage === "bronze" || roundOf <= 2) return [];
  const next = [cellKey(roundOf / 2, Math.floor(index / 2))];
  if (roundOf === 4) next.push(BRONZE_KEY);
  return next;
}

// Every place of a bracket with its key, first round first, the bronze
// match last.
export function bracketCells(view: BracketView): { key: string; cell: BracketCell }[] {
  const cells = view.rounds.flat().map((cell) => ({ key: cellKey(cell.roundOf, cell.index), cell }));
  return view.bronze ? [...cells, { key: BRONZE_KEY, cell: view.bronze }] : cells;
}

// The matches already made whose place in the bracket no longer holds the
// same two people. "cells" is the bracket worked out again without a result
// that is being taken back (a reopened match): every match that took a
// fighter from it, directly or through a bye, is then out of step and has
// to be taken off until the result is decided again. Works for single and
// double elimination alike.
export function staleMatches(cells: readonly { key: string; cell: Pick<BracketCell, "a" | "b"> }[], made: readonly { key: string; red: string; blue: string }[]): string[] {
  const byKey = new Map(cells.map((item) => [item.key, item.cell]));
  return made
    .filter((match) => {
      const cell = byKey.get(match.key);
      if (!cell || cell.a === null || cell.b === null) return true;
      const now = new Set([cell.a, cell.b]);
      return !(now.has(match.red) && now.has(match.blue));
    })
    .map((match) => match.key);
}

// How many matches a bracket of this many people has in all.
export function bracketMatchCount(people: number, bronzeMatch: boolean): number {
  if (people < 2) return 0;
  return people - 1 + (bronzeMatch && people >= 4 ? 1 : 0);
}

// "Final", "Semi-final", "Quarter-final", "Round of 16".
export function roundName(roundOf: RoundOf): string {
  if (roundOf === 2) return "Final";
  if (roundOf === 4) return "Semi-final";
  if (roundOf === 8) return "Quarter-final";
  return `Round of ${roundOf}`;
}

// The heading for a whole round: "Semi-finals".
export function roundHeading(roundOf: RoundOf): string {
  if (roundOf === 2) return "Final";
  if (roundOf === 4) return "Semi-finals";
  if (roundOf === 8) return "Quarter-finals";
  return `Round of ${roundOf}`;
}

export const BRONZE_NAME = "Bronze match";

// True once the final has a winner, and the bronze match too when there is one.
export function bracketComplete(view: BracketView): boolean {
  const final = view.rounds[view.rounds.length - 1][0];
  if (!final.result || final.result.winner === null) return false;
  if (view.bronze && (!view.bronze.result || view.bronze.result.winner === null)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Final placings
// ---------------------------------------------------------------------------

export interface Placing {
  id: string;
  // 1 for the winner. People who share a place have the same number.
  place: number;
  shared: boolean;
  // True for a person who withdrew from the division. They keep the place
  // their results earned.
  withdrawn?: boolean;
}

// The placings of a finished bracket: first, second, third (two thirds
// when there is no bronze match), then everyone else who was in the
// bracket by the round they went out in, later rounds first, and inside a
// round by seed. Returns null until the bracket is complete.
export function bracketPlacings(view: BracketView, seedOf: ReadonlyMap<string, number>): Placing[] | null {
  if (!bracketComplete(view)) return null;
  const placings: Placing[] = [];
  const final = view.rounds[view.rounds.length - 1][0];
  placings.push({ id: final.result?.winner as string, place: 1, shared: false });
  placings.push({ id: final.result?.loser as string, place: 2, shared: false });
  const bySeed = (a: string, b: string) => (seedOf.get(a) ?? Infinity) - (seedOf.get(b) ?? Infinity);

  for (let depth = view.rounds.length - 2; depth >= 0; depth--) {
    const losers = view.rounds[depth]
      .map((cell) => cell.result?.loser ?? null)
      .filter((id): id is string => id !== null)
      .sort(bySeed);
    const isSemi = view.rounds[depth][0].roundOf === 4;
    if (isSemi && view.bronze?.result) {
      placings.push({ id: view.bronze.result.winner as string, place: 3, shared: false });
      placings.push({ id: view.bronze.result.loser as string, place: 4, shared: false });
    } else if (isSemi) {
      // No bronze match: everyone who lost a semi-final is third.
      for (const id of losers) placings.push({ id, place: 3, shared: losers.length > 1 });
    } else {
      for (const id of losers) placings.push({ id, place: placings.length + 1, shared: false });
    }
  }
  return placings;
}

// The placings of a division with pools only: the standings as they are.
// People the standings could not separate share a place.
export function standingsPlacings(rows: readonly { id: string; rank: number; tied: boolean }[]): Placing[] {
  return rows.map((row) => ({ id: row.id, place: row.rank, shared: row.tied }));
}

// The same standings as groups of people who share a place, best first.
export function standingsGroups(rows: readonly { id: string; rank: number }[]): string[][] {
  const groups: string[][] = [];
  let rank: number | null = null;
  for (const row of rows) {
    if (row.rank === rank) groups[groups.length - 1].push(row.id);
    else groups.push([row.id]);
    rank = row.rank;
  }
  return groups;
}

// Carries a list of placings on with people who were not in the bracket,
// in the order of the pool standings. "groups" is those people best first,
// with people the standings could not separate in one group: they share a
// place.
export function placeTheRest(placings: readonly Placing[], groups: readonly (readonly string[])[]): Placing[] {
  const all = [...placings];
  for (const group of groups) {
    const place = all.length + 1;
    for (const id of group) all.push({ id, place, shared: group.length > 1 });
  }
  return all;
}
