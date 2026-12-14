// The schedule on the desk: the tentative timetable of each division (made
// weeks ahead, from who is entered or the number expected), saving a
// division's place in it, and each fighter's own times once the pools are
// drawn (from the day planner). The plain sums are in src/lib/schedule.ts.
import { clockAt, dateText, dayName, divisionDays, isTime, readRings, ringsOfDay, writeRings } from "@/lib/event-days";
import { matchLength } from "@/lib/planner";
import {
  buildSchedule,
  fighterSheet,
  fighterSlotText,
  partsOf,
  STAGE_BREAK_MS,
  scheduleText,
  slotLabel,
  slotsFromMatches,
  type FighterSlot,
  type PartKind,
  type Schedule,
  type ScheduleDivisionInput,
} from "@/lib/schedule";
import { formatLabel, formatOf } from "@/lib/tournament/formats";
import { getTournament } from "./auth";
import type { Db } from "./db";
import { loadDayContext, setDivisionDay } from "./days";
import { MATCH_MINUTES } from "./divisions";
import { tidyTime } from "@/lib/time-text";
import { HttpError } from "./http";
import { REAL_DIVISION, REAL_MATCH, REAL_PERSON } from "./rehearsal-filter";
import { loadPlanner } from "./planner";
import { loadCommitments } from "./website-link/commitments";

// The most people the organiser can say they expect in one division.
export const EXPECTED_MAX = 999;

export interface ScheduleDivisionRow {
  id: string;
  name: string;
  // "Pools, then elimination".
  format: string;
  dayId: string;
  bracketDayId: string;
  startTime: string;
  bracketStartTime: string;
  // The rings chosen for it, or empty for every ring of its day.
  rings: number[];
  expected: number | null;
  entered: number;
  matchMinutes: number;
  // How long a match is planned to take, learned from its finished ones.
  lengthMs: number;
  finished: number;
  // What comes after the pools, in words, or null.
  second: "bracket" | "final pool" | null;
  // Whether its bracket can be on a later day than its pools.
  splits: boolean;
  // Its pools are drawn: they keep the rings they were drawn on.
  drawn: boolean;
}

export interface ScheduleData {
  serverNow: number;
  tournamentName: string;
  ringCount: number;
  restSeconds: number;
  zone: string;
  // Clock times on the 24-hour clock, not the 12-hour clock.
  hour24: boolean;
  days: { id: string; name: string; date: string; dateText: string; rings: number[]; hallCloses: string }[];
  divisions: ScheduleDivisionRow[];
  schedule: Schedule;
  // The schedule as plain text, to paste.
  text: string;
}

