// The days of an event as the public screens see them: which day each
// division and result belongs to, what the overview and the live page show
// for one day, and the day a starred person fights next.
//
// A one-day event's picture has no days, and every function here then
// treats everything as today's, so nothing changes for it.
//
// No server-only imports: the overview and the live page use these.
import { weekdayOf } from "./event-days";
import type { PublicDivision, PublicResult, PublicState } from "./public-types";
import { labelHasBracket, labelHasFinalPool, labelHasPools } from "./tournament/formats";

export type PublicDay = NonNullable<PublicState["days"]>[number];

// The event's days, or none for a one-day event.
export function publicDays(state: Pick<PublicState, "days">): PublicDay[] {
  return (state.days ?? []).length > 1 ? [...(state.days ?? [])].sort((a, b) => a.date.localeCompare(b.date)) : [];
}

// The running day's id, or null for a one-day event.
export function runningDayId(state: Pick<PublicState, "days" | "currentDayId">): string | null {
  const days = publicDays(state);
  if (days.length === 0) return null;
  return days.find((day) => day.id === state.currentDayId)?.id ?? days[0].id;
}

// A division's day and its bracket's day, or null when not known (a
// one-day event, or a picture from an older version).
export function divisionDaysOf(state: Pick<PublicState, "allDivisions">, divisionId: string): { dayId: string; bracketDayId: string } | null {
  const item = state.allDivisions?.find((division) => division.id === divisionId);
  if (!item?.dayId) return null;
  return { dayId: item.dayId, bracketDayId: item.bracketDayId ?? item.dayId };
}

// Whether a division is fought on a day: its pools or its bracket. Always
// true with no day chosen, or when the day is not known.
export function divisionOnDay(state: Pick<PublicState, "allDivisions">, divisionId: string, dayId: string | null): boolean {
  if (!dayId) return true;
  const own = divisionDaysOf(state, divisionId);
  return !own || own.dayId === dayId || own.bracketDayId === dayId;
}

// Whether a result was fought on a day. Always true with no day chosen.
export function resultOnDay(result: Pick<PublicResult, "dayId">, dayId: string | null): boolean {
  return !dayId || !result.dayId || result.dayId === dayId;
}

// The divisions the overview shows for the running day: those whose pools
// or bracket are fought today. Everything on a one-day event.
export function todaysDivisions(state: Pick<PublicState, "days" | "currentDayId" | "allDivisions" | "divisions">): PublicDivision[] {
  const today = runningDayId(state);
  return state.divisions.filter((division) => divisionOnDay(state, division.id, today));
}

// How a day is called in a short line: the organiser's name for it, or
// its weekday ("Sunday").
export function dayWord(day: PublicDay): string {
  return /^Day \d+$/.test(day.name) ? weekdayOf(day.date) : day.name;
}

// The day and division a person fights in next, from the running day on,
// once nothing of theirs is on the rings today: "Sunday: Open longsword,
// pools on ring 4". Null on a one-day event, or when there is nothing to
// come.
export function nextDayLine(state: PublicState, fighterId: string): string | null {
  const days = publicDays(state);
  if (days.length === 0) return null;
  const today = runningDayId(state);
  const from = days.findIndex((day) => day.id === today);
  const drawn = new Map((state.divisions ?? []).map((division) => [division.id, division]));
  for (const day of days.slice(Math.max(0, from))) {
    for (const item of state.allDivisions ?? []) {
      const own = divisionDaysOf(state, item.id);
      if (!own) continue;
      const division = drawn.get(item.id) ?? null;
      const pool = division?.pools.find((table) => table.rows.some((row) => row.fighter.id === fighterId)) ?? null;
      const inFinalPool = (division?.finalPool?.rows ?? []).some((row) => row.fighter.id === fighterId);
      const inBracket = (division?.bracket?.rounds ?? []).some((round) => round.matches.some((match) => match.red.fighter?.id === fighterId || match.blue.fighter?.id === fighterId));
      const entered = (item.entrants ?? []).includes(fighterId) || pool !== null || inBracket;
      if (!entered) continue;
      if ((division?.withdrawn ?? []).some((fighter) => fighter.id === fighterId)) continue;
      if (division?.placings && division.final) continue;
      const when = day.id === today ? "Today" : dayWord(day);
      const poolDone = pool !== null && pool.total > 0 && pool.done >= pool.total;
      if (own.dayId === day.id && !division?.bracket && !division?.finalPool && !poolDone) {
        if (pool) return `${when}: ${item.name}, pools on ring ${pool.ringNumber}`;
        if (!labelHasPools(item.format)) return `${when}: ${item.name}, bracket not drawn yet`;
        return `${when}: ${item.name}, pools not drawn yet`;
      }
      if (own.bracketDayId === day.id && labelHasFinalPool(item.format)) {
        if (inFinalPool) return `${when}: ${item.name}, final pool on ring ${division?.finalPool?.ringNumber ?? 1}`;
        if (!division?.finalPool) return `${when}: ${item.name}, final pool, if they go through`;
      }
      if (own.bracketDayId === day.id && labelHasBracket(item.format)) {
        if (inBracket) return `${when}: ${item.name}, bracket`;
        if (!division?.bracket) return `${when}: ${item.name}, bracket, if they go through`;
      }
    }
  }
  return null;
}
