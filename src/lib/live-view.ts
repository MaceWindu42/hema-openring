// What the public live page shows, as plain functions of the public picture
// so they can be tested without a browser: its tabs and the address that
// picks one, one card per ring for "Now", each ring's list for "Next", the
// short wording of results, every division with how far it has got, and
// "My fighters" (who is in the event, one person's matches across every
// ring, their pool standing and bracket path, and the people starred on
// this phone).
//
// A waiting match says how many matches are ahead of it on its ring, and,
// once the server has worked one out, about when it may start ("about
// 11:40"). Never for the match on deck, and always with PUBLIC_TIMES_NOTE
// beside it: times can run early.
//
// No server-only imports: this runs in the browser.
import { nextDayLine, publicDays, runningDayId } from "./public-days";
import type { PublicBracket, PublicBracketMatch, PublicCurrent, PublicDivision, PublicFighter, PublicPlacing, PublicPool, PublicResult, PublicRing, PublicState, PublicTableRow, PublicWaiting } from "./public-types";
import { BRONZE_NAME, roundName } from "./tournament/bracket";
import { partMatchName } from "./tournament/double-elimination";
import { ordinal } from "./tournament/standings";
import { labelHasBracket, labelHasFinalPool, labelHasPools } from "./tournament/formats";
import { stillToComeLine } from "./to-come";
import { slotLabel } from "./schedule";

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
    // "2nd of 5 in Pool B", or "2nd equal of 5 in Pool B". "In Pool B, with
    // 4 others" before any match in the pool.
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
    // The final pool comes last, so a person in it is shown there.
    for (const table of [...division.pools, ...(division.finalPool ? [division.finalPool] : [])]) {
      const row = table.rows.find((item) => item.fighter.id === fighterId);
      if (!row) continue;
      // Before any match in the pool, everyone is level: no place yet.
      const started = table.rows.some((item) => item.fought > 0);
      const standing = started ? `${ordinal(row.rank)}${row.tied ? " equal" : ""} of ${table.rows.length} in ${table.name}` : `In ${table.name}, with ${table.rows.length - 1} ${table.rows.length === 2 ? "other" : "others"}`;
      inPool = { pool: table, row, standing };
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

// ---------------------------------------------------------------------------
// The tabs, and the address that picks one
// ---------------------------------------------------------------------------

export type LiveTab = "now" | "next" | "results" | "brackets" | "mine";

export const LIVE_TABS: { id: LiveTab; label: string; hash: string }[] = [
  { id: "now", label: "Now", hash: "now" },
  { id: "next", label: "Next", hash: "next" },
  { id: "results", label: "Results", hash: "results" },
  { id: "brackets", label: "Brackets", hash: "brackets" },
  { id: "mine", label: "My fighters", hash: "my-fighters" },
];

// Other words a poster's link may use for a tab.
const TAB_WORDS: Record<string, LiveTab> = {
  now: "now",
  "on-now": "now",
  next: "next",
  "up-next": "next",
  results: "results",
  finished: "results",
  brackets: "brackets",
  bracket: "brackets",
  pools: "brackets",
  mine: "mine",
  "my-fighters": "mine",
  fighters: "mine",
};

// The tab a word names, or null. "Next", "#next" and "my fighters" all work.
export function tabFromText(value: string | null | undefined): LiveTab | null {
  const word = (value ?? "").replace(/^#/, "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  return TAB_WORDS[word] ?? null;
}

// The tab an address asks for: "?tab=next" or "#next". The query wins when
// both are there. Null when it names none.
export function tabFromUrl(url: { search: string; hash: string }): LiveTab | null {
  const asked = new URLSearchParams(url.search).get("tab");
  return tabFromText(asked) ?? tabFromText(url.hash);
}

// The tab to open on: what the address asks for, else the one last used on
// this phone, else "Now".
export function startTab(url: { search: string; hash: string }, saved: string | null | undefined): LiveTab {
  return tabFromUrl(url) ?? tabFromText(saved) ?? "now";
}

// "#next", "#my-fighters".
export function tabHash(tab: LiveTab): string {
  return `#${LIVE_TABS.find((item) => item.id === tab)?.hash ?? tab}`;
}

// ---------------------------------------------------------------------------
// Short words for a match
// ---------------------------------------------------------------------------

// A finished match in a few words, in parts so a page can put a corner
// swatch before each name: "first" "verb" "second" "after".
export interface ResultParts {
  first: "red" | "blue";
  // "beat", or "and" for a draw or a double loss.
  verb: string;
  second: "red" | "blue";
  // "12 to 4", "drew 3 to 3", "both lost, 3 to 3", or "" for a forfeit.
  after: string;
  // How it ended, when that is not the usual way: "Sudden death", "Forfeit".
  tag: string | null;
}

export function resultParts(result: Pick<PublicResult, "score" | "winner" | "reason">): ResultParts {
  const { score, winner, reason } = result;
  const tag = endingTag(reason);
  if (winner === "red" || winner === "blue") {
    const loser = winner === "red" ? "blue" : "red";
    return { first: winner, verb: "beat", second: loser, after: reason === "forfeit" ? "" : `${score[winner]} to ${score[loser]}`, tag };
  }
  if (winner === "draw") return { first: "red", verb: "and", second: "blue", after: `drew ${score.red} to ${score.blue}`, tag };
  return { first: "red", verb: "and", second: "blue", after: `both lost, ${score.red} to ${score.blue}`, tag };
}

// "Freya Lindqvist beat Marit Solberg 12 to 4", and a word for how it ended
// when that matters: "Sudden death", "Forfeit".
export function resultWords(result: Pick<PublicResult, "red" | "blue" | "score" | "winner" | "reason">): { line: string; tag: string | null } {
  const parts = resultParts(result);
  const line = `${result[parts.first].name} ${parts.verb} ${result[parts.second].name}${parts.after ? ` ${parts.after}` : ""}`;
  return { line, tag: parts.tag };
}

// A word for how a match ended, only when it is not the usual way (a lead,
// time, the points cap).
function endingTag(reason: PublicResult["reason"]): string | null {
  switch (reason) {
    case "suddenDeath":
      return "Sudden death";
    case "refereeDecision":
      return "Referee's decision";
    case "overtime":
      return "Overtime";
    case "forfeit":
      return "Forfeit";
    case "disqualified":
      return "Disqualification";
    case "couldNotContinue":
      return "Could not continue";
    case "doubleLimit":
      return "Doubles limit";
    default:
      return null;
  }
}

// How a match the rules have ended stands, before the table confirms it:
// "Rowan Pike wins by 8", "Rowan Pike wins in sudden death", "A draw".
export function finishShort(match: Pick<PublicCurrent, "red" | "blue" | "score" | "finishText"> & { finish?: PublicCurrent["finish"] }): string {
  const finish = match.finish;
  if (!finish) return match.finishText ?? "The match is over";
  const { winner, reason } = finish;
  if (winner === "draw") return `A draw, ${match.score.red} to ${match.score.blue}`;
  if (winner === "doubleLoss") return "Both fighters lose";
  const name = match[winner].name;
  const lead = match.score[winner] - match.score[winner === "red" ? "blue" : "red"];
  if (reason === "forfeit") return `${name} wins by forfeit`;
  if (reason === "suddenDeath") return `${name} wins in sudden death`;
  if (reason === "disqualified") return `${name} wins by disqualification`;
  if (reason === "couldNotContinue") return `${name} wins, the other fighter could not continue`;
  return lead > 0 ? `${name} wins by ${lead}` : `${name} wins`;
}

// "Match over: Rowan Pike wins by 8. Waiting for the table to confirm."
export function overText(match: Parameters<typeof finishShort>[0]): string {
  return `Match over: ${finishShort(match)}. Waiting for the table to confirm.`;
}

// The buttons of the day picker on an event of several days: one per day,
// the running day named "Day 1 (today)" and picked by "today", so no two
// buttons show the same day. None on a one-day event.
export function liveDayItems(state: Pick<PublicState, "days" | "currentDayId">): { id: string; label: string }[] {
  const running = runningDayId(state);
  return publicDays(state).map((day) => (day.id === running ? { id: "today", label: `${day.name} (today)` } : { id: day.id, label: day.name }));
}

// The word beside the clock of a match that is on, or null when the clock
// says it all.
export function matchStateWord(match: Pick<PublicCurrent, "onHold" | "phase">, timeUp: boolean): string | null {
  if (match.onHold) return "Medical hold";
  if (match.phase === "suddenDeath") return "Sudden death";
  if (match.phase === "overtime") return "Overtime";
  if (timeUp) return "Time is up";
  return null;
}

// ---------------------------------------------------------------------------
// "Now": one card per ring
// ---------------------------------------------------------------------------

export type RingNow =
  // A match is on.
  | { kind: "on"; ringNumber: number; connected: boolean | null; match: PublicCurrent }
  // The rules have ended the match, and the table has not confirmed it.
  | { kind: "over"; ringNumber: number; connected: boolean | null; match: PublicCurrent; text: string }
  // Between matches, with the next one ready to start. "call" is set while
  // a final call is out for one of its fighters.
  | { kind: "ready"; ringNumber: number; match: PublicCurrent; text: string; call: string | null }
  // Matches are listed but none can start: a fighter is busy on another
  // ring, resting, or waiting for their gear check.
  | { kind: "held"; ringNumber: number; match: PublicWaiting; text: string; why: string }
  // Nothing on and nothing waiting.
  | { kind: "idle"; ringNumber: number; text: string };

export const NO_MATCHES_WAITING = "No matches waiting";

// "Next: Kaveh Darzi against Oscar Whitlow".
export function nextPairText(match: { red: PublicFighter; blue: PublicFighter }): string {
  return `Next: ${match.red.name} against ${match.blue.name}`;
}

// One entry per ring, in ring order, each ring exactly once.
export function ringsNow(state: Pick<PublicState, "rings">): RingNow[] {
  const byNumber = new Map<number, PublicRing>();
  for (const ring of state.rings) if (!byNumber.has(ring.number)) byNumber.set(ring.number, ring);
  return [...byNumber.values()]
    .sort((a, b) => a.number - b.number)
    .map((ring): RingNow => {
      const current = ring.current;
      if (current && current.started) {
        if (current.finishText || current.finish) {
          return {
            kind: "over",
            ringNumber: ring.number,
            connected: ring.connected,
            match: current,
            text: overText(current),
          };
        }
        return { kind: "on", ringNumber: ring.number, connected: ring.connected, match: current };
      }
      if (current) {
        return { kind: "ready", ringNumber: ring.number, match: current, text: nextPairText(current), call: current.call ? `Final call for ${current.call.name}` : null };
      }
      const first = ring.waiting[0];
      if (first) return { kind: "held", ringNumber: ring.number, match: first, text: nextPairText(first), why: first.waitingFor ?? "Waiting to start" };
      return { kind: "idle", ringNumber: ring.number, text: stillToComeLine(ring.toCome) ?? NO_MATCHES_WAITING };
    });
}

// ---------------------------------------------------------------------------
// "Next": each ring's list
// ---------------------------------------------------------------------------

export interface NextItem {
  match: PublicCurrent | PublicWaiting;
  // True for the first match on the ring that can start next. A pair held
  // back for a busy, resting or unchecked fighter is passed over.
  onDeck: boolean;
  // Why the match is being passed over for now, or null.
  held: string | null;
}

export interface RingNext {
  ringNumber: number;
  items: NextItem[];
  // How many more are listed after these.
  more: number;
}

// The matches still to start on each ring, on deck first, every ring once
// in ring order. A ring with none has an empty list.
export function ringsNext(state: Pick<PublicState, "rings">, perRing = 3): RingNext[] {
  const seen = new Set<number>();
  return [...state.rings]
    .sort((a, b) => a.number - b.number)
    .filter((ring) => (seen.has(ring.number) ? false : (seen.add(ring.number), true)))
    .map((ring) => {
      const list: NextItem[] = [];
      if (ring.current && !ring.current.started) list.push({ match: ring.current, onDeck: false, held: null });
      for (const match of ring.waiting) list.push({ match, onDeck: false, held: match.waitingFor });
      // On deck is the first that can start: a pair held back is passed over.
      const deck = list.find((item) => item.held === null);
      if (deck) deck.onDeck = true;
      const shown = perRing > 0 ? list.slice(0, perRing) : list;
      return { ringNumber: ring.number, items: shown, more: list.length - shown.length };
    });
}

// The final calls out now: "Final call: Rowan Pike to ring 2".
export function finalCalls(state: Pick<PublicState, "rings">): { ringNumber: number; name: string; text: string }[] {
  return [...state.rings]
    .sort((a, b) => a.number - b.number)
    .flatMap((ring) => {
      const call = ring.current && !ring.current.started ? ring.current.call : null;
      return call ? [{ ringNumber: ring.number, name: call.name, text: `Final call: ${call.name} to ring ${ring.number}` }] : [];
    });
}

// The people in a match that is on now, to pick out in the pool tables.
export function fightingNow(state: Pick<PublicState, "rings">): Set<string> {
  const ids = new Set<string>();
  for (const ring of state.rings) {
    if (ring.current?.started && !ring.current.finishText) {
      ids.add(ring.current.red.id);
      ids.add(ring.current.blue.id);
    }
  }
  return ids;
}

// ---------------------------------------------------------------------------
// "Results"
// ---------------------------------------------------------------------------

// Finished matches, newest first, for one division or all of them.
export function resultsFor(state: Pick<PublicState, "finished">, divisionId: string | null): PublicResult[] {
  const list = divisionId ? state.finished.filter((item) => item.divisionId === divisionId) : [...state.finished];
  return list.sort((a, b) => b.finishedAt - a.finishedAt);
}

// The divisions marked final, with their placings, the most recently
// marked first.
export function finalPlacings(state: Pick<PublicState, "divisions">): PublicDivision[] {
  return (state.divisions ?? [])
    .filter((division) => division.final && division.placings && division.placings.length > 0)
    .sort((a, b) => (b.finalAt ?? 0) - (a.finalAt ?? 0));
}

// ---------------------------------------------------------------------------
// "Brackets": every division and how far it has got
// ---------------------------------------------------------------------------

export interface DivisionEntry {
  id: string;
  name: string;
  // "Pools, then elimination".
  format: string;
  // Its pools, bracket and placings, or null before any are drawn.
  division: PublicDivision | null;
  // How far it has got, in a few words: "Bracket not drawn yet".
  status: string;
}

// What a division has, read from its format's label (see formatLabel), so
// that a picture from an older server still reads right.
export const formatHasPools = labelHasPools;
export const formatHasFinalPool = labelHasFinalPool;
export const formatHasBracket = labelHasBracket;

export function divisionStatus(format: string, division: PublicDivision | null): string {
  if (division?.placings) return division.final ? "Final placings" : "Placings, provisional";
  const finalPool = division?.finalPool ?? null;
  if (finalPool) return finalPool.done > 0 ? "Final pool under way" : "Final pool drawn, not started";
  const bracket = division?.bracket ?? null;
  if (bracket) {
    const begun = bracketMatches(bracket).some((match) => match.status === "on" || (match.status === "finished" && match.matchId !== null));
    return begun ? "Bracket under way" : "Bracket drawn, not started";
  }
  const pools = division?.pools ?? [];
  if (pools.length > 0) {
    const done = pools.every((pool) => pool.total > 0 && pool.done >= pool.total);
    if (done) return formatHasBracket(format) ? "Pools finished, bracket not drawn yet" : formatHasFinalPool(format) ? "Pools finished, final pool not drawn yet" : "Pools finished";
    return pools.some((pool) => pool.done > 0) ? "Pools under way" : "Pools drawn, not started";
  }
  return formatHasPools(format) ? "Pools not drawn yet" : "Bracket not drawn yet";
}

// Every division of the event, in the desk's order, those not started
// included. An older server only sends the ones that have started.
export function divisionEntries(state: Pick<PublicState, "divisions"> & { allDivisions?: PublicState["allDivisions"] }): DivisionEntry[] {
  const drawn = new Map((state.divisions ?? []).map((division) => [division.id, division]));
  const list = state.allDivisions ?? (state.divisions ?? []).map((division) => ({ id: division.id, name: division.name, format: division.format }));
  const entries = list.map((item) => {
    const division = drawn.get(item.id) ?? null;
    drawn.delete(item.id);
    const format = division?.format ?? item.format;
    return { id: item.id, name: division?.name ?? item.name, format, division, status: divisionStatus(format, division) };
  });
  // Anything drawn but missing from the list, so nothing is ever hidden.
  for (const division of drawn.values()) {
    entries.push({ id: division.id, name: division.name, format: division.format, division, status: divisionStatus(division.format, division) });
  }
  return entries;
}

// ---------------------------------------------------------------------------
// "My fighters": people starred on this phone
// ---------------------------------------------------------------------------

// The most people one phone can star.
export const MOST_STARS = 5;
export const STARS_KEY = "openring.live.starred";
// Where the page kept the one person it followed before stars.
export const OLD_FOLLOW_KEY = "openring.live.fighter";
export const TAB_KEY = "openring.live.tab";

export type StoreLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// The people starred on this phone, oldest star first. Kept with their name
// and club, so a person still shows after their matches leave the lists.
// Anything unreadable counts as nobody starred. Never throws: private
// browsing may refuse storage altogether.
export function loadStars(store: StoreLike | null | undefined): PublicFighter[] {
  if (!store) return [];
  try {
    const text = store.getItem(STARS_KEY);
    if (text) {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) return [];
      const seen = new Set<string>();
      const found: PublicFighter[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== "object") continue;
        const { id, name, club } = item as Record<string, unknown>;
        if (typeof id !== "string" || !id || seen.has(id)) continue;
        seen.add(id);
        found.push({ id, name: typeof name === "string" ? name : "", club: typeof club === "string" ? club : "" });
      }
      return found.slice(0, MOST_STARS);
    }
    // The page used to follow one person. Bring them over as a star.
    const old = store.getItem(OLD_FOLLOW_KEY);
    if (old) return [{ id: old, name: "", club: "" }];
  } catch {
    // Storage refused or garbled: nobody starred.
  }
  return [];
}

