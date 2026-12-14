// The event's days in the data file: reading them, the running day, and
// the organiser's changes (add, rename, re-date, rings in use, hall hours,
// remove, and which day is running). The plain rules are in
// src/lib/event-days.ts.
//
// An event saved by an earlier version has no days. It is given one, dated
// the day of its first match (or today), when the app starts (ensureFirstDay)
// and, until then, is read as having that one day.
import {
  FIRST_DAY_ID,
  MAX_DAYS,
  addDays,
  clockText,
  currentDayOf,
  dayName,
  divisionDays,
  eventZone,
  isBracketDayStage,
  isDate,
  isTime,
  localDate,
  matchDayId,
  readRings,
  sortDays,
  writeRings,
  type CurrentDay,
  type EventClock,
  type EventDay,
} from "@/lib/event-days";
import type { Db, DbOrTx } from "./db";
import { tidyTime } from "@/lib/time-text";
import { HttpError } from "./http";
import { REAL_MATCH } from "./rehearsal-filter";

const TOURNAMENT_ID = "main";

export const DAY_LABEL_MAX = 40;

type DayRow = { id: string; date: string; label: string; rings: string; hallCloses: string };

// The event's time zone (see eventZone): the one saved with it, or the
// server's own for an event from an earlier version.
export async function loadEventZone(db: DbOrTx): Promise<string> {
  const tournament = await db.tournament.findUnique({ where: { id: TOURNAMENT_ID }, select: { timeZone: true } });
  return eventZone(tournament?.timeZone);
}

// How the event writes clock times: its time zone, and the 12-hour or the
// 24-hour clock (see EventClock in src/lib/event-days.ts).
export async function loadEventClock(db: DbOrTx): Promise<EventClock> {
  const tournament = await db.tournament.findUnique({ where: { id: TOURNAMENT_ID }, select: { timeZone: true, hour24: true } });
  return { zone: eventZone(tournament?.timeZone), hour24: tournament?.hour24 ?? false };
}

function dayOf(row: DayRow): EventDay {
  return { id: row.id, date: row.date, label: row.label, rings: readRings(row.rings), hallCloses: row.hallCloses };
}

// The date an event from an earlier version is given for its one day: the
// day its first match started or finished, or today.
async function firstDayDate(db: DbOrTx, now: number): Promise<string> {
  const first = await db.match.findFirst({
    where: { OR: [{ startedAt: { not: null } }, { finishedAt: { not: null } }], ...REAL_MATCH },
    orderBy: [{ startedAt: "asc" }],
    select: { startedAt: true, finishedAt: true },
  });
  const at = first?.startedAt ?? first?.finishedAt ?? null;
  return localDate(at ? at.getTime() : now, await loadEventZone(db));
}

// The event's days in date order. With none saved (an event from an
// earlier version not yet given its day), the one day it would be given.
export async function loadDays(db: DbOrTx, now = Date.now()): Promise<EventDay[]> {
  const rows = await db.eventDay.findMany({ where: { tournamentId: TOURNAMENT_ID } });
  if (rows.length > 0) return sortDays(rows.map(dayOf));
  return [{ id: FIRST_DAY_ID, date: await firstDayDate(db, now), label: "", rings: [], hallCloses: "" }];
}

// Saves the first day of an event that has none. Called when the app
// starts and before any change to the days. Does nothing before the event
// is set up, or once it has days.
export async function ensureFirstDay(db: DbOrTx, now = Date.now()): Promise<void> {
  const tournament = await db.tournament.findUnique({ where: { id: TOURNAMENT_ID } });
  if (!tournament) return;
  if ((await db.eventDay.count({ where: { tournamentId: TOURNAMENT_ID } })) > 0) return;
  await db.eventDay.create({ data: { id: FIRST_DAY_ID, tournamentId: TOURNAMENT_ID, date: await firstDayDate(db, now) } });
}

// The days set up with a new event: the first on "date", the rest on the
// days after it.
export async function createDays(tx: DbOrTx, date: string, count: number): Promise<void> {
  if (!isDate(date)) throw new HttpError(400, "Choose the date of the first day.");
  if (!Number.isInteger(count) || count < 1 || count > MAX_DAYS) throw new HttpError(400, `An event can have from 1 to ${MAX_DAYS} days.`);
  for (let index = 0; index < count; index++) {
    await tx.eventDay.create({ data: { id: index === 0 ? FIRST_DAY_ID : `day-${index + 1}`, tournamentId: TOURNAMENT_ID, date: addDays(date, index) } });
  }
}

