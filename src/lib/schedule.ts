// The schedule: a rough timetable for each division (weapon class), made
// weeks ahead so people can plan, and later each fighter's own times.
//
// The tentative schedule works a division out on its own, as if it had its
// rings to itself: how many people (those entered, or the number the
// organiser expects while entries are open), the format, the division's
// usual match length and its rings. The matches are made up (pools of the
// division's pool size in round-robin order, a bracket round by round) and
// handed to the day planner (planDay in src/lib/planner.ts), so rest
// between fights and rounds waiting for each other count exactly as they
// do on the day. Two divisions on the same day are then compared: sharing
// a ring at the same time, or sharing people at the same time, is warned
// about in plain words, and so is someone entered whose class at the club
// (from the club website's class times) falls while their division runs.
//
// Pure: no database or framework imports. Times are moments in
// milliseconds; "clock" writes one as "10:42" in the event's time zone.
import { CLASS_CHANGEOVER_MS, roleWords, type ClassCommitment } from "./commitments";
import { dateText, momentOf } from "./event-days";
import { MINUTE_MS, planDay, type PlanMatch } from "./planner";
import { bracketSize } from "./tournament/bracket";
import type { FormatId } from "./tournament/formats";
import { poolCountForSize, poolSizes } from "./tournament/pools";
import { roundRobin } from "./tournament/round-robin";

// Between the end of the pools and the bracket (or final pool) on the same
// day: checking the tables and making the bracket.
export const STAGE_BREAK_MS = 10 * MINUTE_MS;
// When a day's divisions start when none of them has a planned start.
export const DEFAULT_DAY_START = "09:00";

export type PartKind = "pools" | "roundRobin" | "bracket" | "finalPool";

export interface DivisionShape {
  format: FormatId;
  bracketType: "single" | "double";
  bronzeMatch: boolean;
  advanceCount: number;
  // About how many people go in each pool.
  poolSize: number;
}

// The parts of a division, first to last: its pools (or round robin, or a
// bracket with no pools) and what comes after the pools.
export function partsOf(format: FormatId): PartKind[] {
  switch (format) {
    case "poolsOnly":
      return ["pools"];
    case "roundRobin":
      return ["roundRobin"];
    case "eliminationOnly":
      return ["bracket"];
    case "poolsThenFinalPool":
      return ["pools", "finalPool"];
    default:
      return ["pools", "bracket"];
  }
}

// How many people the schedule plans for: those entered, or the number the
// organiser expects when that is more (entries still open).
export function plannedPeople(entered: number, expected: number | null): { people: number; from: "entered" | "expected" } {
  if (expected !== null && expected > entered) return { people: expected, from: "expected" };
  return { people: Math.max(0, entered), from: "entered" };
}

export interface PartInput {
  kind: PartKind;
  // How many people fight in this part.
  people: number;
  // The pool sizes once drawn. Left out: worked out from "poolSize".
  poolSizes?: number[] | null;
  poolSize: number;
  bracketType: "single" | "double";
  bronzeMatch: boolean;
  rings: readonly number[];
  lengthMs: number;
  restMs: number;
}

export interface PartEstimate {
  kind: PartKind;
  matches: number;
  durationMs: number;
}

// A layer of a bracket: its matches wait for matches of earlier layers.
interface Layer {
  count: number;
  after: number[];
  // The closing matches go on the first ring.
  closing?: boolean;
}

function singleLayers(people: number, bronze: boolean): Layer[] {
  if (people < 2) return [];
  const size = bracketSize(people);
  const layers: Layer[] = [];
  // The first round has a match for each pair of real people; the rest
  // have a bye.
  layers.push({ count: people - size / 2, after: [] });
  for (let count = size / 4; count >= 1; count /= 2) {
    const last = count === 1;
    if (last && bronze && people >= 4) layers.push({ count: 1, after: [layers.length - 1], closing: true });
    layers.push({ count, after: [layers.length - (last && bronze && people >= 4 ? 2 : 1)], closing: last });
  }
  return layers.filter((layer) => layer.count > 0);
}

