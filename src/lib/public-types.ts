// What anyone in the hall may see: the one small picture of the whole event
// that the overview screens and the public live page both read.
//
// Everything here is safe to show to a spectator. It is built field by field
// from the data file (see src/lib/server/public-state.ts), so a private note
// about an injury, the reason written against a penalty, or anything else
// kept for the organiser can never ride along.
//
// No server-only imports: used by pages in the browser as well.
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
  timeLimitMs: number | null;
  phase: "regular" | "overtime" | "suddenDeath";
  // True while the match is paused for a medical hold.
  onHold: boolean;
  // Set when the rules say the match is over but the result is not confirmed.
  finishText: string | null;
  // The final call out for one of the fighters, before the match starts.
  call: CallInfo | null;
}

// A match still to come on a ring.
export interface PublicWaiting extends PublicMatchBase {
  // Set while the match is being passed over because a fighter is in a
  // match on another ring, as in "Waiting for Rowan Pike, fighting on ring 2".
  waitingFor: string | null;
}

export interface PublicResult extends PublicMatchBase {
  ringNumber: number;
  score: Points;
  winner: Winner;
  reason: FinishReason;
  // How it ended in plain words, as in "Rowan Pike (Red) wins by a 7 point lead".
  text: string;
  // When the result was confirmed, on the server's clock.
  finishedAt: number;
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
}

export interface PublicState {
  // The server's clock when this picture was made.
  serverNow: number;
  tournamentName: string;
  // How long each page of the overview screen stays up, set on the desk.
  pageSeconds: number;
  rings: PublicRing[];
  // Confirmed results across every ring, newest first.
  finished: PublicResult[];
}

// The most finished matches sent at once.
export const FINISHED_LIMIT = 400;