export interface DayContext {
  days: EventDay[];
  current: CurrentDay;
  // Today's date in the event's time zone.
  today: string;
  // The event's time zone (see eventZone).
  zone: string;
  // Clock times on the 24-hour clock, not the 12-hour clock.
  hour24: boolean;
}

// The days and the one running now.
export async function loadDayContext(db: DbOrTx, now = Date.now()): Promise<DayContext> {
  const [days, tournament] = await Promise.all([
    loadDays(db, now),
    db.tournament.findUnique({ where: { id: TOURNAMENT_ID }, select: { currentDayId: true, currentDayOn: true, timeZone: true, hour24: true } }),
  ]);
  const zone = eventZone(tournament?.timeZone);
  const today = localDate(now, zone);
  return { days, today, zone, hour24: tournament?.hour24 ?? false, current: currentDayOf(days, today, tournament ? { dayId: tournament.currentDayId, on: tournament.currentDayOn } : null) };
}

// The day a match is fought on.
export function dayOfMatch(match: { stage: string | null; event: { dayId: string | null; bracketDayId: string | null } }, days: readonly EventDay[]): string {
  return matchDayId(match.stage, divisionDays(match.event, days));
}

// ---------------------------------------------------------------------------
// The organiser's changes
// ---------------------------------------------------------------------------

function tidyLabel(label: string): string {
  const tidy = label.replace(/\s+/g, " ").trim();
  if (tidy.length > DAY_LABEL_MAX) throw new HttpError(400, `Keep the day's name to ${DAY_LABEL_MAX} letters or fewer.`);
  return tidy;
}

// Whether anything has been played on a day: a match of it that started or
// finished. The rehearsal does not count.
async function playedOn(tx: DbOrTx, dayId: string, days: readonly EventDay[]): Promise<boolean> {
  const matches = await tx.match.findMany({
    where: { OR: [{ startedAt: { not: null } }, { status: "finished" }], ...REAL_MATCH },
    select: { stage: true, event: { select: { dayId: true, bracketDayId: true } } },
  });
  return matches.some((match) => dayOfMatch(match, days) === dayId);
}

// Every division with no day, or a day that is gone, is put on the first
// day by id, so that adding an earlier day never moves it.
async function pinDivisions(tx: DbOrTx, days: readonly EventDay[]): Promise<void> {
  const first = sortDays(days)[0]?.id ?? FIRST_DAY_ID;
  const ids = days.map((day) => day.id);
  await tx.event.updateMany({ where: { tournamentId: TOURNAMENT_ID, OR: [{ dayId: null }, { dayId: { notIn: ids } }] }, data: { dayId: first } });
  await tx.event.updateMany({ where: { tournamentId: TOURNAMENT_ID, bracketDayId: { notIn: ids } }, data: { bracketDayId: null } });
}

export async function addDay(db: Db, input: { date?: string; label?: string }, now = Date.now()): Promise<string> {
  return db.$transaction(async (tx) => {
    await ensureFirstDay(tx, now);
    const days = await loadDays(tx, now);
    if (days.length >= MAX_DAYS) throw new HttpError(409, `An event can have at most ${MAX_DAYS} days.`);
    const sorted = sortDays(days);
    const date = input.date ?? addDays(sorted[sorted.length - 1].date, 1);
    if (!isDate(date)) throw new HttpError(400, "Choose a date for the day.");
    if (days.some((day) => day.date === date)) throw new HttpError(409, "The event already has a day on that date.");
    await pinDivisions(tx, days);
    const row = await tx.eventDay.create({ data: { tournamentId: TOURNAMENT_ID, date, label: tidyLabel(input.label ?? "") } });
    const all = await loadDays(tx, now);
    return `${dayName(dayOf(row), all)} added. Put divisions on it from Divisions.`;
  });
}