// A double elimination bracket: the winners bracket as above, and a losers
// bracket beside it whose rounds wait for each other and for the winners
// bracket's first round, then the grand final. Its matches add up to about
// two for each person.
function doubleLayers(people: number): Layer[] {
  if (people < 2) return [];
  const winners = singleLayers(people, false);
  if (people < 3) return winners;
  const losersTotal = Math.max(0, people - 2);
  const size = bracketSize(people);
  const shape: number[] = [];
  for (let count = size / 4; count >= 1; count /= 2) shape.push(count, count);
  const fullTotal = shape.reduce((sum, count) => sum + count, 0);
  const scaled = shape.map((count) => Math.max(1, Math.round((count * losersTotal) / fullTotal)));
  const layers: Layer[] = winners.map((layer) => ({ ...layer, closing: false }));
  const winnersLast = layers.length - 1;
  let previous = 0;
  for (const count of scaled) {
    layers.push({ count, after: [previous] });
    previous = layers.length - 1;
  }
  layers.push({ count: 1, after: [winnersLast, previous], closing: true });
  return layers;
}

function layeredMatches(prefix: string, layers: readonly Layer[], rings: readonly number[], lengthMs: number, notBefore: number): PlanMatch[] {
  const keys: string[][] = [];
  const out: PlanMatch[] = [];
  layers.forEach((layer, index) => {
    const own: string[] = [];
    for (let slot = 0; slot < layer.count; slot++) {
      const key = `${prefix}:${index}:${slot}`;
      own.push(key);
      const after: string[] = [];
      for (const from of layer.after) {
        const earlier = keys[from] ?? [];
        if (earlier.length === 0) continue;
        // Each match waits for its share of the earlier layer's matches.
        const first = Math.floor((slot * earlier.length) / layer.count);
        const last = Math.max(first, Math.floor(((slot + 1) * earlier.length) / layer.count) - 1);
        for (let at = first; at <= Math.min(last, earlier.length - 1); at++) after.push(earlier[at]);
      }
      out.push({
        key,
        matchId: null,
        ringNumber: layer.closing ? rings[0] : rings[slot % rings.length],
        divisionId: prefix,
        division: prefix,
        stage: null,
        red: { id: null, name: "" },
        blue: { id: null, name: "" },
        startedAt: null,
        restWaived: false,
        predicted: true,
        after,
        lengthMs,
        notBefore,
      });
    }
    keys.push(own);
  });
  return out;
}

function poolMatches(prefix: string, sizes: readonly number[], rings: readonly number[], lengthMs: number, notBefore: number): PlanMatch[] {
  const out: PlanMatch[] = [];
  sizes.forEach((size, pool) => {
    const ids = Array.from({ length: size }, (_, index) => `${prefix}:p${pool}:${index}`);
    roundRobin(ids).forEach((pairing, index) => {
      out.push({
        key: `${prefix}:p${pool}:m${index}`,
        matchId: null,
        ringNumber: rings[pool % rings.length],
        divisionId: prefix,
        division: prefix,
        stage: null,
        red: { id: pairing.red, name: "" },
        blue: { id: pairing.blue, name: "" },
        startedAt: null,
        restWaived: false,
        predicted: false,
        after: [],
        lengthMs,
        notBefore,
      });
    });
  });
  return out;
}

// The pool sizes a part is planned with: as drawn, or about "poolSize" each
// (one pool for a round robin or a final pool).
export function plannedPoolSizes(input: Pick<PartInput, "kind" | "people" | "poolSizes" | "poolSize">): number[] {
  if (input.poolSizes && input.poolSizes.length > 0) return input.poolSizes.filter((size) => size > 0);
  if (input.people < 2) return [];
  if (input.kind === "roundRobin" || input.kind === "finalPool") return [input.people];
  const count = Math.max(1, poolCountForSize(input.people, input.poolSize));
  return poolSizes(input.people, count);
}

// How many matches a part has and how long it is expected to take on its
// rings, worked out by the day planner from made-up matches.
export function estimatePart(input: PartInput): PartEstimate {
  const rings = input.rings.length > 0 ? [...input.rings] : [1];
  const start = 0;
  let matches: PlanMatch[];
  if (input.kind === "pools" || input.kind === "roundRobin" || input.kind === "finalPool") {
    // A round robin and a final pool are one pool, on one ring.
    const sizes = plannedPoolSizes(input);
    matches = poolMatches("part", sizes, input.kind === "pools" ? rings : [rings[0]], input.lengthMs, start);
  } else {
    const layers = input.bracketType === "double" ? doubleLayers(input.people) : singleLayers(input.people, input.bronzeMatch);
    matches = layeredMatches("part", layers, rings, input.lengthMs, start);
  }
  if (matches.length === 0) return { kind: input.kind, matches: 0, durationMs: 0 };
  const plan = planDay({ now: start, restMs: input.restMs, lastFinished: new Map(), rings: [...new Set(matches.map((match) => match.ringNumber))], matches });
  const ends = plan.rings.flatMap((ring) => ring.matches.map((match) => match.end ?? 0));
  return { kind: input.kind, matches: matches.length, durationMs: Math.max(0, ...ends) - start };
}

