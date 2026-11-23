// "Find a fighter" for the public live page: who is in the event, and one
// person's matches across every ring. Plain functions of the public picture,
// so they can be tested without a browser.
//
// No times are promised anywhere here. A waiting match says how many matches
// are ahead of it on its ring, never when it will start.
//
// No server-only imports: this runs in the browser.
import type { PublicBracket, PublicBracketMatch, PublicCurrent, PublicFighter, PublicPlacing, PublicPool, PublicResult, PublicState, PublicTableRow, PublicWaiting } from "./public-types";
import { BRONZE_NAME, roundName } from "./tournament/bracket";
import { partMatchName } from "./tournament/double-elimination";
import { ordinal } from "./tournament/standings";

// Lower case, without accents, with single spaces: "Zoë  Brontë" and
// "zoe bronte" compare equal.
export function plainText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Everyone with a match on, waiting or finished, and everyone in a pool or
// a bracket (who may have no match listed yet), once each, in name order.
export function listFighters(state: PublicState): PublicFighter[] {
  const seen = new Map<string, PublicFighter>();
  const note = (match: { red: PublicFighter; blue: PublicFighter }) => {
    seen.set(match.red.id, match.red);
    seen.set(match.blue.id, match.blue);
  };
  for (const ring of state.rings) {
    if (ring.current) note(ring.current);
    ring.waiting.forEach(note);
  }
  state.finished.forEach(note);
  for (const division of state.divisions ?? []) {
    for (const table of division.pools) for (const row of table.rows) seen.set(row.fighter.id, row.fighter);
    for (const match of bracketMatches(division.bracket)) {
      for (const side of [match.red, match.blue]) if (side.fighter) seen.set(side.fighter.id, side.fighter);
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.club.localeCompare(b.club));
}

// The people whose name or club contains every word typed, best matches
// first: names that start with what was typed come before the rest.
export function searchFighters(state: PublicState, query: string, limit = 12): PublicFighter[] {
  const words = plainText(query).split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const typed = words.join(" ");
  const found = listFighters(state).filter((fighter) => {
    const text = `${plainText(fighter.name)} ${plainText(fighter.club)}`;
    return words.every((word) => text.includes(word));
  });
  const rank = (fighter: PublicFighter) => {
    const name = plainText(fighter.name);
    if (name.startsWith(typed)) return 0;
    if (name.split(" ").some((part) => part.startsWith(words[0]))) return 1;
    return name.includes(typed) ? 2 : 3;
  };
  return found.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

export type Colour = "red" | "blue";

export interface FighterOnNow {
  ringNumber: number;
  match: PublicCurrent;
  colour: Colour;
}

export interface FighterWaiting {
  ringNumber: number;
  match: PublicCurrent | PublicWaiting;
  colour: Colour;
  // How many matches are listed before this one on its ring, counting the
  // one on now.
  ahead: number;
  // "Next on ring 1" or "3 matches before this one on ring 1".
  place: string;
  // Set while the match is being passed over because a fighter is busy.
  waitingFor: string | null;
  // Set while a final call is out for this person.
  finalCall: boolean;
}

export interface FighterFinished {
  match: PublicResult;
  colour: Colour;
  // "won", "lost", "draw" or "both lost", from this person's side.
  outcome: "won" | "lost" | "draw" | "both lost";
}

export interface FighterMatches {
  fighter: PublicFighter | null;
  onNow: FighterOnNow[];
  // In the order they are likely to come up: fewest matches ahead first.
  waiting: FighterWaiting[];
  // Newest first.
  finished: FighterFinished[];
}

// "Next on ring 1", "1 match before this one on ring 1", and so on.
export function placeText(ahead: number, ringNumber: number): string {
  if (ahead <= 0) return `Next on ring ${ringNumber}`;
  return `${ahead} ${ahead === 1 ? "match" : "matches"} before this one on ring ${ringNumber}`;
}

function colourOf(match: { red: PublicFighter; blue: PublicFighter }, fighterId: string): Colour | null {
  if (match.red.id === fighterId) return "red";
  if (match.blue.id === fighterId) return "blue";
  return null;
}

// One person's matches across every ring and division.
export function fighterMatches(state: PublicState, fighterId: string): FighterMatches {
  const onNow: FighterOnNow[] = [];
  const waiting: FighterWaiting[] = [];
  let fighter: PublicFighter | null = null;

  for (const ring of state.rings) {
    const current = ring.current;
    if (current) {
      const colour = colourOf(current, fighterId);
      if (colour) {
        fighter = current[colour];
        if (current.started) {
          onNow.push({ ringNumber: ring.number, match: current, colour });
        } else {
          waiting.push({
            ringNumber: ring.number,
            match: current,
            colour,
            ahead: 0,
            place: placeText(0, ring.number),
            waitingFor: null,
            finalCall: current.call !== null && current.call.side === colour,
          });
        }
      }
    }
    ring.waiting.forEach((match, index) => {
      const colour = colourOf(match, fighterId);
      if (!colour) return;
      fighter = match[colour];
      const ahead = index + (current ? 1 : 0);
      waiting.push({
        ringNumber: ring.number,
        match,
        colour,
        ahead,
        place: placeText(ahead, ring.number),
        waitingFor: match.waitingFor,
        finalCall: false,
      });
    });
  }

  const finished: FighterFinished[] = [];
  for (const match of state.finished) {
    const colour = colourOf(match, fighterId);
    if (!colour) continue;
    if (!fighter) fighter = match[colour];
    const outcome = match.winner === "draw" ? "draw" : match.winner === "doubleLoss" ? "both lost" : match.winner === colour ? "won" : "lost";
    finished.push({ match, colour, outcome });
  }

  waiting.sort((a, b) => a.ahead - b.ahead || a.ringNumber - b.ringNumber);
  return { fighter, onNow, waiting, finished };
}

// ---------------------------------------------------------------------------
// One person's pool standing and their path through the bracket
// ---------------------------------------------------------------------------

// Every match of a bracket, first round first, the bronze match last. For
// double elimination: the winners bracket, then the losers bracket, then the
// grand final and its second match.
export function bracketMatches(
  bracket: Pick<PublicBracket, "rounds" | "bronze"> & Partial<Pick<PublicBracket, "losers" | "grandFinal" | "reset">> | null,
): PublicBracketMatch[] {
  if (!bracket) return [];
  const all = [...bracket.rounds.flatMap((round) => round.matches), ...(bracket.losers ?? []).flatMap((round) => round.matches)];
  for (const extra of [bracket.bronze, bracket.grandFinal ?? null, bracket.reset ?? null]) if (extra) all.push(extra);
  return all;
}

// "Quarter-final", "Bronze match", "Winners semi-final", "Losers round 2",
// "Losers final", "Grand final", "Grand final, second match".
export function bracketMatchName(bracket: Pick<PublicBracket, "kind" | "losers" | "bronze">, match: PublicBracketMatch): string {
  if (bracket.kind === "double") return partMatchName(match.part ?? "winners", match.round, bracket.losers.length);
  return match === bracket.bronze ? BRONZE_NAME : roundName(match.round);
}

export interface BracketStep {
  // "Quarter-final", "Bronze match", "Losers round 2".
  name: string;
  // Which part of the bracket the match is in.
  part: PublicBracketMatch["part"];
  opponent: PublicFighter | null;
  status: PublicBracketMatch["status"];
  // From this person's side. Null until the match has a winner.
  outcome: "won" | "lost" | null;
  // The whole step as one line: "Quarter-final: beat Kaveh Darzi 7 to 3".
  line: string;
}

export interface FighterDivision {
  id: string;
  name: string;
  // Their pool, when the division has pools.
  pool: {
    pool: PublicPool;
    row: PublicTableRow;
    // "2nd of 5 in Pool B", or "2nd equal of 5 in Pool B".
    standing: string;
  } | null;
  // Their seed in the bracket, when they are in it.
  seed: number | null;
  // Their bracket matches in order, first round first. In double
  // elimination: the winners bracket, then the losers bracket, then the
  // grand final.
  path: BracketStep[];
  placing: PublicPlacing | null;
  final: boolean;
  // Headings for the numbers in a pool table row.
  columns: { label: string; hint: string }[];
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function stepFor(match: PublicBracketMatch, fighterId: string, name: string): BracketStep {
  const mine = match.red.fighter?.id === fighterId ? "red" : "blue";
  const other = mine === "red" ? match.blue : match.red;
  const opponent = other.fighter;
  let outcome: BracketStep["outcome"] = null;
  let line: string;
  if (match.status === "bye") {
    line = `${name}: a bye, straight to the next round`;
  } else if (match.status === "finished" && match.winner !== null) {
    outcome = match.winner === mine ? "won" : "lost";
    const own = match.score ? match.score[mine] : null;
    const theirs = match.score ? match.score[mine === "red" ? "blue" : "red"] : null;
    const score = own !== null && theirs !== null ? ` ${own} to ${theirs}` : "";
    line = `${name}: ${outcome === "won" ? "beat" : "lost to"} ${opponent?.name ?? "their opponent"}${score}`;
  } else if (match.status === "finished") {
    line = `${name}: against ${opponent?.name ?? "their opponent"}, no winner yet`;
  } else if (match.status === "on") {
    line = `${name}: on now against ${opponent?.name ?? "their opponent"}${match.ringNumber ? ` on ring ${match.ringNumber}` : ""}`;
  } else if (opponent) {
    line = `${name}: against ${opponent.name}${match.ringNumber ? `, waiting on ring ${match.ringNumber}` : ""}`;
  } else {
    line = `${name}: waits for the ${lowerFirst(other.from ?? "winner of an earlier match")}`;
  }
  return { name, part: match.part ?? "winners", opponent, status: match.status, outcome, line };
}

// One person's place in every division they are drawn into: their pool
// standing and their path through the bracket.
export function fighterDivisions(state: PublicState, fighterId: string): FighterDivision[] {
  const found: FighterDivision[] = [];
  for (const division of state.divisions ?? []) {
    let inPool: FighterDivision["pool"] = null;
    for (const table of division.pools) {
      const row = table.rows.find((item) => item.fighter.id === fighterId);
      if (!row) continue;
      inPool = { pool: table, row, standing: `${ordinal(row.rank)}${row.tied ? " equal" : ""} of ${table.rows.length} in ${table.name}` };
    }
    const path: BracketStep[] = [];
    let seed: number | null = null;
    if (division.bracket) {
      const bracket = division.bracket;
      for (const match of bracketMatches(bracket)) {
        const side = [match.red, match.blue].find((item) => item.fighter?.id === fighterId);
        if (!side) continue;
        seed = side.seed ?? seed;
        path.push(stepFor(match, fighterId, bracketMatchName({ kind: bracket.kind ?? "single", losers: bracket.losers ?? [], bronze: bracket.bronze }, match)));
      }
    }
    const placing = division.placings?.find((item) => item.fighter.id === fighterId) ?? null;
    if (!inPool && path.length === 0 && !placing) continue;
    found.push({ id: division.id, name: division.name, pool: inPool, seed, path, placing, final: division.final, columns: division.columns });
  }
  return found;
}
