// Shapes of the data that travels between the server and the ring screens.
// No server-only imports: used by pages in the browser as well.
import type { EventClock } from "./event-days";
import type { GearRoundDivision, SnapshotGear } from "./gear-at-ring";
import type { Look } from "./look";
import type { OverviewView } from "./overview-view";
import type { Busy, Rest } from "./queue";
import type { RecordingLevel, RuleSet } from "./scoring/ruleset-schema";
import type { FinishReason, LogEntry, Points, Side, Winner } from "./scoring/score";

export interface FighterInfo {
  name: string;
  club: string;
}

// An entry as a scorekeeper device sends it: the scoring entry plus the match
// it belongs to and the device's own time when it was made. The server only
// uses the device time to work out how long ago that was.
export type WireEntry = LogEntry & { matchId: string; createdAt: number };

export interface SnapshotMatch {
  id: string;
  division: string;
  // Where the match belongs in its division: "Pool B", "Quarter-final".
  // Null for a match added by hand. A picture saved on a device by an older
  // version does not have this.
  stage?: string | null;
  // True for a bracket or tie-break match, which cannot end level:
  // somebody has to go through to the next round.
  needsWinner?: boolean;
  // True for a tie-break match the organiser made a sudden death match: the
  // scorekeeper starts it in sudden death. Missing from a picture saved on a
  // device by an older version.
  suddenDeathOnly?: boolean;
  ruleSetId: string;
  // How much of each hit the scorekeeper records in this match's division.
  recording: RecordingLevel;
  red: FighterInfo;
  blue: FighterInfo;
  // What the server has stored for this match, in order. "at" is server time.
  entries: LogEntry[];
  // Set while the match cannot start because one of its fighters is in a
  // live match on another ring. A picture saved on a device by an older
  // version does not have this.
  busy?: Busy | null;
  // Set while one of the fighters is resting after their last fight, until
  // a time on the server's clock. Missing from a picture saved by an older
  // version, and never set for a match the organiser put on now.
  rest?: Rest | null;
  // The division's corner names, colours and logo. A picture saved on a
  // device by an older version does not have this: it is then red and blue.
  look?: Look;
  // Gear checked at the ring before the match starts (see
  // src/lib/gear-at-ring.ts). Null or missing when the division does not.
  gear?: SnapshotGear | null;
  // True for the rehearsal division's practice match (see
  // src/lib/server/rehearsal.ts): the screen says it is a rehearsal.
  // Missing from a picture saved by an older version.
  rehearsal?: boolean;
}

// The final call under way for a fighter who is not at the ring. The times
// are on the server's clock. "endsAt" is null when the rule set gives the
// call no set length.
export interface CallInfo {
  side: Side;
  name: string;
  startedAt: number;
  endsAt: number | null;
}

export interface LastResult {
  matchId: string;
  // True for the rehearsal's practice match.
  rehearsal?: boolean;
  red: FighterInfo;
  blue: FighterInfo;
  score: Points;
  winner: Winner;
  // How the match ended, so the scoreboard can tell an ordinary win from a
  // forfeit or a match stopped by injury.
  reason: FinishReason;
  // When the result was confirmed, by the server's clock.
  finishedAt: number;
  text: string;
  // The division's look. Missing from a picture saved by an older version.
  look?: Look;
}

// Everything a scorekeeper page needs to run a ring, including the next few
// matches so that it can carry on if the connection drops.
export interface RingSnapshot {
  serverNow: number;
  tournamentName: string;
  // The event's look, for when no match is on. Missing from a picture saved
  // by an older version.
  look?: Look;
  ringNumber: number;
  ruleSets: Record<string, RuleSet>;
  // Matches still to be decided, in their listed order: every match that has
  // started, and the next few that have not. Which one the ring is on is
  // worked out from this list by src/lib/queue.ts.
  matches: SnapshotMatch[];
  // How many matches are still to be decided in total (the list above is cut
  // short when the queue is long).
  waitingCount: number;
  lastResult: LastResult | null;
  // The ring's gear check round (see src/lib/gear-at-ring.ts): everyone due
  // to fight here in a division that checks gear at the ring. Missing from
  // a picture saved by an older version.
  gearRound?: GearRoundDivision[];
  // Bracket matches still to be made on this ring, by stage name ("Final",
  // "Bronze match"), so the table is not told the ring is finished during a
  // semi-final. Only filled in when the ring's list is nearly empty. Missing
  // from a picture saved by an older version.
  toCome?: string[];
  // How the event writes clock times (its time zone, 12-hour or 24-hour),
  // so "resting until 3:01 pm" is the hall's time whatever this device's
  // own settings. Missing from a picture saved by an older version: this
  // device's own zone and the 12-hour clock then.
  clock?: EventClock;
  // The event's rest between a person's fights, in seconds, for Start
  // anyway to say how much of it a fighter has had. Missing from a picture
  // saved by an older version.
  restSeconds?: number;
}

export type EntryVerdict =
  | { status: "accepted" }
  | { status: "duplicate" }
  | { status: "rejected"; reason: string };