// Saves the stars. False when the phone would not keep them.
export function saveStars(store: StoreLike | null | undefined, stars: readonly PublicFighter[]): boolean {
  if (!store) return false;
  try {
    store.setItem(STARS_KEY, JSON.stringify(stars.slice(0, MOST_STARS).map(({ id, name, club }) => ({ id, name, club }))));
    store.removeItem(OLD_FOLLOW_KEY);
    return true;
  } catch {
    return false;
  }
}

// Stars a person, or takes the star away. "full" is true when the star was
// not added because MOST_STARS people are starred already.
export function toggleStar(stars: readonly PublicFighter[], fighter: PublicFighter): { stars: PublicFighter[]; full: boolean } {
  if (stars.some((item) => item.id === fighter.id)) return { stars: stars.filter((item) => item.id !== fighter.id), full: false };
  if (stars.length >= MOST_STARS) return { stars: [...stars], full: true };
  return { stars: [...stars, { id: fighter.id, name: fighter.name, club: fighter.club }], full: false };
}

// Fills in a star's name and club from the picture, for a star brought
// over from the old one-person setting, or a name corrected on the desk.
export function refreshStars(state: PublicState, stars: readonly PublicFighter[]): PublicFighter[] {
  const known = new Map(listFighters(state).map((fighter) => [fighter.id, fighter]));
  for (const division of state.divisions ?? []) for (const fighter of division.withdrawn ?? []) if (!known.has(fighter.id)) known.set(fighter.id, fighter);
  return stars.map((star) => known.get(star.id) ?? star);
}

