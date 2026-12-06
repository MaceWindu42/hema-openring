// The days of an event: which day is running today, which day each
// division and each match belongs to, and how a day is named on a screen.
//
// A one-day event has one day and none of this shows. A big event has
// three or four, each with its own divisions, check-in and rings.
//
// Dates are plain calendar dates ("2026-11-21") in the event's time zone
// (the hall's time, kept on the event: see eventZone), so "today" and the
// clock times shown are the hall's even when the server runs on UTC.
//
// No server-only imports: used by pages in the browser as well.

// The day made first, which holds the check-ins kept on each person (see
// prisma/schema.prisma). It is never removed.
export const FIRST_DAY_ID = "day-1";

// The most days an event can have.
export const MAX_DAYS = 7;

export interface EventDay {
  id: string;
  // "2026-11-21".
  date: string;
  // The organiser's own name for it ("Saturday"), or empty.
  label: string;
  // The rings in use that day. Empty means every ring.
  rings: number[];
  // When the hall closes, as "18:30", or empty.
  hallCloses: string;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

// ---------------------------------------------------------------------------
// The event's time zone
// ---------------------------------------------------------------------------

// Whether a name is a time zone this computer knows ("Europe/London").
export function isTimeZone(zone: string): boolean {
  if (!zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

// This computer's own time zone.
export function ownTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

// The zone an event's times are worked out in: the one the organiser set
// (from the browser the event was set up on), or, for an event from an
// earlier version with none, "fallback" (the server's own zone).
export function eventZone(saved: string | null | undefined, fallback: string = ownTimeZone()): string {
  return saved && isTimeZone(saved) ? saved : fallback;
}

// The zone a page shows clock times in when it is not told one, and whether
// it writes them on the 24-hour clock: set once by the desk's frame (see
// src/components/EventClock.tsx) from the server, so the server's first
// drawing and the browser's agree. Undefined: this device's own zone.
// Not set: the 12-hour clock, the event setting's default.
let shownZone: string | undefined;
let shownHour24 = false;

export function setShownTimeZone(zone: string | undefined): void {
  shownZone = zone && isTimeZone(zone) ? zone : undefined;
}

export function shownTimeZone(): string | undefined {
  return shownZone;
}

export function setShownHour24(hour24: boolean): void {
  shownHour24 = hour24;
}

export function shownClockHour24(): boolean {
  return shownHour24;
}

// How an event writes its clock times: in its time zone, and on the 12-hour
// clock ("3:01 pm", the default) or the 24-hour clock ("15:01"). Kept on
// the event (see prisma/schema.prisma) and sent to every screen that shows
// a time.
export interface EventClock {
  zone: string;
  hour24: boolean;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

// The calendar date and clock time of a moment in a zone, or in this
// computer's own time when no zone is given.
export function wallClock(ms: number, zone?: string): { year: number; month: number; day: number; hour: number; minute: number } {
  if (!zone) {
    const date = new Date(ms);
    return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), hour: date.getHours(), minute: date.getMinutes() };
  }
  let format = formatters.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
    formatters.set(zone, format);
  }
  const parts: Record<string, number> = {};
  for (const part of format.formatToParts(new Date(ms))) if (part.type !== "literal") parts[part.type] = Number(part.value);
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour % 24, minute: parts.minute };
}

const pad = (value: number) => String(value).padStart(2, "0");

// A time of day as the event writes it: "3:01 pm" on the 12-hour clock,
// "15:01" on the 24-hour clock. A plain space before "am" and "pm", in
// lower case. Noon is "12:00 pm" and midnight "12:00 am".
export function timeOfDayText(hour: number, minute: number, hour24: boolean = shownHour24): string {
  if (hour24) return `${pad(hour)}:${pad(minute)}`;
  return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? "am" : "pm"}`;
}

// "3:01 pm" (or "15:01"): a moment's time of day, in the zone given, else
// the zone the page was told (see setShownTimeZone), else this device's
// own; on the clock given, else the one the page was told.
export function clockAt(ms: number, zone: string | undefined = shownZone, hour24: boolean = shownHour24): string {
  const wall = wallClock(ms, zone);
  return timeOfDayText(wall.hour, wall.minute, hour24);
}

// A time of day kept as "18:30" (when the hall closes, when a division
// starts), written the way the event writes times: "6:30 pm" or "18:30".
// Anything that is not such a time is given back as it is.
export function clockText(time: string, hour24: boolean = shownHour24): string {
  const found = TIME.exec(time);
  return found ? timeOfDayText(Number(found[1]), Number(found[2]), hour24) : time;
}

export function isDate(text: string): boolean {
  const found = DATE.exec(text);
  if (!found) return false;
  const day = new Date(Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3])));
  return day.getUTCFullYear() === Number(found[1]) && day.getUTCMonth() === Number(found[2]) - 1 && day.getUTCDate() === Number(found[3]);
}

export function isTime(text: string): boolean {
  return TIME.test(text);
}

// The calendar date of a moment, in the zone given, or this computer's own
// time.
export function localDate(ms: number, zone?: string): string {
  const wall = wallClock(ms, zone);
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
}

// Today's date in the zone given, or on this computer's clock.
export function todayDate(zone?: string): string {
  return localDate(Date.now(), zone);
}

// The date "count" days after "date". Calendar sums, the same in any zone.
export function addDays(date: string, count: number): string {
  const found = DATE.exec(date);
  if (!found) return date;
  const day = new Date(Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3]) + count));
  return `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
}