export interface ReceiveResponse {
  results: EntryVerdict[];
  snapshot: RingSnapshot;
}

export interface BoardMatch {
  id: string;
  division: string;
  // True for the rehearsal's practice match: the board says so.
  rehearsal?: boolean;
  // "Pool B", "Quarter-final", or null for a match added by hand.
  stage: string | null;
  red: FighterInfo;
  blue: FighterInfo;
  // The division's corner names, colours and logo.
  look: Look;
  started: boolean;
  score: Points;
  doubles: number;
  penalties: { red: { calls: number; lastLabel: string | null }; blue: { calls: number; lastLabel: string | null } };
  clock: { running: boolean; elapsedMs: number; anchorAt: number | null };
  // The reading the clock stops at: the time limit, or in sudden death its
  // own limit. Null when there is none.
  timeLimitMs: number | null;
  // The clock reading when sudden death began, or null outside it. With no
  // limit, the clock then shows the time spent in sudden death.
  suddenDeathFromMs: number | null;
  lastExchange: string | null;
  // The last exchange with the fighters' names, "Freya Lindqvist: high, 3
  // points", and the id of its entry, so the scoreboard can show it for a
  // few seconds when it is new. Missing from an older server's answer.
  lastAction?: { id: string; text: string } | null;
  // A short line to show for a few seconds after the clock was adjusted,
  // such as "Clock set to 1:12", with the server time it should go away.
  clockNotice: { text: string; until: number } | null;
  // Set when the rules say the match is over but the result is not confirmed.
  finishText: string | null;
  phase: "regular" | "overtime" | "suddenDeath";
  // True while a medical hold is on.
  onHold: boolean;
  // When that hold began, on the server's clock, or null. Missing from an
  // older server's answer.
  holdSince?: number | null;
  // The final call under way for one of the fighters, before the match.
  call: CallInfo | null;
  // True while the ring is checking gear before the match starts.
  // Missing from an older server's answer.
  gearCheck?: boolean;
}

// Everything a scoreboard shows. Worked out on the server so the scoreboard
// page only has to draw it.
export interface BoardState {
  serverNow: number;
  tournamentName: string;
  // The event's look, for when no match is on.
  look: Look;
  ringNumber: number;
  // Show the ring number full screen until this server time, after a device
  // has just claimed the ring. Null when there is nothing to show.
  splashUntil: number | null;
  // False when the ring's scorekeeper has not been heard from for a while.
  // Null when no device has claimed the ring.
  scorekeeperConnected: boolean | null;
  current: BoardMatch | null;
  // The next match on this ring that could start now, after the current
  // one. A match passed over because a fighter is busy on another ring is
  // never on deck. Null when there is none.
  onDeck: { division: string; stage: string | null; red: FighterInfo; blue: FighterInfo; look: Look } | null;
  // How many matches on this ring have not started, not counting the
  // current one. Nothing on deck with some still listed means they are all
  // waiting for a fighter who is on another ring.
  queued: number;
  // Bracket matches still to be made on this ring, by stage name, when
  // nothing else is queued here (see src/lib/to-come.ts). Missing from an
  // older server.
  toCome?: string[];
  lastResult: LastResult | null;
  // Set when the ring's next listed match is being passed over because a
  // fighter is busy on another ring, as in "Waiting for Rowan Pike, fighting
  // on ring 2".
  waitingFor: string | null;
  // True while the ring's gear check round is open and no match is on, so
  // the scoreboard can say "Gear check". Missing from an older server.
  gearRound?: boolean;
}

export interface DeviceInfo {
  setUp: boolean;
  tournamentName: string | null;
  ringCount: number;
  // True when this browser may act as a ring device (it entered the code, or
  // the organiser is signed in on it).
  admitted: boolean;
  organiser: boolean;
  // "ringNumber" is the ring the screen goes back to at start-up.
  // "ringNumbers" is every ring it is set as, which is more than one only
  // when one computer runs several rings in several windows.
  // "overviewView" is what an overview screen was set to show on the desk.
  // Missing from an older server's answer: everything then.
  device: {
    id: string;
    label: string;
    role: "none" | "ring" | "overview";
    ringNumber: number | null;
    ringNumbers: number[];
    overviewView?: OverviewView;
    // Until when, on the server's clock, an overview screen shows its own
    // name large, because the desk pressed "Show its name". Missing or null
    // otherwise.
    showNameUntil?: number | null;
  } | null;
  serverNow: number;
}

// A device counts as connected if the server heard from it this recently.
export const DEVICE_ONLINE_MS = 10_000;
// How long the scoreboard shows the winner after a result is confirmed,
// before it moves on to who is up next.
export const WINNER_VIEW_MS = 10_000;
// How long the scoreboard shows that the clock was adjusted.
export const CLOCK_NOTICE_MS = 8_000;
// How long the scoreboard shows the ring number after a device claims it.
export const RING_SPLASH_MS = 8_000;
// The most entries a scorekeeper sends in one request.
export const MAX_BATCH = 50;
