// What anyone in the hall may see: the one small picture of the whole event
// that the overview screens and the public live page both read.
//
// Everything here is safe to show to a spectator. It is built field by field
// from the data file (see src/lib/server/public-state.ts), so a private note
// about an injury, the reason written against a penalty, or anything else
// kept for the organiser can never ride along.
//
// No server-only imports: used by pages in the browser as well.
import type { Look } from "./look";
import type { CallInfo } from "./ring-types";
import type { FinishReason, Points, Winner } from "./scoring/score";

export interface PublicFighter {
  // Stays the same for one person across every division they enter, so that
  // "Find a fighter" can gather all of one person's matches.
  id: string;
  name: string;
  club: string;
}

interface PublicMatchBase {
  id: string;
  division: string;
  // The division's id, to find its look in PublicState.divisionLooks.
  divisionId: string;
  // Where the match belongs in its division: "Pool B", "Quarter-final".
  // Null for a match added by hand.
  stage: string | null;
  red: PublicFighter;
  blue: PublicFighter;
}

// The match a ring is on, or will start next.
export interface PublicCurrent extends PublicMatchBase {
  // False while the ring is between matches and this one is up next.
  started: boolean;
  score: Points;
  // "anchorAt" is on the server's clock.
  clock: { running: boolean; elapsedMs: number; anchorAt: number | null };
  // The reading the clock stops at: the time limit, or in sudden death its
  // own limit. Null when there is none.
  timeLimitMs: number | null;
  // The clock reading when sudden death began, or null outside it.
  suddenDeathFromMs: number | null;
  phase: "regular" | "overtime" | "suddenDeath";
  // True while the match is paused for a medical hold.
  onHold: boolean;
  // When that hold began, on the server's clock, or null. Missing from a
  // picture sent by an older version.
  holdSince?: number | null;
  // Set when the rules say the match is over but the result is not confirmed.
  finishText: string | null;
  // Who the rules say has won, and how, while "finishText" is set. Null
  // otherwise. Missing from a picture sent by an older version.
  finish?: { winner: Winner; reason: FinishReason } | null;
  // The final call out for one of the fighters, before the match starts.
  call: CallInfo | null;
}

// A match still to come on a ring.
export interface PublicWaiting extends PublicMatchBase {
  // Set while the match is being passed over because a fighter is in a
  // match on another ring, as in "Waiting for Rowan Pike, fighting on ring 2".
  waitingFor: string | null;
  // About when it may start, as "11:40" in the event's time zone, rounded
  // down to five minutes, from the day planner's pace. Left out for the
  // match on deck (the next to start) and when no time is known. The page
  // always says times can run early. Missing from a picture sent by an
  // older version.
  about?: string;
  // True in place of "about" when the planned start rounds down to now or
  // earlier: the page says "Soon" rather than a time already gone.
  // Missing from a picture sent by an older version.
  soon?: true;
}

export interface PublicResult extends PublicMatchBase {
  ringNumber: number;
  score: Points;
  winner: Winner;
  reason: FinishReason;
  // How it ended in plain words, as in "Rowan Pike (Red) wins by a 7 point
  // lead", with the division's own corner names.
  text: string;
  // When the result was confirmed, on the server's clock.
  finishedAt: number;
  // The day the match was fought on, on an event of several days.
  dayId?: string;
}

export interface PublicRing {
  number: number;
  // False when the ring's scorekeeper has not been heard from lately, so a
  // score shown for it could be out of date. Null when no screen has been
  // set as this ring yet.
  connected: boolean | null;
  current: PublicCurrent | null;
  // Every other undecided match on the ring, in the order they are listed.
  waiting: PublicWaiting[];
  // The ring's most recent confirmed result.
  lastResult: PublicResult | null;
  // Bracket matches still to be made on this ring, by stage name ("Final",
  // "Bronze match"): they appear once their fighters are known, so a ring
  // with an empty list is not finished while this has something in it (see
  // src/lib/to-come.ts). Missing from a picture sent by an older version.
  toCome?: string[];
}

