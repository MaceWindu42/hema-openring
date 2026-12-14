// The day planner: every ring's list as a timeline, with a rough start time
// for each match, and the people entered in several divisions with where and
// when each is due.
//
// The times are a guess, worked out the way the rings really pick their
// matches (see src/lib/queue.ts): each ring takes its matches in the listed
// order, passing over one whose fighter is still fighting elsewhere or
// still resting, and comes back to it when they are free. A match is
// planned to take its division's usual length (see matchLength).
//
// A bracket match only exists once both of its fighters are known. The
// matches still to come are planned too, as "predicted" placeholders on the
// ring the bracket would put them on, after the matches they wait for.
//
// With "busy" given (the club's class times, see src/lib/commitments.ts), a
// match is also kept out of any block in which one of its fighters is busy:
// it waits until they are free, and the ring takes the next match it can.
// That is how the pool matches are put in order when a fighter has a class
// to teach (src/lib/server/class-times.ts). The rings themselves do not
// pass over a match for a class, so the desk's own plan leaves "busy" out
// and warns instead (classClashes in src/lib/commitments.ts).
//
// Pure: no database or framework imports. Times are on the server's clock,
// in milliseconds; a page writes them in its own time.
import { freeFrom, type BusyBlock } from "./commitments";

export const MINUTE_MS = 60_000;
// The time to get the next pair on, added to each finished match's length
// when learning how long a division's matches take.
export const CHANGEOVER_MS = MINUTE_MS;
// How many made-up matches of the organiser's starting guess the learned
// average begins with, so the first finished match does not swing it.
const GUESS_WEIGHT = 2;
// Matches due on two rings less than this far apart are flagged.
export const CLOSE_MS = 10 * MINUTE_MS;

// How long a division's next match is planned to take: its starting guess,
// learning from its finished matches (each from the clock starting to the
// result, plus the changeover). A very long match (a long medical hold)
// counts as three times the guess at most.
export function matchLength(guessMinutes: number, finished: readonly { startedAt: number; finishedAt: number }[]): number {
  const guess = Math.max(1, guessMinutes) * MINUTE_MS;
  const lengths = finished
    .map((match) => match.finishedAt - match.startedAt)
    .filter((length) => length >= 0)
    .map((length) => Math.min(length + CHANGEOVER_MS, guess * 3));
  return Math.round((guess * GUESS_WEIGHT + lengths.reduce((sum, length) => sum + length, 0)) / (GUESS_WEIGHT + lengths.length));
}

export interface PlanSide {
  // Null while it is not known who this is.
  id: string | null;
  // The person's name, or where they will come from: "Winner of
  // semi-final 1".
  name: string;
}

export interface PlanMatch {
  // The match's id, or a made-up key for a predicted one.
  key: string;
  // Null for a predicted match, which does not exist yet.
  matchId: string | null;
  ringNumber: number;
  divisionId: string;
  division: string;
  stage: string | null;
  red: PlanSide;
  blue: PlanSide;
  // When it started, for a match under way.
  startedAt: number | null;
  // The organiser put it on now: rest does not hold it up.
  restWaived: boolean;
  predicted: boolean;
  // The keys of the matches whose results a predicted match waits for.
  after: string[];
  // How long it is planned to take.
  lengthMs: number;
  // The earliest it can start: its division's planned start that day.
  // Left out, or null, for none.
  notBefore?: number | null;
}

export interface PlannedMatch extends PlanMatch {
  // Null when no time could be worked out (it waits for a match that
  // cannot be planned).
  start: number | null;
  end: number | null;
}

export interface PlanInput {
  now: number;
  restMs: number;
  // Each person's last fought match: when its result was confirmed.
  lastFinished: ReadonlyMap<string, number>;
  rings: readonly number[];
  // Every ring's matches in their listed order, started ones included, then
  // the predicted ones in bracket order.
  matches: readonly PlanMatch[];
  // Blocks of time in which a person cannot fight, by person: a waiting
  // match is not planned to overlap any of them. Left out: nobody is busy.
  busy?: ReadonlyMap<string, readonly BusyBlock[]>;
}

export interface Plan {
  rings: { number: number; matches: PlannedMatch[]; freeAt: number }[];
}