export interface NextFor {
  // "On now on ring 2", "Ring 3, 2 matches before theirs, about 11:40",
  // "Withdrawn".
  text: string;
  tone: "on" | "call" | "soon" | "later" | "none" | "withdrawn";
  ringNumber: number | null;
  // The rough time in the text, when there is one.
  about?: string;
}

// A waiting match's rough start ("11:40"), or undefined: none is sent for
// the match on deck, nor for the match a ring is about to start.
export function aboutOf(match: PublicCurrent | PublicWaiting): string | undefined {
  return "about" in match && typeof match.about === "string" && match.about ? match.about : undefined;
}

// True when a waiting match's rough start has come round already: it is
// due "soon" rather than at a time.
export function soonOf(match: PublicCurrent | PublicWaiting): boolean {
  return !aboutOf(match) && "soon" in match && match.soon === true;
}

// When a waiting match may start, as said on the page: "about 11:40",
// "soon", or undefined when nothing is known (the match on deck).
export function whenText(match: PublicCurrent | PublicWaiting): string | undefined {
  const about = aboutOf(match);
  if (about) return `about ${about}`;
  return soonOf(match) ? "soon" : undefined;
}

export interface TodayWindow {
  division: string;
  // "Pool A", "Bracket", "Final pool".
  label: string;
  rings: number[];
  count: number;
  // The rough start of the first and the last of these matches, or null
  // when not known (the first is on deck, for example).
  first: string | null;
  last: string | null;
  // The first of them is due soon (its rough time has come round).
  soon?: boolean;
}

