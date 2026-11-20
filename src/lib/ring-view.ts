// Works out what the scorekeeper page should show from two things: the last
// picture of the ring the server sent, and the entries still waiting on this
// device. Because the waiting entries are scored here with the same function
// the server uses, the page keeps working with no connection, including
// moving on to the next match.
//
// No server-only imports: this runs in the browser.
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
  // The matches after the current one, in order.
  upcoming: SnapshotMatch[];
  // Matches this device has finished that the server has not heard about yet.
  finishedHere: number;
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

export function buildRingView(snapshot: RingSnapshot | null, pending: readonly WireEntry[], offsetMs: number): RingView {
  if (!snapshot) return { current: null, upcoming: [], finishedHere: 0 };
  let finishedHere = 0;
  for (let index = 0; index < snapshot.matches.length; index++) {
    const match = snapshot.matches[index];
    const rules = snapshot.ruleSets[match.ruleSetId];
    if (!rules) continue;
    const entries = mergeEntries(match, pending, offsetMs);
    // A match whose result was confirmed on this device is done, even if the
    // server does not know yet. Move on to the next one.
    if (entries.some((entry) => entry.kind === "result")) {
      finishedHere += 1;
      continue;
    }
    return {
      current: { match, rules, entries, state: computeMatchState(rules, entries) },
      upcoming: snapshot.matches.slice(index + 1),
      finishedHere,
    };
  }
  return { current: null, upcoming: [], finishedHere };
}