export async function updateDay(
  db: Db,
  dayId: string,
  input: { date?: string; label?: string; rings?: number[]; hallCloses?: string },
  now = Date.now(),
): Promise<string> {
  return db.$transaction(async (tx) => {
    await ensureFirstDay(tx, now);
    const days = await loadDays(tx, now);
    const day = days.find((item) => item.id === dayId);
    if (!day) throw new HttpError(404, "That day is no longer in the event.");
    const tournament = await tx.tournament.findUniqueOrThrow({ where: { id: TOURNAMENT_ID } });
    const data: { date?: string; label?: string; rings?: string; hallCloses?: string } = {};
    if (input.label !== undefined) data.label = tidyLabel(input.label);
    if (input.date !== undefined && input.date !== day.date) {
      if (!isDate(input.date)) throw new HttpError(400, "Choose a date for the day.");
      if (days.some((item) => item.id !== dayId && item.date === input.date)) throw new HttpError(409, "The event already has a day on that date.");
      if (await playedOn(tx, dayId, days)) throw new HttpError(409, "Matches have been fought on this day, so its date stays as it is.");
      // Keep every division where it is, whatever order the days end up in.
      await pinDivisions(tx, days);
      data.date = input.date;
    }
    if (input.rings !== undefined) {
      const rings = input.rings.filter((number) => Number.isInteger(number) && number >= 1 && number <= tournament.ringCount);
      if (input.rings.length > 0 && rings.length === 0) throw new HttpError(400, "Choose at least one ring for the day.");
      data.rings = rings.length === tournament.ringCount ? "" : writeRings(rings);
    }
    if (input.hallCloses !== undefined) {
      const time = tidyTime(input.hallCloses);
      if (time !== "" && !isTime(time)) throw new HttpError(400, "Write the time the hall closes as hours and minutes, such as 6:30 pm or 18:30.");
      data.hallCloses = time;
    }
    await tx.eventDay.update({ where: { id: dayId }, data });
    const all = await loadDays(tx, now);
    const saved = all.find((item) => item.id === dayId) as EventDay;
    return `${dayName(saved, all)} saved.`;
  });
}

// Removes a day nothing has been played on. Its divisions move to the
// first remaining day. The first day made is kept: it holds the check-ins
// kept on each person.
export async function removeDay(db: Db, dayId: string, now = Date.now()): Promise<string> {
  return db.$transaction(async (tx) => {
    await ensureFirstDay(tx, now);
    const days = await loadDays(tx, now);
    const day = days.find((item) => item.id === dayId);
    if (!day) return "That day was already removed.";
    if (days.length === 1) throw new HttpError(409, "An event needs at least one day.");
    if (dayId === FIRST_DAY_ID) throw new HttpError(409, "This is the day the event was set up with, so it stays. Change its date or name instead, or remove another day.");
    if (await playedOn(tx, dayId, days)) throw new HttpError(409, "Matches have been fought on this day, so it cannot be removed.");
    const name = dayName(day, days);
    await pinDivisions(tx, days);
    const rest = sortDays(days.filter((item) => item.id !== dayId));
    await tx.event.updateMany({ where: { dayId }, data: { dayId: rest[0].id } });
    await tx.event.updateMany({ where: { bracketDayId: dayId }, data: { bracketDayId: null } });
    await tx.dayCheckIn.deleteMany({ where: { dayId } });
    await tx.tournament.updateMany({ where: { id: TOURNAMENT_ID, currentDayId: dayId }, data: { currentDayId: null, currentDayOn: "" } });
    await tx.eventDay.delete({ where: { id: dayId } });
    return `${name} removed. Its divisions are now on ${dayName(rest[0], rest)}.`;
  });
}

// The organiser says which day is running today. Kept with today's date,
// so it holds for the rest of the calendar day (and past midnight, until
// they choose again or the next day's date comes round).
export async function setCurrentDay(db: Db, dayId: string, now = Date.now()): Promise<string> {
  await ensureFirstDay(db, now);
  const days = await loadDays(db, now);
  const day = days.find((item) => item.id === dayId);
  if (!day) throw new HttpError(404, "That day is no longer in the event.");
  await db.tournament.update({ where: { id: TOURNAMENT_ID }, data: { currentDayId: dayId, currentDayOn: localDate(now, await loadEventZone(db)) } });
  return `${dayName(day, days)} is running now. The rings offer its matches only.`;
}

