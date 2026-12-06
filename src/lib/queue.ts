// Which match a ring should be working on.
//
// A ring fights its matches in the order they are listed. Two things can
// change that. A fighter cannot be in two places at once: if the next match
// needs someone who is in a match on another ring that has started and not
// finished, that match is skipped for now and the next one that can start is
// offered instead. And a fighter gets the event's rest time between fights:
// a match whose fighter finished another match less than the rest time ago
// is passed over the same way, until the rest is over. A skipped match keeps
// its place in the list, so it comes straight back once both of its
// fighters are free and rested.
//
// A third thing works the same way: in a division that checks gear at the
// ring, a match waits while one of its fighters has been sent to the gear
// table (see src/lib/gear-at-ring.ts), until their gear is passed again.
//
// Rest never stops a match that has started, and never holds up a match the
// organiser put on now from the desk, or a ring's scorekeeper started with
// Start anyway (the server leaves "rest" off it).
//
// On an event of several days, a ring only offers the matches of the day
// that is running. A match of another day (tomorrow's pools put on the
// rings early, say) is not offered and not counted as passed over: it is
// simply not today's. Only a match of another day that has already
// started carries on.
//
// The server uses this to decide what the scoreboards, the overview and the
// desk show, and the scorekeeper page uses the very same code so that it
// agrees with them, with or without a connection. No server-only imports.
import { clockAt, shownClockHour24, shownTimeZone, type EventClock } from "./event-days";
import type { GearHold } from "./gear-at-ring";
import type { Side } from "./scoring/score";

// A fighter who cannot be at this ring yet, and where they are.
export interface Busy {
  side: Side;
  name: string;
  ringNumber: number;
}

// A fighter who finished a match too recently to fight again yet. "until"
// is on the server's clock.
export interface Rest {
  side: Side;
  name: string;
  until: number;
}

export interface QueueEntry {
  id: string;
  // True once the match has started (the clock, or anything scored).
  started: boolean;
  // Set when one of the fighters is in a live match on another ring.
  busy: Busy | null;
  // Set when one of the fighters is resting until a time. Left out by
  // callers that do not know about rest.
  rest?: Rest | null;
  // Set when one of the fighters was sent to the gear table from a ring.
  // Left out by callers that do not know about gear checks.
  gear?: GearHold | null;
  // True for a match of another day than the one running. Left out by
  // callers of a one-day event.
  otherDay?: boolean;
}

// Whether a ring may offer a match today: it is the running day's, or it
// has already started.
export function offeredToday(match: Pick<QueueEntry, "started" | "otherDay">): boolean {
  return match.started || !match.otherDay;
}

// True when a match that has not started is held back for now: a fighter is
// busy on another ring, sent to the gear table, or still resting at "now"
// (server time).
export function isHeld(match: QueueEntry, now: number | undefined): boolean {
  if (match.started) return false;
  if (match.busy || match.gear) return true;
  return resting(match, now);
}