// A person's matches still to come today, gathered by division and pool
// (or bracket), in the order they come up: for "My fighters".
export function todayWindows(matches: Pick<FighterMatches, "waiting">): TodayWindow[] {
  const out: TodayWindow[] = [];
  for (const item of matches.waiting) {
    const label = slotLabel(item.match.stage);
    let window = out.find((entry) => entry.division === item.match.division && entry.label === label);
    if (!window) {
      window = { division: item.match.division, label, rings: [], count: 0, first: null, last: null };
      out.push(window);
    }
    if (!window.rings.includes(item.ringNumber)) window.rings = [...window.rings, item.ringNumber].sort((a, b) => a - b);
    const about = aboutOf(item.match);
    if (window.count === 0) {
      window.first = about ?? null;
      if (soonOf(item.match)) window.soon = true;
    }
    window.count += 1;
    window.last = about ?? window.last;
  }
  return out;
}

// "Longsword, Pool A: 4 matches on ring 2, about 10:30 to 11:15".
export function todayWindowText(window: TodayWindow): string {
  const rings = window.rings.length === 1 ? `ring ${window.rings[0]}` : `rings ${window.rings.slice(0, -1).join(", ")} and ${window.rings[window.rings.length - 1]}`;
  const head = `${window.division}, ${window.label}: ${window.count === 1 ? "1 match" : `${window.count} matches`} on ${rings}`;
  if (window.count === 1) return window.first ? `${head}, about ${window.first}` : window.soon ? `${head}, soon` : head;
  if (window.first && window.last && window.first !== window.last) return `${head}, about ${window.first} to ${window.last}`;
  if (window.first) return `${head}, from about ${window.first}`;
  if (window.last) return `${head}, the first soon, the last about ${window.last}`;
  return window.soon ? `${head}, the first soon` : head;
}