// ---------------------------------------------------------------------------
// A whole event's tentative schedule
// ---------------------------------------------------------------------------

// A planned finish is rounded up to this.
export const FINISH_STEP_MS = 15 * 60_000;

export interface ScheduleDayInput {
  id: string;
  date: string;
  // "Day 2", or the organiser's own name.
  name: string;
  // When the hall closes, "18:30" or empty.
  hallCloses: string;
}

export interface ScheduleDivisionInput extends DivisionShape {
  id: string;
  name: string;
  entered: number;
  expected: number | null;
  // Who is entered, to find people in two divisions at once.
  entrants: readonly string[];
  lengthMs: number;
  restMs: number;
  dayId: string;
  bracketDayId: string;
  // "09:30" or empty.
  startTime: string;
  bracketStartTime: string;
  // The rings of each part.
  rings: readonly number[];
  secondRings: readonly number[];
  // The pools as drawn, and how many are in the bracket or final pool once
  // it is made. Null while not made.
  drawnPools: number[] | null;
  secondPeople: number | null;
}

export interface SchedulePart {
  kind: PartKind;
  dayId: string;
  start: number;
  end: number;
  matches: number;
  rings: number[];
  // False when the part has no planned start of its own and was put at the
  // start of its day.
  startSet: boolean;
}

export interface ScheduleItem {
  divisionId: string;
  name: string;
  dayId: string;
  // The parts fought on this day: one, or the pools and the bracket.
  parts: SchedulePart[];
  start: number;
  end: number;
  rings: number[];
  matches: number;
  people: number;
  peopleFrom: "entered" | "expected";
  startSet: boolean;
  // True for the second part on a later day than the first.
  laterPart: boolean;
}

export interface ScheduleWarning {
  dayId: string;
  kind: "ring" | "people" | "hall" | "class";
  text: string;
}

export interface ScheduleDay extends ScheduleDayInput {
  items: ScheduleItem[];
  // When the day's last division is expected to end, or null with none.
  endsAt: number | null;
}

export interface Schedule {
  days: ScheduleDay[];
  warnings: ScheduleWarning[];
}

const partName: Record<PartKind, string> = { pools: "pools", roundRobin: "round robin", bracket: "bracket", finalPool: "final pool" };

// "Ring 2", "Rings 1 and 2", "Rings 1, 2 and 3".
export function ringsText(rings: readonly number[]): string {
  const sorted = [...new Set(rings)].sort((a, b) => a - b);
  if (sorted.length === 0) return "No ring";
  if (sorted.length === 1) return `Ring ${sorted[0]}`;
  return `Rings ${sorted.slice(0, -1).join(", ")} and ${sorted[sorted.length - 1]}`;
}

// "Saturday 14 June": a day's date without the year, for a short schedule.
export function dayDateText(date: string): string {
  return dateText(date).replace(/ \d{4}$/, "");
}

const overlapOf = (a: { start: number; end: number }, b: { start: number; end: number }) => ({ start: Math.max(a.start, b.start), end: Math.min(a.end, b.end) });