export interface PublicState {
  // The server's clock when this picture was made.
  serverNow: number;
  tournamentName: string;
  // The event's corner names, colours and logo.
  look: Look;
  // Each division's look, with anything the division does not set itself
  // taken from the event. See lookForDivision.
  divisionLooks: { divisionId: string; look: Look }[];
  // How long each page of the overview screen stays up, set on the desk.
  pageSeconds: number;
  // How long an overview screen shows a match's scorecard when its result
  // is confirmed. 0 means scorecards are off.
  scorecardSeconds: number;
  rings: PublicRing[];
  // Confirmed results across every ring, newest first.
  finished: PublicResult[];
  // Every division that has pools or a bracket, with its tables, bracket
  // and placings.
  divisions: PublicDivision[];
  // Every division of the event, in the desk's order, including those with
  // no pools or bracket yet, so the live page can list them all. Missing
  // from a picture sent by an older version.
  //
  // On an event of several days, each also says its day, its bracket's
  // day, its planned start ("09:30" or empty) and who is entered (person
  // ids only, so a starred person's next day can be found before the
  // draw).
  allDivisions?: { id: string; name: string; format: string; dayId?: string; bracketDayId?: string; startTime?: string; entrants?: string[] }[];
  // The event's days and the one running, on an event of several days
  // only. "name" is "Day 2" or the organiser's own name for it, "date" the
  // calendar date ("2026-11-21").
  days?: { id: string; name: string; date: string }[];
  currentDayId?: string;
}

// A finished match's scorecard on the live page: the result and every
// exchange that counted, in order, in plain words with the division's
// corner names. Asked for one match at a time, when a phone taps it.
export interface PublicScorecard {
  result: PublicResult;
  // How it ended, in a word or two: "Sudden death", "Forfeit".
  ending: string;
  // "1:05" on the match clock, and what happened.
  exchanges: { clock: string; text: string }[];
}

// The most finished matches sent at once.
export const FINISHED_LIMIT = 400;

// ---------------------------------------------------------------------------
// Pools, brackets and placings
// ---------------------------------------------------------------------------

// One row of a pool table.
export interface PublicTableRow {
  fighter: PublicFighter;
  // 1 for first place. People who are level share a place.
  rank: number;
  // True while nothing separates this person from a neighbour in the table.
  tied: boolean;
  fought: number;
  wins: number;
  losses: number;
  draws: number;
  // The numbers the rule set ranks by, in the order of the division's
  // "columns", already written out ("3", "-1", "0.75").
  values: string[];
  // Set when the last resort placed this person: "Placed by drawing lots".
  placedBy: string | null;
}

export interface PublicPool {
  number: number;
  // "Pool A".
  name: string;
  ringNumber: number;
  // How many of the pool's matches have a confirmed result, and how many
  // it has in all.
  done: number;
  total: number;
  rows: PublicTableRow[];
}

// One side of a bracket match.
export interface PublicBracketSide {
  // Null until it is known who this is.
  fighter: PublicFighter | null;
  // Their seed in the bracket, 1 for the top seed.
  seed: number | null;
  // Where they will come from, while that is not known yet: "Winner of
  // quarter-final 2".
  from: string | null;
}

