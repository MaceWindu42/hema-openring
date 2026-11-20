// Which match a ring should be working on.
//
// A ring fights its matches in the order they are listed. One thing can
// change that: a fighter cannot be in two places at once. If the next match
// needs someone who is in a match on another ring that has started and not
// finished, that match is skipped for now and the next one that can start is
// offered instead. The skipped match keeps its place in the list, so it comes
// straight back once both of its fighters are free.
//
// The server uses this to decide what the scoreboards, the overview and the
// desk show, and the scorekeeper page uses the very same code so that it
// agrees with them, with or without a connection. No server-only imports.
import type { Side } from "./scoring/score";

// A fighter who cannot be at this ring yet, and where they are.
export interface Busy {
  side: Side;
  name: string;
  ringNumber: number;
}

export interface QueueEntry {
  id: string;
  // True once the match has started (the clock, or anything scored).
  started: boolean;
  // Set when one of the fighters is in a live match on another ring.
  busy: Busy | null;
}

export interface QueuePick {
  // The match the ring is on, or should start next. Null when there is
  // nothing that can start.
  currentId: string | null;
  // Matches ahead of the current one that were passed over because a
  // fighter is busy elsewhere. When nothing can start, every waiting match.
  skippedIds: string[];
}

// "queue" is the ring's undecided matches in their listed order.
//
// A match that has started is always the one the ring is on. Otherwise it is
// the first match whose fighters are both free.
//
// "offline" is for a scorekeeper page that cannot reach the server. It keeps
// passing over the matches it was last told about, because it has no way to
// learn that a fighter is free again. But if those are the only matches left,
// it offers the first of them rather than leaving the ring with nothing to
// do: the person at the table can see whether the fighter is there.
export function pickCurrent(queue: readonly QueueEntry[], options: { offline?: boolean } = {}): QueuePick {
  const underWay = queue.find((match) => match.started);
  if (underWay) return { currentId: underWay.id, skippedIds: [] };
  const skippedIds: string[] = [];
  for (const match of queue) {
    if (!match.busy) return { currentId: match.id, skippedIds };
    skippedIds.push(match.id);
  }
  if (options.offline && queue.length > 0) return { currentId: queue[0].id, skippedIds: [] };
  return { currentId: null, skippedIds };
}

// The matches a ring will come to after the one it is on: "on deck", then
// "after that". They are the next matches in its list that could start now.
// A match that has already started is not waiting, and a match passed over
// because a fighter is busy on another ring is not on deck: it keeps its
// place in the list and comes back when both fighters are free. An empty
// answer means the ring has nothing it could call up.
export function pickOnDeck<T extends QueueEntry>(queue: readonly T[], currentId: string | null, count = 2): T[] {
  return queue.filter((match) => match.id !== currentId && !match.started && !match.busy).slice(0, count);
}

// The fighter of a match who is in a live match on another ring, if either
// is. "live" maps a person to the rings they are fighting on right now.
export function busyFighter(
  match: { red: { id: string; name: string }; blue: { id: string; name: string } },
  ringNumber: number,
  live: ReadonlyMap<string, readonly number[]>,
): Busy | null {
  for (const side of ["red", "blue"] as const) {
    const elsewhere = (live.get(match[side].id) ?? []).filter((number) => number !== ringNumber);
    if (elsewhere.length > 0) return { side, name: match[side].name, ringNumber: Math.min(...elsewhere) };
  }
  return null;
}

// "Waiting for Rowan Pike, fighting on ring 2".
export function waitingForText(busy: Pick<Busy, "name" | "ringNumber">): string {
  return `Waiting for ${busy.name}, fighting on ring ${busy.ringNumber}`;
}

// Why a final call cannot be made for a fighter who is busy elsewhere.
export function noCallText(busy: Pick<Busy, "name" | "ringNumber">): string {
  return `${busy.name} is fighting on ring ${busy.ringNumber}, so no call was made. Nobody loses a match for being where the schedule sent them.`;
}