const and = (list: readonly string[]) => (list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

export function buildSchedule(input: {
  days: readonly ScheduleDayInput[];
  divisions: readonly ScheduleDivisionInput[];
  zone: string;
  clock: (at: number) => string;
  // The classes people entered here teach or help at, from the club
  // website. Left out: nobody has any.
  commitments?: readonly ClassCommitment[];
}): Schedule {
  const { zone, clock } = input;
  const days = [...input.days].sort((a, b) => a.date.localeCompare(b.date));
  const dayOf = new Map(days.map((day) => [day.id, day]));
  const at = (dayId: string, time: string) => momentOf(dayOf.get(dayId)?.date ?? "", time, zone);

  // Where a day starts when a part has no start of its own: the earliest
  // planned start that day, or 09:00.
  const setStarts = new Map<string, string[]>();
  for (const division of input.divisions) {
    if (division.startTime) setStarts.set(division.dayId, [...(setStarts.get(division.dayId) ?? []), division.startTime]);
    if (division.bracketStartTime && division.bracketDayId !== division.dayId) setStarts.set(division.bracketDayId, [...(setStarts.get(division.bracketDayId) ?? []), division.bracketStartTime]);
  }
  const dayStart = (dayId: string) => {
    const times = [...(setStarts.get(dayId) ?? [])].sort();
    return at(dayId, times[0] ?? DEFAULT_DAY_START) ?? 0;
  };

  const items: ScheduleItem[] = [];
  for (const division of input.divisions) {
    if (!dayOf.has(division.dayId)) continue;
    const { people, from } = plannedPeople(division.entered, division.expected);
    const kinds = partsOf(division.format);
    const parts: SchedulePart[] = [];
    // The end of the pools, when they have any matches.
    let previousEnd: number | null = null;
    kinds.forEach((kind, index) => {
      const second = index > 0;
      const dayId = second && dayOf.has(division.bracketDayId) ? division.bracketDayId : division.dayId;
      const rings = [...(second ? division.secondRings : division.rings)];
      const partPeople = second ? (division.secondPeople ?? Math.min(division.advanceCount, people)) : people;
      const estimate = estimatePart({
        kind,
        people: partPeople,
        poolSizes: second ? null : division.drawnPools,
        poolSize: division.poolSize,
        bracketType: division.bracketType,
        bronzeMatch: division.bronzeMatch,
        rings,
        lengthMs: division.lengthMs,
        restMs: division.restMs,
      });
      const own = second ? division.bracketStartTime : division.startTime;
      const ownAt = own ? at(dayId, own) : null;
      let start: number;
      if (second && dayId === division.dayId && previousEnd !== null) start = Math.max(previousEnd + STAGE_BREAK_MS, ownAt ?? 0);
      else start = ownAt ?? dayStart(dayId);
      const usedRings = kind === "roundRobin" || kind === "finalPool" ? rings.slice(0, 1) : rings;
      // Weeks ahead a finish is a guess, so it is said to the quarter hour
      // (rounded up): "09:30 to 12:00", never "09:30 to 11:53".
      const length = Math.ceil(estimate.durationMs / FINISH_STEP_MS) * FINISH_STEP_MS;
      parts.push({ kind, dayId, start, end: start + length, matches: estimate.matches, rings: usedRings, startSet: ownAt !== null || (second && dayId === division.dayId) });
      previousEnd = estimate.matches > 0 ? start + length : null;
    });
    // One item for each day the division is fought on.
    for (const dayId of [...new Set(parts.map((part) => part.dayId))]) {
      const own = parts.filter((part) => part.dayId === dayId);
      items.push({
        divisionId: division.id,
        name: division.name,
        dayId,
        parts: own,
        start: Math.min(...own.map((part) => part.start)),
        end: Math.max(...own.map((part) => part.end)),
        rings: [...new Set(own.flatMap((part) => part.rings))].sort((a, b) => a - b),
        matches: own.reduce((sum, part) => sum + part.matches, 0),
        people,
        peopleFrom: from,
        startSet: own[0].startSet,
        laterPart: own[0] !== parts[0],
      });
    }
  }

  const warnings: ScheduleWarning[] = [];
  const entrants = new Map(input.divisions.map((division) => [division.id, new Set(division.entrants)]));
  const out: ScheduleDay[] = days.map((day) => {
    const own = items.filter((item) => item.dayId === day.id).sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));
    // A division with nobody in it yet has no times to compare.
    const timed = own.filter((item) => item.matches > 0);
    for (let first = 0; first < timed.length; first++) {
      for (let second = first + 1; second < timed.length; second++) {
        const a = timed[first];
        const b = timed[second];
        const shared = a.rings.filter((ring) => b.rings.includes(ring));
        const both = [...(entrants.get(a.divisionId) ?? [])].filter((id) => entrants.get(b.divisionId)?.has(id)).length;
        // The times each part is on its rings, compared part by part.
        let ringClash: { start: number; end: number } | null = null;
        let peopleClash: { start: number; end: number } | null = null;
        for (const partA of a.parts) {
          for (const partB of b.parts) {
            const span = overlapOf(partA, partB);
            if (span.end <= span.start) continue;
            const ringsMet = partA.rings.some((ring) => partB.rings.includes(ring));
            if (ringsMet) ringClash = ringClash ? { start: Math.min(ringClash.start, span.start), end: Math.max(ringClash.end, span.end) } : span;
            if (both > 0) peopleClash = peopleClash ? { start: Math.min(peopleClash.start, span.start), end: Math.max(peopleClash.end, span.end) } : span;
          }
        }
        const people = both === 1 ? "1 person is in both" : `${both} people are in both`;
        if (ringClash) {
          const ringWords = shared.length === 1 ? `ring ${shared[0]}` : `rings ${and(shared.map(String))}`;
          warnings.push({
            dayId: day.id,
            kind: "ring",
            text: `${a.name} and ${b.name} both use ${ringWords} from about ${clock(ringClash.start)} to ${clock(ringClash.end)}${both > 0 ? `, and ${people}` : ""}. Give one of them other rings or a later start.`,
          });
        } else if (peopleClash) {
          warnings.push({
            dayId: day.id,
            kind: "people",
            text: `${a.name} and ${b.name} run at the same time, from about ${clock(peopleClash.start)} to ${clock(peopleClash.end)}, and ${people}. They will wait for each other, so both may run late.`,
          });
        }
      }
    }
    // Someone entered whose class falls while their division's part is
    // expected to run, counting the changeover either side.
    const said = new Set<string>();
    for (const item of timed) {
      const people = entrants.get(item.divisionId);
      for (const part of item.parts) {
        if (part.matches === 0) continue;
        for (const commitment of input.commitments ?? []) {
          const key = `${commitment.personId}|${commitment.sessionId}|${commitment.role}|${item.divisionId}`;
          if (said.has(key) || !people?.has(commitment.personId)) continue;
          if (!(commitment.start < part.end + CLASS_CHANGEOVER_MS && commitment.end > part.start - CLASS_CHANGEOVER_MS)) continue;
          said.add(key);
          const pooled = part.kind === "pools" || part.kind === "roundRobin";
          warnings.push({
            dayId: day.id,
            kind: "class",
            text: `${commitment.name} ${roleWords(commitment.role)} ${commitment.title} from ${clock(commitment.start)} to ${clock(commitment.end)}, while ${item.name}'s ${partName[part.kind]} ${part.kind === "pools" ? "are" : "is"} expected to run (about ${clock(part.start)} to ${clock(part.end)}). ${pooled ? "When the pool matches go on the rings, theirs are kept clear of the class where the plan allows." : "Their matches there are not moved by themselves: change the start, or ask the club to move the class."}`,
          });
        }
      }
    }
    const endsAt = timed.length > 0 ? Math.max(...timed.map((item) => item.end)) : null;
    const closes = day.hallCloses ? momentOf(day.date, day.hallCloses, zone) : null;
    if (endsAt !== null && closes !== null && endsAt > closes) {
      const late = timed.filter((item) => item.end > closes).map((item) => item.name);
      warnings.push({
        dayId: day.id,
        kind: "hall",
        text: `${day.name}: ${and(late)} ${late.length === 1 ? "is" : "are"} expected to end at about ${clock(endsAt)}, after the hall closes at ${clock(closes)}. Start earlier, use more rings or move a division to another day.`,
      });
    }
    return { ...day, items: own, endsAt };
  });
  return { days: out, warnings };
}