export async function loadSchedule(db: Db, now = Date.now()): Promise<ScheduleData> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const [context, events, finished, commitments] = await Promise.all([
    loadDayContext(db, now),
    db.event.findMany({
      where: { tournamentId: tournament.id, ...REAL_DIVISION },
      orderBy: { createdAt: "asc" },
      include: {
        entries: { where: { status: "entered" }, select: { personId: true, bracketSeed: true } },
        pools: { select: { ringNumber: true, _count: { select: { entries: { where: { status: "entered" } } } } } },
      },
    }),
    db.match.findMany({ where: { status: "finished", startedAt: { not: null }, finishedAt: { not: null }, ...REAL_MATCH }, select: { eventId: true, startedAt: true, finishedAt: true } }),
    loadCommitments(db),
  ]);
  const { days, zone, hour24 } = context;
  const clock = (at: number) => clockAt(at, zone, hour24);
  const ringsOf = (dayId: string) => ringsOfDay(days.find((day) => day.id === dayId), tournament.ringCount);
  const restMs = tournament.restSeconds * 1000;

  const rows: ScheduleDivisionRow[] = [];
  const inputs: ScheduleDivisionInput[] = [];
  for (const event of events) {
    const format = formatOf(event.format);
    const own = divisionDays(event, days);
    const done = finished.filter((match) => match.eventId === event.id).map((match) => ({ startedAt: match.startedAt?.getTime() ?? 0, finishedAt: match.finishedAt?.getTime() ?? 0 }));
    const lengthMs = matchLength(event.matchMinutes, done);
    const chosen = readRings(event.scheduleRings).filter((number) => number <= tournament.ringCount);
    const kinds = partsOf(format);
    const pooled = kinds[0] !== "bracket";
    const drawn = pooled && event.pools.length > 0;
    const advanced = event.entries.filter((entry) => entry.bracketSeed !== null).length;
    const secondKind: PartKind | undefined = kinds[1];
    // A part keeps the rings it was drawn on. Otherwise the rings chosen, or
    // every ring of its day.
    const madeBracketRings = readRings(event.bracketRings).filter((number) => number <= tournament.ringCount);
    const bracketMadeRings = advanced > 0 ? (madeBracketRings.length > 0 ? madeBracketRings : event.bracketRing ? [event.bracketRing] : null) : null;
    const firstRings = drawn
      ? [...new Set(event.pools.map((pool) => pool.ringNumber))].sort((a, b) => a - b)
      : !pooled && bracketMadeRings
        ? bracketMadeRings
        : chosen.length > 0
          ? chosen
          : ringsOf(own.dayId);
    const secondRings = bracketMadeRings ?? (chosen.length > 0 ? chosen : ringsOf(own.bracketDayId));
    rows.push({
      id: event.id,
      name: event.name,
      format: formatLabel(event.format, event.bracketType),
      dayId: own.dayId,
      bracketDayId: own.bracketDayId,
      startTime: event.startTime,
      bracketStartTime: event.bracketStartTime,
      rings: chosen,
      expected: event.expectedEntrants,
      entered: event.entries.length,
      matchMinutes: event.matchMinutes,
      lengthMs,
      finished: done.length,
      second: secondKind === "bracket" ? "bracket" : secondKind === "finalPool" ? "final pool" : null,
      splits: format === "poolsThenElimination",
      drawn,
    });
    inputs.push({
      id: event.id,
      name: event.name,
      format,
      bracketType: event.bracketType === "double" ? "double" : "single",
      bronzeMatch: event.bronzeMatch,
      advanceCount: event.advanceCount,
      poolSize: event.poolSize,
      entered: event.entries.length,
      expected: event.expectedEntrants,
      entrants: event.entries.map((entry) => entry.personId),
      lengthMs,
      restMs,
      dayId: own.dayId,
      bracketDayId: own.bracketDayId,
      startTime: event.startTime,
      bracketStartTime: event.bracketStartTime,
      rings: firstRings,
      secondRings,
      drawnPools: drawn ? event.pools.map((pool) => pool._count.entries) : null,
      secondPeople: kinds.length > 1 && advanced > 0 ? advanced : null,
    });
  }

  const scheduleDays = days.map((day) => ({ id: day.id, date: day.date, name: dayName(day, days), hallCloses: day.hallCloses }));
  const schedule = buildSchedule({ days: scheduleDays, divisions: inputs, zone, clock, commitments });
  return {
    serverNow: now,
    tournamentName: tournament.name,
    ringCount: tournament.ringCount,
    restSeconds: tournament.restSeconds,
    zone,
    hour24,
    days: days.map((day) => ({ id: day.id, name: dayName(day, days), date: day.date, dateText: dateText(day.date), rings: ringsOfDay(day, tournament.ringCount), hallCloses: day.hallCloses })),
    divisions: rows,
    schedule,
    text: scheduleText(schedule, tournament.name, clock),
  };
}

export interface DivisionScheduleInput {
  dayId?: string;
  startTime?: string;
  bracketDayId?: string | null;
  bracketStartTime?: string;
  rings?: number[];
  expected?: number | null;
  matchMinutes?: number;
}