function resting(match: QueueEntry, now: number | undefined): boolean {
  return !match.started && !!match.rest && now !== undefined && match.rest.until > now;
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
// "now" is the time on the server's clock, for rest. Without it, rest is
// not looked at.
//
// "offline" is for a scorekeeper page that cannot reach the server. It keeps
// passing over the matches it was last told about, because it has no way to
// learn that a fighter is free again. But if those are the only matches left,
// it offers the first of them that is not resting rather than leaving the
// ring with nothing to do: the person at the table can see whether the
// fighter is there. Rest ends at a known time, so it still counts offline,
// and a fighter sent to the gear table is still not offered: only a gear
// check passed again lets them back.
export function pickCurrent(list: readonly QueueEntry[], options: { offline?: boolean; now?: number } = {}): QueuePick {
  const queue = list.filter(offeredToday);
  const underWay = queue.find((match) => match.started);
  if (underWay) return { currentId: underWay.id, skippedIds: [] };
  const skippedIds: string[] = [];
  for (const match of queue) {
    if (!isHeld(match, options.now)) return { currentId: match.id, skippedIds };
    skippedIds.push(match.id);
  }
  if (options.offline) {
    const first = queue.find((match) => !resting(match, options.now) && !match.gear);
    if (first) return { currentId: first.id, skippedIds: skippedIds.slice(0, skippedIds.indexOf(first.id)) };
  }
  return { currentId: null, skippedIds };
}

// The matches a ring will come to after the one it is on: "on deck", then
// "after that". They are the next matches in its list that could start now.
// A match that has already started is not waiting, and a match passed over
// because a fighter is busy on another ring or resting is not on deck: it
// keeps its place in the list and comes back when both fighters are free
// and rested. An empty answer means the ring has nothing it could call up.
export function pickOnDeck<T extends QueueEntry>(queue: readonly T[], currentId: string | null, count = 2, now?: number): T[] {
  return queue.filter((match) => match.id !== currentId && !match.started && offeredToday(match) && !isHeld(match, now)).slice(0, count);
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

// The fighter of a match who is still resting at "now", if either is.
// "lastFinished" maps a person to when their last fought match was
// confirmed (server time). "restMs" 0 is off.
export function restingFighter(
  match: { red: { id: string; name: string }; blue: { id: string; name: string } },
  lastFinished: ReadonlyMap<string, number>,
  restMs: number,
  now: number,
): Rest | null {
  if (restMs <= 0) return null;
  let found: Rest | null = null;
  for (const side of ["red", "blue"] as const) {
    const finished = lastFinished.get(match[side].id);
    if (finished === undefined) continue;
    const until = finished + restMs;
    if (until > now && (!found || until > found.until)) found = { side, name: match[side].name, until };
  }
  return found;
}

// "3:01 pm", or "15:01" on the 24-hour clock. On the desk, in the event's
// time zone and on its clock (the desk's frame tells the page, so the
// server's first drawing and the browser's agree: see setShownTimeZone in
// event-days.ts). A page outside the desk passes the event's own (see
// EventClock), as the scorekeeper does from the ring's picture.
export function clockTime(at: number, clock?: Partial<EventClock>): string {
  return clockAt(at, clock?.zone ?? shownTimeZone(), clock?.hour24 ?? shownClockHour24());
}

// "Rowan Pike is resting until 3:01 pm". "offsetMs" is the server's clock
// minus this device's clock. "clock" is how the event writes times.
export function restingText(rest: Pick<Rest, "name" | "until">, offsetMs = 0, clock?: Partial<EventClock>): string {
  return `${rest.name} is resting until ${clockTime(rest.until - offsetMs, clock)}`;
}

// "5 minutes", "1 minute", "4 minutes 30 seconds", "less than a minute": a
// length of rest, in whole seconds rounded down.
export function restLengthText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes === 0) return seconds === 0 ? "no time" : "less than a minute";
  const whole = minutes === 1 ? "1 minute" : `${minutes} minutes`;
  return seconds === 0 ? whole : `${whole} ${seconds === 1 ? "1 second" : `${seconds} seconds`}`;
}

// "Rowan Pike has rested 3 minutes of the 5 minutes the event gives between
// fights", for Start anyway at the ring. "now" is on the server's clock,
// like "until". The time rested is in whole minutes: seconds tick by too
// fast to read at a ring.
export function restSoFarText(rest: Pick<Rest, "name" | "until">, restSeconds: number, now: number): string {
  const restMs = restSeconds * 1000;
  const rested = Math.min(restMs, Math.max(0, restMs - (rest.until - now)));
  const restedText = rested < 60_000 ? "less than a minute" : restLengthText(Math.floor(rested / 60_000) * 60_000);
  return `${rest.name} has rested ${restedText} of the ${restLengthText(restMs)} the event gives between fights`;
}

// "Waiting for Rowan Pike, fighting on ring 2".
export function waitingForText(busy: Pick<Busy, "name" | "ringNumber">): string {
  return `Waiting for ${busy.name}, fighting on ring ${busy.ringNumber}`;
}

// Why a final call cannot be made for a fighter who is busy elsewhere.
export function noCallText(busy: Pick<Busy, "name" | "ringNumber">): string {
  return `${busy.name} is fighting on ring ${busy.ringNumber}, so no call was made. Nobody loses a match for being where the schedule sent them.`;
}