// The words for one item: "Longsword", or "Longsword bracket" for a
// bracket on a later day than its pools.
export function itemTitle(item: Pick<ScheduleItem, "name" | "parts" | "laterPart">): string {
  return item.laterPart ? `${item.name} ${partName[item.parts[0].kind]}` : item.name;
}

// "pools and bracket", "round robin", "bracket".
export function itemParts(item: Pick<ScheduleItem, "parts">): string {
  return and(item.parts.map((part) => partName[part.kind]));
}

// The schedule as plain text, to paste into a message or a post:
//
//   Saturday 14 June
//   09:30 Longsword, Rings 1 and 2, about 09:30 to 13:00
export function scheduleText(schedule: Schedule, eventName: string, clock: (at: number) => string): string {
  const lines: string[] = [`${eventName}: schedule`, "Times are a guess and may change. Final times are on the day."];
  for (const day of schedule.days) {
    if (!day.items.some((item) => item.matches > 0)) continue;
    lines.push("", dayDateText(day.date));
    for (const item of day.items) {
      // Nobody entered or expected yet: nothing to say about its times.
      if (item.matches === 0) continue;
      lines.push(`${clock(item.start)} ${itemTitle(item)}, ${ringsText(item.rings)}, about ${clock(item.start)} to ${clock(item.end)}`);
    }
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Each fighter's own times
// ---------------------------------------------------------------------------

export interface FighterSlot {
  personId: string;
  dayId: string;
  divisionId: string;
  division: string;
  // "Pool A", "Bracket", "Final pool", or a part not drawn yet: "Pools".
  label: string;
  rings: number[];
  start: number;
  end: number;
  // "planned": their own matches, from the day planner. "estimate": the
  // part is not drawn yet, so the division's tentative times. "ifThrough":
  // the bracket or final pool, which they fight only if they go through.
  // "notInDraw": the draw was made without them (they had not checked in),
  // so they have no times in the division.
  how: "planned" | "estimate" | "ifThrough" | "notInDraw";
}

// "Longsword: Pool A about 10:30 to 11:15, Ring 2", "Longsword: pools
// about 09:30 to 11:00, Rings 1 and 2 (not drawn yet)", "Longsword: bracket
// from about 13:00 if they go through, Ring 1", "Sabre: not in the draw".
export function fighterSlotText(slot: FighterSlot, clock: (at: number) => string): string {
  if (slot.how === "notInDraw") return `${slot.division}: not in the draw`;
  const label = /^Pool [A-Z]/.test(slot.label) ? slot.label : slot.label.toLowerCase();
  if (slot.how === "ifThrough") return `${slot.division}: ${label} from about ${clock(slot.start)} if they go through, ${ringsText(slot.rings)}`;
  const tail = slot.how === "estimate" ? " (not drawn yet)" : "";
  return `${slot.division}: ${label} about ${clock(slot.start)} to ${clock(slot.end)}, ${ringsText(slot.rings)}${tail}`;
}

// The group a planned match belongs to for a fighter's times: its pool,
// the bracket, or the final pool.
export function slotLabel(stage: string | null): string {
  if (!stage) return "Matches";
  if (/^Pool [A-Z]+/.test(stage)) return stage.replace(/ tie-break$/, "");
  if (/^Final pool/.test(stage)) return "Final pool";
  return "Bracket";
}

// A person's planned matches gathered into one slot for each day, division
// and pool (or bracket): from the first match's start to the last one's
// end, on the rings they are on.
export function slotsFromMatches(
  matches: readonly { personIds: readonly (string | null)[]; dayId: string; divisionId: string; division: string; stage: string | null; ringNumber: number; start: number | null; end: number | null }[],
): FighterSlot[] {
  const slots = new Map<string, FighterSlot>();
  for (const match of matches) {
    if (match.start === null || match.end === null) continue;
    const label = slotLabel(match.stage);
    for (const personId of match.personIds) {
      if (!personId) continue;
      const key = `${personId}|${match.dayId}|${match.divisionId}|${label}`;
      const slot = slots.get(key);
      if (!slot) {
        slots.set(key, { personId, dayId: match.dayId, divisionId: match.divisionId, division: match.division, label, rings: [match.ringNumber], start: match.start, end: match.end, how: "planned" });
      } else {
        slot.start = Math.min(slot.start, match.start);
        slot.end = Math.max(slot.end, match.end);
        if (!slot.rings.includes(match.ringNumber)) slot.rings = [...slot.rings, match.ringNumber].sort((a, b) => a - b);
      }
    }
  }
  return [...slots.values()].sort((a, b) => a.start - b.start);
}

export interface FighterSheetPerson {
  id: string;
  name: string;
  club: string;
}

// People in alphabetical order, or by club (then name), each with their
// slots soonest first. A club group's name is "No club" for people with
// none.
export function fighterSheet(
  people: readonly FighterSheetPerson[],
  slots: readonly FighterSlot[],
  by: "name" | "club",
): { club: string | null; people: (FighterSheetPerson & { slots: FighterSlot[] })[] }[] {
  const withSlots = people
    .map((person) => ({ ...person, slots: slots.filter((slot) => slot.personId === person.id).sort((a, b) => a.start - b.start) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (by === "name") return [{ club: null, people: withSlots }];
  const clubs = new Map<string, typeof withSlots>();
  for (const person of withSlots) {
    const club = person.club.trim() || "No club";
    clubs.set(club, [...(clubs.get(club) ?? []), person]);
  }
  return [...clubs.entries()]
    .sort(([a], [b]) => (a === "No club" ? 1 : b === "No club" ? -1 : a.localeCompare(b)))
    .map(([club, list]) => ({ club, people: list }));
}

// ---------------------------------------------------------------------------
// Rough times for the public, on the day
// ---------------------------------------------------------------------------

export const PUBLIC_STEP_MS = 5 * MINUTE_MS;

// A planned start rounded down to five minutes, so people are early rather
// than late.
export function publicMoment(at: number): number {
  return Math.floor(at / PUBLIC_STEP_MS) * PUBLIC_STEP_MS;
}

// What the live page always says beside a time.
export const PUBLIC_TIMES_NOTE = "Times are a guess and can run early. Be at the ring 30 minutes before.";
