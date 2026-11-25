// Works out what the scorekeeper page should show from two things: the last
// picture of the ring the server sent, and the entries still waiting on this
// device. Because the waiting entries are scored here with the same function
// the server uses, the page keeps working with no connection, including
// moving on to the next match.
//
// No server-only imports: this runs in the browser.
import { gearKey, gearSideState, serverGearState, type GearHold, type GearRoundDivision, type GearRoundPerson, type GearSideState } from "./gear-at-ring";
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
  // Matches listed ahead of the current one that wait because a fighter's
  // gear has not been checked at the ring yet ("check"), or they were sent
  // to the gear table ("table"). Each comes back by itself once that is
  // done. Optional so that a page built before gear checks can still make
  // an empty view.
  gearHeld?: { match: SnapshotMatch; hold: GearHold }[];
  // The ring's gear check round, with where each fighter stands now,
  // counting checks made on this device. Empty when no division on the
  // ring checks gear at the ring.
  gearRound?: GearRoundView[];
  // Gear checks made on this device that the server has not heard of yet
  // (see localGearChecks).
  gearChecksHere?: ReadonlyMap<string, boolean>;
  // The next two matches that could start after the current one, so the
  // table can call fighters up: "on deck", then "after that". A match that
  // is being passed over because a fighter is busy is in neither.
  onDeck: SnapshotMatch | null;
  afterThat: SnapshotMatch | null;
  // Matches this device has finished that the server has not heard about yet.
  finishedHere: number;
  // Bracket matches still to be made on this ring, by stage name (see
  // src/lib/to-come.ts).
  toCome?: readonly string[];
}

export interface GearRoundView extends Omit<GearRoundDivision, "people"> {
  people: (GearRoundPerson & { state: GearSideState })[];
  // How many have been checked and passed, out of everyone listed.
  checked: number;
}

const EMPTY: RingView = { current: null, upcoming: [], skipped: [], resting: [], onDeck: null, afterThat: null, finishedHere: 0 };

// Gear checks made on this device that the server has not heard of yet, by
// gearKey: true for passed, false for sent to the gear table. The latest
// check of a fighter counts.
export function localGearChecks(snapshot: RingSnapshot, pending: readonly WireEntry[]): Map<string, boolean> {
  const who = new Map<string, string>();
  const known = new Set<string>();
  for (const match of snapshot.matches) {
    for (const entry of match.entries) known.add(entry.id);
    const gear = match.gear;
    if (!gear?.divisionId) continue;
    for (const side of ["red", "blue"] as const) {
      const person = gear[side].personId;
      if (person) who.set(`${match.id}:${side}`, gearKey(gear.divisionId, person));
    }
  }
  for (const division of snapshot.gearRound ?? []) {
    for (const person of division.people) who.set(`${person.matchId}:${person.side}`, gearKey(division.divisionId, person.personId));
  }
  const local = new Map<string, boolean>();
  for (const item of pending) {
    if (item.kind !== "gear" || known.has(item.id)) continue;
    const key = who.get(`${item.matchId}:${item.side}`);
    if (key) local.set(key, item.passed);
  }
  return local;
}

// Where each fighter of a match stands with the gear check at the ring.
export function gearStates(match: SnapshotMatch, local: ReadonlyMap<string, boolean> = new Map()): { red: GearSideState; blue: GearSideState } {
  return { red: gearSideState(match.gear, "red", local), blue: gearSideState(match.gear, "blue", local) };
}

// The fighter of a match whose gear keeps it waiting, if either: sent to
// the gear table first, then not checked yet.
function gearHoldOf(match: SnapshotMatch, local: ReadonlyMap<string, boolean>): GearHold | null {
  const states = gearStates(match, local);
  for (const side of ["red", "blue"] as const) {
    if (states[side] === "held") return { side, name: match[side].name, waiting: "table" };
  }
  for (const side of ["red", "blue"] as const) {
    if (states[side] === "confirm") return { side, name: match[side].name, waiting: "check" };
  }
  return null;
}

// The ring's gear check round as it stands on this device.
export function gearRoundView(snapshot: RingSnapshot, local: ReadonlyMap<string, boolean>): GearRoundView[] {
  return (snapshot.gearRound ?? []).map((division) => {
    const people = division.people.map((person) => {
      const here = local.get(gearKey(division.divisionId, person.personId));
      const state: GearSideState = here === undefined ? serverGearState(person) : here ? "done" : "held";
      return { ...person, state };
    });
    return { ...division, people, checked: people.filter((person) => person.state === "done").length };
  });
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
  const local = localGearChecks(snapshot, pending);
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
    gear: item.state.started ? null : gearHoldOf(item.match, local),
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
    gearRound: gearRoundView(snapshot, local),
    gearChecksHere: local,
    finishedHere,
    toCome: snapshot.toCome ?? [],
  };
}