// Saves a division's place in the schedule: its day and start (as on
// Divisions), its rings, its bracket's own start, the number of people
// expected and its usual match length.
export async function saveDivisionSchedule(db: Db, eventId: string, input: DivisionScheduleInput, now = Date.now()): Promise<string> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event) throw new HttpError(404, "That division no longer exists.");
  const data: { scheduleRings?: string; bracketStartTime?: string; expectedEntrants?: number | null; matchMinutes?: number } = {};
  if (input.bracketStartTime !== undefined) {
    const time = tidyTime(input.bracketStartTime);
    if (time !== "" && !isTime(time)) throw new HttpError(400, "Write the bracket's start as hours and minutes, such as 1:00 pm or 13:00.");
    data.bracketStartTime = time;
  }
  if (input.rings !== undefined) {
    if (input.rings.some((number) => !Number.isInteger(number) || number < 1 || number > tournament.ringCount)) {
      throw new HttpError(400, `Choose rings from 1 to ${tournament.ringCount}.`);
    }
    data.scheduleRings = writeRings(input.rings);
  }
  if (input.expected !== undefined) {
    if (input.expected !== null && (!Number.isInteger(input.expected) || input.expected < 1 || input.expected > EXPECTED_MAX)) {
      throw new HttpError(400, `Enter a whole number of people from 1 to ${EXPECTED_MAX}, or leave it empty.`);
    }
    data.expectedEntrants = input.expected;
  }
  if (input.matchMinutes !== undefined) {
    if (!Number.isInteger(input.matchMinutes) || input.matchMinutes < MATCH_MINUTES.min || input.matchMinutes > MATCH_MINUTES.max) {
      throw new HttpError(400, `Enter from ${MATCH_MINUTES.min} to ${MATCH_MINUTES.max} minutes a match.`);
    }
    data.matchMinutes = input.matchMinutes;
  }
  if (input.dayId !== undefined || input.startTime !== undefined || input.bracketDayId !== undefined) {
    await setDivisionDay(db, eventId, { dayId: input.dayId, startTime: input.startTime, bracketDayId: input.bracketDayId }, now);
  }
  if (Object.keys(data).length > 0) await db.event.update({ where: { id: eventId }, data });
  return `${event.name}: the schedule is saved.`;
}

// ---------------------------------------------------------------------------
// Each fighter's own times
// ---------------------------------------------------------------------------

export interface FighterScheduleData {
  serverNow: number;
  tournamentName: string;
  multi: boolean;
  // Everyone entered, alphabetical, with a line for each pool, bracket or
  // part not drawn yet, soonest first.
  people: { id: string; name: string; club: string; lines: string[] }[];
  // The same people by club, then name.
  clubs: { club: string; people: { id: string; name: string; club: string; lines: string[] }[] }[];
}

const partLabel: Record<PartKind, string> = { pools: "Pools", roundRobin: "Round robin", bracket: "Bracket", finalPool: "Final pool" };