export interface PublicBracketMatch {
  // Which part of the bracket: "winners" for a single elimination bracket,
  // its bronze match and the winners bracket of a double elimination one;
  // "losers", "grandFinal" or "reset" (the second grand final).
  part: "winners" | "losers" | "grandFinal" | "reset";
  // How many people can still be in this round: 2 is the final, 4 a
  // semi-final, 8 a quarter-final. In the losers bracket, the losers round's
  // number, 1 first. 1 for the grand final and its second match.
  round: number;
  // Its place in the round, counting from 0 at the top.
  slot: number;
  red: PublicBracketSide;
  blue: PublicBracketSide;
  // "bye": one person, no match. "waiting": a fighter is not known yet.
  // "ready": both known, not started. "on": started. "finished": confirmed.
  status: "bye" | "waiting" | "ready" | "on" | "finished";
  matchId: string | null;
  ringNumber: number | null;
  // Set once the result is confirmed.
  score: Points | null;
  // Null for a match with no winner yet, and for one confirmed with none.
  winner: "red" | "blue" | null;
  // True only for the match its ring is offering now (see
  // src/lib/bracket-next.ts), so "Next" is on one match per ring, not on
  // every match that is ready. Missing from a picture sent by an older
  // version.
  upNext?: boolean;
  // True while a final call is out for one of its fighters.
  called?: boolean;
}

export interface PublicBracketRound {
  round: number;
  // "Quarter-finals".
  name: string;
  matches: PublicBracketMatch[];
}

export interface PublicBracket {
  // How many places the first round has: 2, 4, 8, 16, ...
  size: number;
  // The rings the early rounds share, top part first, and the ring for
  // the closing matches (see src/lib/tournament/bracket-rings.ts). The
  // overview shows each ring's part of a big bracket as a page of its own.
  ringPlan: { rings: number[]; closingRing: number };
  // "single": lose once and you are out. "double": a first loss sends a
  // fighter to the losers bracket, a second puts them out.
  kind: "single" | "double";
  // The winners bracket (the whole bracket, for single elimination).
  rounds: PublicBracketRound[];
  // The match for third place, when the division has one.
  bronze: PublicBracketMatch | null;
  // Double elimination: the losers bracket's rounds, first round first.
  // Empty for single elimination.
  losers: PublicBracketRound[];
  // Double elimination: the winners bracket champion against the losers
  // bracket champion. Null for single elimination.
  grandFinal: PublicBracketMatch | null;
  // The second grand final, played when the losers bracket champion wins
  // the first. There while it may still be needed, null once it is not, or
  // when the organiser switched it off.
  reset: PublicBracketMatch | null;
}

export interface PublicPlacing {
  // 1 for the winner. People who share a place have the same number.
  place: number;
  shared: boolean;
  fighter: PublicFighter;
  // True for a person who withdrew. They keep the place their results
  // earned. Never with the reason, which is for the organiser only.
  withdrawn?: boolean;
}

// A division that has pools or a bracket.
export interface PublicDivision {
  id: string;
  name: string;
  // "Pools, then elimination".
  format: string;
  // Headings for the numbers in each pool table row's "values".
  columns: { label: string; hint: string }[];
  pools: PublicPool[];
  // The final pool of "Pools, then a final pool", once it is drawn: the best
  // from the pools, everyone against everyone. Its table decides the top
  // placings. Named "Final pool". Null for every other division, and
  // missing from a picture sent by an older version.
  finalPool?: PublicPool | null;
  bracket: PublicBracket | null;
  // Null until the division's last match is confirmed.
  placings: PublicPlacing[] | null;
  // Everyone who withdrew from the division after the draw: shown as
  // "Withdrawn", never with the reason. A person whose pool results were set
  // aside is in no table and has no placing, only this. Missing from a
  // picture sent by an older version.
  withdrawn?: PublicFighter[];
  // How many go on to the bracket (or the final pool) from each pool, when
  // the division takes the same number from every pool. Null when it takes
  // the best overall, or has nothing after the pools. Missing from a
  // picture sent by an older version.
  advancePerPool?: number | null;
  // False while the placings are provisional. "finalAt" is when the
  // organiser marked the division final, on the server's clock.
  final: boolean;
  finalAt: number | null;
}

// The look to draw a division's match in.
export function lookForDivision(state: Pick<PublicState, "look" | "divisionLooks">, divisionId: string | null | undefined): Look {
  return (divisionId ? state.divisionLooks?.find((item) => item.divisionId === divisionId)?.look : undefined) ?? state.look;
}