export function planDay(input: PlanInput): Plan {
  const { now, restMs } = input;
  const busyUntil = new Map<string, number>();
  const restedAt = new Map<string, number>();
  for (const [personId, at] of input.lastFinished) restedAt.set(personId, at + restMs);
  const doneAt = new Map<string, number>();
  const planned = new Map<string, PlannedMatch>();
  const ringTime = new Map<number, number>(input.rings.map((number) => [number, now]));
  const pending = new Map<number, PlanMatch[]>(input.rings.map((number) => [number, []]));

  const finish = (match: PlanMatch, start: number, end: number) => {
    planned.set(match.key, { ...match, start, end });
    doneAt.set(match.key, end);
    ringTime.set(match.ringNumber, end);
    for (const side of [match.red, match.blue]) {
      if (!side.id) continue;
      busyUntil.set(side.id, Math.max(busyUntil.get(side.id) ?? 0, end));
      restedAt.set(side.id, Math.max(restedAt.get(side.id) ?? 0, end + restMs));
    }
  };

  // Matches under way first: each holds its ring until it is expected to end.
  for (const match of input.matches) {
    if (!pending.has(match.ringNumber)) {
      pending.set(match.ringNumber, []);
      ringTime.set(match.ringNumber, now);
    }
    if (match.startedAt !== null) {
      finish(match, match.startedAt, Math.max(now + MINUTE_MS, match.startedAt + match.lengthMs));
    } else {
      pending.get(match.ringNumber)?.push(match);
    }
  }

  // When a match could start, at "from" or later: both fighters free (and
  // rested, unless the organiser waived it), every match it waits for over,
  // and neither fighter busy (see "busy") while it runs.
  const readyAt = (match: PlanMatch, from: number): number => {
    let at = Math.max(from, match.notBefore ?? 0);
    for (const side of [match.red, match.blue]) {
      if (!side.id) continue;
      at = Math.max(at, match.restWaived ? (busyUntil.get(side.id) ?? 0) : Math.max(busyUntil.get(side.id) ?? 0, restedAt.get(side.id) ?? 0));
    }
    for (const key of match.after) {
      const end = doneAt.get(key);
      if (end === undefined) return Infinity;
      at = Math.max(at, end + restMs);
    }
    if (input.busy) {
      // Each fighter's blocks in turn, until a start suits both.
      for (let guard = 0; guard < 100; guard++) {
        let moved = at;
        for (const side of [match.red, match.blue]) if (side.id) moved = freeFrom(moved, match.lengthMs, input.busy.get(side.id));
        if (moved === at) break;
        at = moved;
      }
    }
    return at;
  };

  const blocked = new Set<number>();
  for (let guard = 0; guard < 100_000; guard++) {
    let ring: number | null = null;
    for (const [number, list] of pending) {
      if (list.length === 0 || blocked.has(number)) continue;
      if (ring === null || (ringTime.get(number) ?? now) < (ringTime.get(ring) ?? now)) ring = number;
    }
    if (ring === null) break;
    const list = pending.get(ring) as PlanMatch[];
    const at = ringTime.get(ring) ?? now;
    const ready = list.map((match) => readyAt(match, at));
    const index = ready.findIndex((time) => time <= at);
    if (index !== -1) {
      const [match] = list.splice(index, 1);
      finish(match, at, at + match.lengthMs);
      blocked.clear();
      continue;
    }
    const soonest = Math.min(...ready);
    if (Number.isFinite(soonest)) ringTime.set(ring, soonest);
    else blocked.add(ring);
  }

  const rings = [...pending.keys()].sort((a, b) => a - b);
  return {
    rings: rings.map((number) => ({
      number,
      matches: input.matches.filter((match) => match.ringNumber === number).map((match) => planned.get(match.key) ?? { ...match, start: null, end: null }),
      freeAt: ringTime.get(number) ?? now,
    })),
  };
}

// ---------------------------------------------------------------------------
// The clash table
// ---------------------------------------------------------------------------

export interface ClashPerson {
  id: string;
  name: string;
  divisions: string[];
  // Where and when each of their matches is due, soonest first.
  due: { key: string; ringNumber: number; division: string; stage: string | null; start: number | null; end: number | null; predicted: boolean; underWay: boolean }[];
  // Two matches on different rings planned close together: the later one's
  // ring and start, the earlier one's ring, and the minutes between them
  // (null when the later one is due before the earlier one ends). See
  // clashWarningText.
  warnings: ClashWarning[];
}