// Which day a division is fought on, its planned start and its bracket's
// day.
export async function setDivisionDay(
  db: Db,
  eventId: string,
  input: { dayId?: string; startTime?: string; bracketDayId?: string | null },
  now = Date.now(),
): Promise<string> {
  return db.$transaction(async (tx) => {
    await ensureFirstDay(tx, now);
    const days = await loadDays(tx, now);
    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event) throw new HttpError(404, "That division no longer exists.");
    const before = divisionDays(event, days);
    const data: { dayId?: string; startTime?: string; bracketDayId?: string | null } = {};
    if (input.dayId !== undefined) {
      if (!days.some((day) => day.id === input.dayId)) throw new HttpError(400, "Choose one of the event's days.");
      data.dayId = input.dayId;
    }
    if (input.bracketDayId !== undefined) {
      if (input.bracketDayId !== null && !days.some((day) => day.id === input.bracketDayId)) throw new HttpError(400, "Choose one of the event's days.");
      if (input.bracketDayId !== null && event.format !== "poolsThenElimination") throw new HttpError(400, `${event.name} has no pools before its bracket, so it is fought on one day.`);
      data.bracketDayId = input.bracketDayId;
    }
    if (input.startTime !== undefined) {
      const time = tidyTime(input.startTime);
      if (time !== "" && !isTime(time)) throw new HttpError(400, "Write the start time as hours and minutes, such as 9:30 am or 14:00.");
      data.startTime = time;
    }
    const after = divisionDays({ dayId: data.dayId ?? event.dayId, bracketDayId: data.bracketDayId !== undefined ? data.bracketDayId : event.bracketDayId }, days);
    const sorted = sortDays(days);
    const place = (id: string) => sorted.findIndex((day) => day.id === id);
    const askedBracket = data.bracketDayId !== undefined ? data.bracketDayId : event.bracketDayId;
    if (askedBracket && place(askedBracket) < place(after.dayId)) throw new HttpError(400, "The bracket cannot be on a day before the pools.");
    // A day is only changed while nothing of the division has been fought on
    // either the old day or the new one for that part.
    if (after.dayId !== before.dayId || after.bracketDayId !== before.bracketDayId) {
      const fought = await tx.match.findMany({ where: { eventId, OR: [{ startedAt: { not: null } }, { status: "finished" }] }, select: { stage: true } });
      const bracketFought = fought.some((match) => isBracketDayStage(match.stage));
      const poolsFought = fought.some((match) => !isBracketDayStage(match.stage));
      if (after.dayId !== before.dayId && poolsFought) throw new HttpError(409, `${event.name} has matches fought on ${dayName(sorted[place(before.dayId)], sorted)}, so it stays on that day.`);
      if (after.bracketDayId !== before.bracketDayId && bracketFought) throw new HttpError(409, `${event.name}'s bracket has started, so it stays on ${dayName(sorted[place(before.bracketDayId)], sorted)}.`);
    }
    // The bracket's own day is only kept when it is a later day.
    if (data.bracketDayId !== undefined || data.dayId !== undefined) data.bracketDayId = after.bracketDayId === after.dayId ? null : after.bracketDayId;
    await tx.event.update({ where: { id: eventId }, data });
    const day = sorted[place(after.dayId)];
    const bracket = after.bracketDayId !== after.dayId ? `, bracket on ${dayName(sorted[place(after.bracketDayId)], sorted)}` : "";
    const hour24 = (await tx.tournament.findUnique({ where: { id: TOURNAMENT_ID }, select: { hour24: true } }))?.hour24 ?? false;
    const time = (data.startTime ?? event.startTime) ? ` from ${clockText(data.startTime ?? event.startTime, hour24)}` : "";
    return `${event.name}: ${dayName(day, sorted)}${time}${bracket}.`;
  });
}

// The "check gear again each day" switch.
export async function setGearEachDay(db: Db, on: boolean): Promise<string> {
  await db.tournament.update({ where: { id: TOURNAMENT_ID }, data: { gearEachDay: on } });
  return on ? "Gear is checked again on each day a person fights." : "A gear check passed on one day counts on the next.";
}