export async function loadFighterSchedule(db: Db, now = Date.now()): Promise<FighterScheduleData> {
  const tentative = await loadSchedule(db, now);
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const [people, events] = await Promise.all([
    db.person.findMany({ where: { tournamentId: tournament.id, ...REAL_PERSON, entries: { some: { status: "entered" } } }, include: { entries: { where: { status: "entered" }, select: { eventId: true, poolId: true, bracketSeed: true } } } }),
    db.event.findMany({ where: { tournamentId: tournament.id, ...REAL_DIVISION }, select: { id: true, name: true, advancedAt: true, _count: { select: { pools: true } } } }),
  ]);
  const clock = (at: number) => clockAt(at, tentative.zone, tentative.hour24);
  const multi = tentative.days.length > 1;

  // Each day's plan, from the day planner, for the matches that exist.
  const planned: Parameters<typeof slotsFromMatches>[0][number][] = [];
  for (const day of tentative.schedule.days) {
    if (day.items.length === 0) continue;
    const plan = await loadPlanner(db, now, day.id);
    for (const ring of plan.rings) {
      for (const match of ring.matches) {
        planned.push({ personIds: [match.red.id, match.blue.id], dayId: day.id, divisionId: match.divisionId, division: match.division, stage: match.stage, ringNumber: ring.number, start: match.start, end: match.end });
      }
    }
  }
  const slots: FighterSlot[] = slotsFromMatches(planned);
  // When each division's pools are planned to end, from the day planner.
  const poolsEndOf = new Map<string, number>();
  for (const match of planned) {
    if (match.end === null || !match.stage || slotLabel(match.stage) === "Bracket" || slotLabel(match.stage) === "Final pool") continue;
    poolsEndOf.set(match.divisionId, Math.max(poolsEndOf.get(match.divisionId) ?? 0, match.end));
  }

  // A part not drawn yet, from the tentative schedule: everyone entered is
  // in the first part, and in the bracket or final pool if they go through.
  const parts = tentative.schedule.days.flatMap((day) => day.items.flatMap((item) => item.parts.map((part) => ({ ...part, divisionId: item.divisionId, division: item.name }))));
  for (const person of people) {
    for (const entry of person.entries) {
      const event = events.find((item) => item.id === entry.eventId);
      if (!event) continue;
      const own = parts.filter((part) => part.divisionId === event.id);
      const hasPlanned = slots.some((slot) => slot.personId === person.id && slot.divisionId === event.id);
      const [first, second] = own;
      const firstMade = first?.kind === "bracket" ? event.advancedAt !== null || entry.bracketSeed !== null : event._count.pools > 0;
      // The draw was made without them (they were not checked in): no
      // times in this division, rather than a bracket they cannot reach.
      const inDraw = first?.kind === "bracket" ? entry.bracketSeed !== null : entry.poolId !== null;
      if (first && firstMade && !inDraw && !hasPlanned) {
        slots.push({ personId: person.id, dayId: first.dayId, divisionId: event.id, division: event.name, label: partLabel[first.kind], rings: [], start: first.start, end: first.start, how: "notInDraw" });
        continue;
      }
      if (first && !firstMade && !hasPlanned) {
        slots.push({ personId: person.id, dayId: first.dayId, divisionId: event.id, division: event.name, label: partLabel[first.kind], rings: first.rings, start: first.start, end: first.end, how: "estimate" });
      }
      if (second && event.advancedAt === null) {
        // Not before the pools are planned to end on the day planner.
        const poolsEnd = poolsEndOf.get(event.id);
        const start = poolsEnd !== undefined && second.dayId === first?.dayId ? Math.max(second.start, poolsEnd + STAGE_BREAK_MS) : second.start;
        slots.push({ personId: person.id, dayId: second.dayId, divisionId: event.id, division: event.name, label: partLabel[second.kind], rings: second.rings, start, end: Math.max(start, second.end), how: "ifThrough" });
      }
    }
  }

  const dayNames = new Map(tentative.days.map((day) => [day.id, day.name]));
  const lines = (list: FighterSlot[]) => list.map((slot) => `${multi ? `${dayNames.get(slot.dayId) ?? ""}: ` : ""}${fighterSlotText(slot, clock)}`);
  const sheetPeople = people.map((person) => ({ id: person.id, name: person.name, club: person.club }));
  const byName = fighterSheet(sheetPeople, slots, "name")[0]?.people ?? [];
  const byClub = fighterSheet(sheetPeople, slots, "club");
  return {
    serverNow: now,
    tournamentName: tournament.name,
    multi,
    people: byName.map((person) => ({ id: person.id, name: person.name, club: person.club, lines: lines(person.slots) })),
    clubs: byClub.map((group) => ({ club: group.club ?? "", people: group.people.map((person) => ({ id: person.id, name: person.name, club: person.club, lines: lines(person.slots) })) })),
  };
}