export interface ClashWarning {
  ringNumber: number;
  start: number;
  afterRing: number;
  gapMinutes: number | null;
}

// "Marit Solberg is due on ring 2 at 10:40, 6 minutes after the match on
// ring 1." "when" writes a time in the page's own clock.
export function clashWarningText(name: string, warning: ClashWarning, when: (at: number) => string): string {
  if (warning.gapMinutes === null) {
    return `${name} is due on ring ${warning.ringNumber} at ${when(warning.start)}, before the match on ring ${warning.afterRing} is expected to end.`;
  }
  const minutes = warning.gapMinutes === 1 ? "1 minute" : `${warning.gapMinutes} minutes`;
  return `${name} is due on ring ${warning.ringNumber} at ${when(warning.start)}, ${minutes} after the match on ring ${warning.afterRing}.`;
}

// One person's warnings in one line, so six matches close together make
// one line, not six: the first warning as clashWarningText writes it,
// then how many more there are and when: "Bram Larkholt is due on ring 2
// at 10:40, 3 minutes after the match on ring 1. 5 more times like this:
// 11:05, 11:30, 11:55, 12:20 and 12:45."
export function clashWarningsText(name: string, warnings: readonly ClashWarning[], when: (at: number) => string): string {
  if (warnings.length === 0) return "";
  const first = clashWarningText(name, warnings[0], when);
  const rest = warnings.slice(1).map((warning) => when(warning.start));
  if (rest.length === 0) return first;
  const times = rest.length === 1 ? rest[0] : `${rest.slice(0, -1).join(", ")} and ${rest[rest.length - 1]}`;
  return `${first} ${rest.length === 1 ? "1 more time" : `${rest.length} more times`} like this: ${times}.`;
}