// "1 match before theirs", "3 matches before theirs".
const beforeTheirs = (ahead: number) => `${ahead} ${ahead === 1 ? "match" : "matches"} before theirs`;

// When and where a person fights next, in plain words. Never a time.
export function nextFor(state: PublicState, fighterId: string): NextFor {
  if (isWithdrawn(state, fighterId)) return { text: "Withdrawn", tone: "withdrawn", ringNumber: null };
  const matches = fighterMatches(state, fighterId);
  const on = matches.onNow[0];
  if (on) return { text: `On now on ring ${on.ringNumber}`, tone: "on", ringNumber: on.ringNumber };
  const called = matches.waiting.find((item) => item.finalCall);
  if (called) return { text: `Final call: go to ring ${called.ringNumber} now`, tone: "call", ringNumber: called.ringNumber };
  const next = matches.waiting[0];
  if (next) {
    if (next.ahead <= 0) return { text: `Next on ring ${next.ringNumber}`, tone: "soon", ringNumber: next.ringNumber };
    const about = aboutOf(next.match);
    const when = whenText(next.match);
    return { text: `Ring ${next.ringNumber}, ${beforeTheirs(next.ahead)}${when ? `, ${when}` : ""}`, tone: next.ahead === 1 ? "soon" : "later", ringNumber: next.ringNumber, about };
  }
  // Nothing on the rings today: on an event of several days, the day and
  // division they fight in next.
  const later = nextDayLine(state, fighterId);
  if (later) return { text: later, tone: "later", ringNumber: null };
  return { text: "No match waiting just now", tone: "none", ringNumber: null };
}