// A time of day on a date, as a moment, in the zone given, or this
// computer's own time.
export function momentOf(date: string, time: string, zone?: string): number | null {
  const day = DATE.exec(date);
  const clock = TIME.exec(time);
  if (!day || !clock) return null;
  const [year, month, dayOfMonth, hour, minute] = [Number(day[1]), Number(day[2]), Number(day[3]), Number(clock[1]), Number(clock[2])];
  if (!zone) return new Date(year, month - 1, dayOfMonth, hour, minute).getTime();
  // The wall time as if it were UTC, then moved by the zone's offset at
  // that moment. Twice, so a change of the clocks in between is caught.
  const wanted = Date.UTC(year, month - 1, dayOfMonth, hour, minute);
  let guess = wanted;
  for (let step = 0; step < 2; step++) {
    const wall = wallClock(guess, zone);
    const shown = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
    guess += wanted - shown;
  }
  return guess;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function partsOf(date: string): { weekday: string; day: number; month: string; year: number } | null {
  const found = DATE.exec(date);
  if (!found) return null;
  const day = new Date(Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3]), 12));
  return { weekday: WEEKDAYS[day.getUTCDay()], day: day.getUTCDate(), month: MONTHS[day.getUTCMonth()], year: day.getUTCFullYear() };
}

export function weekdayOf(date: string): string {
  return partsOf(date)?.weekday ?? date;
}

// "Saturday 21 November 2026".
export function dateText(date: string): string {
  const parts = partsOf(date);
  return parts ? `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}` : date;
}

// "Sat 21 Nov".
export function shortDateText(date: string): string {
  const parts = partsOf(date);
  return parts ? `${parts.weekday.slice(0, 3)} ${parts.day} ${parts.month.slice(0, 3)}` : date;
}

// The days as saved in the data file, in date order. With none saved (an
// event from an earlier version, before the app gave it its day), the one
// first day, dated "fallbackDate".
export function daysFromRows(rows: readonly { id: string; date: string; label: string; rings: string; hallCloses: string }[], fallbackDate: string): EventDay[] {
  if (rows.length === 0) return [{ id: FIRST_DAY_ID, date: fallbackDate, label: "", rings: [], hallCloses: "" }];
  return sortDays(rows.map((row) => ({ id: row.id, date: row.date, label: row.label, rings: readRings(row.rings), hallCloses: row.hallCloses })));
}

// The days in date order.
export function sortDays<T extends { date: string }>(days: readonly T[]): T[] {
  return [...days].sort((a, b) => a.date.localeCompare(b.date));
}

// "1,3,4" to [1, 3, 4], leaving out anything that is not a ring number.
export function readRings(text: string): number[] {
  const numbers = text
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((number) => Number.isInteger(number) && number >= 1);
  return [...new Set(numbers)].sort((a, b) => a - b);
}

export function writeRings(rings: readonly number[]): string {
  return [...new Set(rings)].sort((a, b) => a - b).join(",");
}

// The rings in use on a day, out of the event's rings.
export function ringsOfDay(day: Pick<EventDay, "rings"> | null | undefined, ringCount: number): number[] {
  const all = Array.from({ length: ringCount }, (_, index) => index + 1);
  if (!day || day.rings.length === 0) return all;
  const chosen = day.rings.filter((number) => number <= ringCount);
  return chosen.length === 0 ? all : chosen;
}

// The day's place in the event, from 1.
export function dayNumber(days: readonly Pick<EventDay, "id" | "date">[], dayId: string): number {
  return sortDays(days).findIndex((day) => day.id === dayId) + 1;
}

// "Day 2", or the organiser's own name for it.
export function dayName(day: Pick<EventDay, "id" | "date" | "label">, days: readonly Pick<EventDay, "id" | "date">[]): string {
  return day.label.trim() || `Day ${dayNumber(days, day.id)}`;
}