// People entered in more than one division, with their matches from the
// plan, and a warning wherever two of them on different rings are planned
// less than CLOSE_MS apart (or on top of each other).
export function clashTable(plan: Plan, people: readonly { id: string; name: string; divisions: string[] }[]): ClashPerson[] {
  const all = plan.rings.flatMap((ring) => ring.matches);
  return people
    .filter((person) => person.divisions.length > 1)
    .map((person) => {
      const due = all
        .filter((match) => match.red.id === person.id || match.blue.id === person.id)
        .map((match) => ({
          key: match.key,
          ringNumber: match.ringNumber,
          division: match.division,
          stage: match.stage,
          start: match.start,
          end: match.end,
          predicted: match.predicted,
          underWay: match.startedAt !== null,
        }))
        .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
      const warnings: ClashPerson["warnings"] = [];
      for (let index = 1; index < due.length; index++) {
        const before = due[index - 1];
        const next = due[index];
        if (before.ringNumber === next.ringNumber || before.end === null || next.start === null) continue;
        const gap = next.start - before.end;
        if (gap >= CLOSE_MS) continue;
        warnings.push({ ringNumber: next.ringNumber, start: next.start, afterRing: before.ringNumber, gapMinutes: gap < 0 ? null : Math.round(gap / MINUTE_MS) });
      }
      return { id: person.id, name: person.name, divisions: person.divisions, due, warnings };
    })
    .sort((a, b) => b.warnings.length - a.warnings.length || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// A day of an event over several days
// ---------------------------------------------------------------------------

// How many people a pool is planned with when a division's pools are not
// drawn yet: about six, the usual size.
export const PLANNED_POOL_SIZE = 6;

// How many matches a part of a division not made yet will have, from how
// many are entered. "pools": every pool's round robin, with pools of about
// PLANNED_POOL_SIZE. "bracket": the bracket of those who advance (everyone,
// with no pools), with the bronze match or a double elimination's losers
// bracket and grand final.
export function plannedMatches(
  part: "pools" | "bracket",
  input: { entered: number; advanceCount: number; pooled: boolean; bracketType: "single" | "double"; bronzeMatch: boolean; onePool?: boolean; finalPool?: boolean },
): number {
  const people = Math.max(0, input.entered);
  if (part === "pools") {
    if (people < 2) return 0;
    // A round robin is one pool of everyone.
    const pools = input.onePool ? 1 : Math.max(1, Math.round(people / PLANNED_POOL_SIZE));
    let total = 0;
    for (let index = 0; index < pools; index++) {
      const size = Math.floor(people / pools) + (index < people % pools ? 1 : 0);
      total += (size * (size - 1)) / 2;
    }
    return total;
  }
  const size = input.pooled ? Math.min(input.advanceCount, people) : people;
  if (size < 2) return 0;
  // A final pool: everyone in it against everyone else.
  if (input.finalPool) return (size * (size - 1)) / 2;
  if (input.bracketType === "double") return 2 * size - 1;
  return size - 1 + (input.bronzeMatch && size >= 4 ? 1 : 0);
}

// When a day's rings are expected to be free, given when each is free
// from the matches already listed and "extraMs" of matches still to be
// made, shared out over the rings (each goes to the ring free soonest).
export function dayFinish(freeAt: readonly number[], extraMs: number): number {
  if (freeAt.length === 0) return 0;
  const rings = [...freeAt].sort((a, b) => a - b);
  let left = Math.max(0, extraMs);
  // Fill the earliest rings up to the next one's time, then share the rest.
  for (let index = 1; index <= rings.length && left > 0; index++) {
    const level = index < rings.length ? rings[index] : Infinity;
    const room = (level - rings[index - 1]) * index;
    if (room >= left) {
      const top = rings[index - 1] + left / index;
      return Math.max(top, rings[rings.length - 1]);
    }
    left -= room;
    for (let fill = 0; fill < index; fill++) rings[fill] = level;
  }
  return Math.max(...rings);
}

export interface DayFit {
  // When the day's last match is expected to end.
  endsAt: number;
  // When the hall closes, or null when not known.
  closesAt: number | null;
  // How far past closing the day is expected to run, or null when it
  // fits (or the closing time is not known).
  overMs: number | null;
}

export function dayFit(input: { freeAt: readonly number[]; extraMs: number; closesAt: number | null }): DayFit {
  const endsAt = dayFinish(input.freeAt, input.extraMs);
  const overMs = input.closesAt !== null && endsAt > input.closesAt ? endsAt - input.closesAt : null;
  return { endsAt, closesAt: input.closesAt, overMs };
}

// "Day 2's matches are expected to end at 19:40, 1 hour 10 minutes after
// the hall closes at 18:30. Start earlier, use more rings or move a
// division to another day." Null when the day fits.
export function dayFitWarning(dayName: string, fit: DayFit, when: (at: number) => string): string | null {
  if (fit.overMs === null || fit.closesAt === null) return null;
  const minutes = Math.ceil(fit.overMs / MINUTE_MS);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const over = [hours > 0 ? (hours === 1 ? "1 hour" : `${hours} hours`) : "", rest > 0 ? (rest === 1 ? "1 minute" : `${rest} minutes`) : ""].filter(Boolean).join(" ");
  return `${dayName}: the matches are expected to end at ${when(fit.endsAt)}, ${over} after the hall closes at ${when(fit.closesAt)}. Start earlier, use more rings or move a division to another day.`;
}

// The line under a division on the planner's timeline, after its part:
// "7 matches listed, about 09:30 to 10:40." Once its matches have started
// before the planned start, it says so instead of printing both times
// ("From 09:30" beside "about 08:25" read as a mistake). "clock" writes a
// moment as "10:42".
export function timelineLine(
  item: { matches: number; firstStart: number | null; lastEnd: number | null; plannedStart: number | null; started: boolean; toMake: number },
  clock: (at: number) => string,
): string {
  const parts: string[] = [];
  const count = item.matches === 1 ? "1 match" : `${item.matches} matches`;
  if (item.matches > 0 && item.firstStart !== null && item.lastEnd !== null) {
    const early = item.plannedStart !== null && item.firstStart < item.plannedStart - 60_000;
    if (early && item.started) parts.push(`Started early. ${count} listed, expected to end about ${clock(item.lastEnd)}.`);
    else if (early) parts.push(`${count} listed, about ${clock(item.firstStart)} to ${clock(item.lastEnd)}: the rings can start ${item.matches === 1 ? "it" : "them"} before the planned time.`);
    else parts.push(`${count} listed, about ${clock(item.firstStart)} to ${clock(item.lastEnd)}.`);
  }
  if (item.toMake > 0) parts.push(`About ${item.toMake === 1 ? "1 match" : `${item.toMake} matches`} still to be drawn.`);
  return parts.join(" ");
}