// True when the person has withdrawn from every division they are in, and
// so has nothing left to fight.
export function isWithdrawn(state: PublicState, fighterId: string): boolean {
  const out = new Set<string>();
  for (const division of state.divisions ?? []) if ((division.withdrawn ?? []).some((fighter) => fighter.id === fighterId)) out.add(division.id);
  if (out.size === 0) return false;
  const matches = fighterMatches(state, fighterId);
  if (matches.onNow.length > 0 || matches.waiting.length > 0) return false;
  return fighterDivisions(state, fighterId).every((item) => out.has(item.id));
}

export interface StarredView {
  fighter: PublicFighter;
  next: NextFor;
  withdrawn: boolean;
  matches: FighterMatches;
  divisions: FighterDivision[];
  // Divisions they withdrew from while still fighting in another.
  withdrawnFrom: string[];
}

// Everything "My fighters" shows for one starred person.
export function starredView(state: PublicState, star: PublicFighter): StarredView {
  const next = nextFor(state, star.id);
  const matches = fighterMatches(state, star.id);
  const divisions = fighterDivisions(state, star.id);
  const withdrawnFrom = (state.divisions ?? []).filter((division) => (division.withdrawn ?? []).some((fighter) => fighter.id === star.id)).map((division) => division.name);
  const fighter = matches.fighter ?? divisions.find((item) => item.pool)?.pool?.row.fighter ?? divisions[0]?.placing?.fighter ?? star;
  return { fighter: fighter.name ? fighter : star, next, withdrawn: next.tone === "withdrawn", matches, divisions, withdrawnFrom };
}
