// Works out what the scorekeeper page should show from two things: the last
// picture of the ring the server sent, and the entries still waiting on this
// device. Because the waiting entries are scored here with the same function
// the server uses, the page keeps working with no connection, including
// moving on to the next match.
//
// No server-only imports: this runs in the browser.
import { gearSideState, type GearHold, type GearSideState } from "./gear-at-ring";
import { pickCurrent, pickOnDeck, type Busy, type Rest } from "./queue";
import type { RingSnapshot, SnapshotMatch, WireEntry } from "./ring-types";
import type { RuleSet } from "./scoring/ruleset-schema";
import { computeMatchState, type LogEntry, type MatchState } from "./scoring/score";

export interface CurrentMatch {
  match: SnapshotMatch;
  rules: RuleSet;
  // Server entries followed by this device's waiting entries. "at" is on
  // this device's clock.
  entries: LogEntry[];
  state: MatchState;
}

export interface RingView {
  current: CurrentMatch | null;
  // The other undecided matches, in their listed order. A match that was
  // passed over keeps its place here.
  upcoming: SnapshotMatch[];
  // Matches listed ahead of the current one that cannot start yet, because a
  // fighter is in a live match on another ring. When nothing at all can
  // start, every waiting match is here and "current" is null.
  skipped: { match: SnapshotMatch; busy: Busy }[];
  // Matches listed ahead of the current one that cannot start yet because
  // a fighter is still resting after their last fight. Each comes back by
  // itself when the rest is over.
  resting: { match: SnapshotMatch; rest: Rest }[];
  // Matches listed ahead of the current one that wait because a fighter was
  // sent to the gear table. Each comes back when the gear is passed again.
  // Optional so that a page built before gear checks can still make an
  // empty view.
  gearHeld?: { match: SnapshotMatch; hold: GearHold }[];
  // The next two matches that could start after the current one, so the
  // table can call fighters up: "on deck", then "after that". A match that
  // is being passed over because a fighter is busy is in neither.
  onDeck: SnapshotMatch | null;
  afterThat: SnapshotMatch | null;
  // Matches this device has finished that the server has not heard about yet.
  finishedHere: number;
}

const EMPTY: RingView = { current: null, upcoming: [], skipped: [], resting: [], onDeck: null, afterThat: null, finishedHere: 0 };

// Where each fighter of a match stands with the gear check at the ring.
export function gearStates(match: SnapshotMatch, entries: readonly LogEntry[]): { red: GearSideState; blue: GearSideState } {
  const serverIds = new Set(match.entries.map((entry) => entry.id));
  return {
    red: gearSideState(match.gear, entries, serverIds, "red"),
    blue: gearSideState(match.gear, entries, serverIds, "blue"),
  };
}

// The fighter of a match held at the gear table, if either is.
function gearHoldOf(match: SnapshotMatch, entries: readonly LogEntry[]): GearHold | null {
  const states = gearStates(match, entries);
  for (const side of ["red", "blue"] as const) {
    if (states[side] === "held") return { side, name: match[side].name };
  }
  return null;
}

// offsetMs is the server's clock minus this device's clock.
export function mergeEntries(match: SnapshotMatch, pending: readonly WireEntry[], offsetMs: number): LogEntry[] {
  const known = new Set(match.entries.map((entry) => entry.id));
  const fromServer = match.entries.map((entry) => ({
    ...entry,
    at: entry.at === undefined ? undefined : entry.at - offsetMs,
  }));
  const waiting: LogEntry[] = [];
  for (const item of pending) {
    if (item.matchId !== match.id || known.has(item.id)) continue;
    const { matchId: _matchId, createdAt, ...entry } = item;
    void _matchId;
    waiting.push({ ...(entry as LogEntry), at: createdAt });
  }
  return [...fromServer, ...waiting];
}

// "offline" is true while this device cannot reach the server. See
// pickCurrent in queue.ts for what that changes. "now" is this device's
// clock (the time now unless given), for rest.
export function buildRingView(
  snapshot: RingSnapshot | null,
  pending: readonly WireEntry[],
  offsetMs: number,
  options: { offline?: boolean; now?: number } = {},
): RingView {
  if (!snapshot) return EMPTY;
  let finishedHere = 0;
  const open: CurrentMatch[] = [];
  for (const match of snapshot.matches) {
    const rules = snapshot.ruleSets[match.ruleSetId];
    if (!rules) continue;
    const entries = mergeEntries(match, pending, offsetMs);
    const state = computeMatchState(rules, entries);
    // A match whose result was confirmed on this device is done, even if the
    // server does not know yet. Move on to the next one.
    if (state.confirmed) finishedHere += 1;
    else open.push({ match, rules, entries, state });
  }

  const queue = open.map((item) => ({
    id: item.match.id,
    // Started here counts too, even if the server has not heard yet.
    started: item.state.started,
    busy: item.state.started ? null : (item.match.busy ?? null),
    rest: item.state.started ? null : (item.match.rest ?? null),
    gear: item.state.started ? null : gearHoldOf(item.match, item.entries),
  }));
  // Rest times are on the server's clock.
  const serverNow = (options.now ?? Date.now()) + offsetMs;
  const pick = pickCurrent(queue, { offline: options.offline, now: serverNow });
  const skippedIds = new Set(pick.skippedIds);
  const gearOf = new Map(queue.map((entry) => [entry.id, entry.gear]));
  const next = pickOnDeck(queue, pick.currentId, 2, serverNow).map((entry) => open.find((item) => item.match.id === entry.id)?.match ?? null);
  return {
    onDeck: next[0] ?? null,
    afterThat: next[1] ?? null,
    current: open.find((item) => item.match.id === pick.currentId) ?? null,
    upcoming: open.filter((item) => item.match.id !== pick.currentId).map((item) => item.match),
    skipped: open
      .filter((item) => skippedIds.has(item.match.id) && item.match.busy)
      .map((item) => ({ match: item.match, busy: item.match.busy as Busy })),
    resting: open
      .filter((item) => skippedIds.has(item.match.id) && !item.match.busy && item.match.rest && !gearOf.get(item.match.id))
      .map((item) => ({ match: item.match, rest: item.match.rest as Rest })),
    gearHeld: open
      .filter((item) => skippedIds.has(item.match.id) && !item.match.busy && gearOf.get(item.match.id))
      .map((item) => ({ match: item.match, hold: gearOf.get(item.match.id) as GearHold })),
    finishedHere,
  };
}