// "Day 2 of 3, Saturday", for the desk's header.
export function dayTitle(day: Pick<EventDay, "id" | "date" | "label">, days: readonly Pick<EventDay, "id" | "date">[]): string {
  const place = `Day ${dayNumber(days, day.id)} of ${days.length}`;
  const label = day.label.trim();
  return `${place}, ${label && label.toLowerCase() !== `day ${dayNumber(days, day.id)}` ? label : weekdayOf(day.date)}`;
}

// ---------------------------------------------------------------------------
// Which day is running
// ---------------------------------------------------------------------------

// The organiser's choice of running day, and the date they made it on.
export interface DayChoice {
  dayId: string | null;
  on: string;
}

export interface CurrentDay {
  dayId: string;
  // How it was decided:
  //   "chosen"  the organiser chose it today
  //   "date"    today's date is that day's date
  //   "kept"    the organiser chose it on an earlier date, and today's date
  //             is none of the event's days
  //   "guess"   nothing matches and nothing was chosen: the next day still
  //             to come, or the last day once they are all past
  how: "chosen" | "date" | "kept" | "guess";
}

// The day that is running. A choice the organiser made today comes first,
// so a day that runs past midnight carries on when they say so. Then the
// day whose date is today. Then an earlier choice. Then the next day still
// to come, or the last day.
export function currentDayOf(days: readonly Pick<EventDay, "id" | "date">[], today: string, choice: DayChoice | null): CurrentDay {
  const sorted = sortDays(days);
  if (sorted.length === 0) return { dayId: FIRST_DAY_ID, how: "guess" };
  const chosen = choice?.dayId ? sorted.find((day) => day.id === choice.dayId) : undefined;
  if (chosen && choice?.on === today) return { dayId: chosen.id, how: "chosen" };
  const dated = sorted.find((day) => day.date === today);
  if (dated) return { dayId: dated.id, how: "date" };
  if (chosen) return { dayId: chosen.id, how: "kept" };
  const next = sorted.find((day) => day.date > today);
  return { dayId: (next ?? sorted[sorted.length - 1]).id, how: "guess" };
}

// ---------------------------------------------------------------------------
// Which day a division and a match belong to
// ---------------------------------------------------------------------------

export interface DivisionDays {
  // The day of its pools (or its whole bracket, with no pools).
  dayId: string;
  // The day of its bracket: the same day unless it says otherwise.
  bracketDayId: string;
}

// A division's days, from what is saved. A day that no longer exists, or
// none, is the first day. A bracket before the pools' day is on the pools'
// day.
export function divisionDays(division: { dayId: string | null; bracketDayId: string | null }, days: readonly Pick<EventDay, "id" | "date">[]): DivisionDays {
  const sorted = sortDays(days);
  const first = sorted[0]?.id ?? FIRST_DAY_ID;
  const known = (id: string | null) => (id && sorted.some((day) => day.id === id) ? id : null);
  const dayId = known(division.dayId) ?? first;
  const bracket = known(division.bracketDayId) ?? dayId;
  return { dayId, bracketDayId: dayNumber(sorted, bracket) < dayNumber(sorted, dayId) ? dayId : bracket };
}

// The day a match is fought on: its division's bracket day for a bracket
// or bronze match, its division's day for everything else (pool and
// tie-break matches, and matches added by hand).
export function matchDayId(stage: string | null, days: DivisionDays): string {
  return isBracketDayStage(stage) ? days.bracketDayId : days.dayId;
}

// A match fought on the bracket's day: a bracket match, or a match of the
// final pool (which takes the bracket's place in "Pools, then a final pool").
export function isBracketDayStage(stage: string | null): boolean {
  return stage === "bracket" || stage === "bronze" || stage === "finalPool" || stage === "finalTiebreak";
}

// Whether a division is fought at all on a day: its pools or its bracket.
export function divisionOnDay(days: DivisionDays, dayId: string): boolean {
  return days.dayId === dayId || days.bracketDayId === dayId;
}

// ---------------------------------------------------------------------------
// Check-in and gear on a day
// ---------------------------------------------------------------------------

// Whether a person is checked in on a day. "checkedIn" is the first day's
// check-in, kept on the person; "days" are the other days they checked in.
export function checkedInOn(person: { checkedIn: boolean; days?: readonly string[] }, dayId: string): boolean {
  return dayId === FIRST_DAY_ID ? person.checkedIn : (person.days ?? []).includes(dayId);
}

// An entry's gear status on a day. When the event checks gear again each
// day, a check made on another day does not count: it is "notYet" until
// checked that day. Otherwise the last check counts, whichever day.
export function gearOnDay(entry: { gearStatus: string; gearDayId: string }, dayId: string, gearEachDay: boolean): string {
  if (!gearEachDay) return entry.gearStatus;
  return (entry.gearDayId || FIRST_DAY_ID) === dayId ? entry.gearStatus : "notYet";
}
