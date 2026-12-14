// The check-in desk at the door: checking a person in once on each day
// they fight, and checking their gear for each division they are entered
// in.
//
// The first day's check-in is kept on the person (checkedIn), every other
// day's as a DayCheckIn row (see src/lib/event-days.ts). Gear is kept per
// division, with the day it was checked on: when the event checks gear
// again each day, a check from another day does not count.
//
// Checking in can be undone until the person's first match that day
// starts: after that they have plainly arrived. A gear check can be changed at any time.
//
// Gear can also be checked again at the ring (see src/lib/gear-at-ring.ts).
// Every check, at the door or at a ring, is kept in the GearCheck table with
// who made it and where.
import { GEAR_LABELS, GEAR_NOTE_MAX, gearStatusOf, readGearChecklist, type GearStatus } from "@/lib/check-in";
import { gearAtRingOf, gearCheckText, ringFailNote, type GearAtRing } from "@/lib/gear-at-ring";
import { FIRST_DAY_ID, dayName, dayNumber, dayTitle, divisionDays, divisionOnDay, gearOnDay, type EventDay } from "@/lib/event-days";
import { checkInPlace, type CheckInPlace } from "@/lib/check-in-place";
import type { PublicState } from "@/lib/public-types";
import { poolName } from "@/lib/tournament/pools";
import { getTournament } from "./auth";
import { dayOfMatch, loadDayContext } from "./days";
import type { Db, DbOrTx } from "./db";
import { HttpError } from "./http";
import { REAL_DIVISION, REAL_MATCH, REAL_PERSON } from "./rehearsal-filter";
import { formatOf, hasPools } from "@/lib/tournament/formats";
import { publicBody } from "./public-state";

// How many gear checks per division the check-in page shows for a person.
const HISTORY = 6;

export interface CheckInDay {
  id: string;
  // "Day 2", or the organiser's name for it.
  name: string;
  // "Day 2 of 3, Saturday".
  title: string;
  date: string;
}

export interface CheckInData {
  serverNow: number;
  tournamentName: string;
  // The event's days, the one running now and the one shown. One day for
  // a one-day event, and then nothing about days is shown.
  days: CheckInDay[];
  currentDayId: string;
  dayId: string;
  // Gear checked again on each day a person fights.
  gearEachDay: boolean;
  // Each division fought on the day shown, with its counts and gear
  // checklist.
  divisions: {
    id: string;
    name: string;
    checklist: string[];
    drawNeedsCheckIn: boolean;
    // Whether gear is checked again at the ring, and how.
    gearAtRing: GearAtRing;
    entered: number;
    checkedIn: number;
    gearPassed: number;
  }[];
  // Everyone entered in a division fought on the day shown, in name order.
  people: {
    id: string;
    name: string;
    club: string;
    // Checked in on the day shown.
    checkedIn: boolean;
    checkedInAt: number | null;
    // Why checking in cannot be undone, or null when it can.
    undoBlocked: string | null;
    // The other days the person fights on, by name.
    otherDays: string[];
    entries: {
      divisionId: string;
      division: string;
      status: "entered" | "withdrawn";
      // The gear check that counts on the day shown.
      gear: GearStatus;
      gearNote: string;
      // True after a ring sent the person to the gear table: their matches
      // in this division wait until their gear is passed again.
      gearHeld: boolean;
      // The last gear check in plain words, and when. Null when none.
      lastCheck: { text: string; at: number } | null;
      // The gear checks recorded for this division, newest first.
      history: { text: string; at: number }[];
      // Where they fight in it, once drawn: their pool or the bracket, its
      // ring, and about when (see src/lib/check-in-place.ts). Null before
      // the draw, when withdrawn, and when nothing is left to fight.
      place: CheckInPlace | null;
    }[];
  }[];
}

// Who checked in on which day other than the first: person id to their
// days.
export async function loadCheckedInDays(db: DbOrTx): Promise<Map<string, { at: number; dayId: string }[]>> {
  const rows = await db.dayCheckIn.findMany();
  const days = new Map<string, { at: number; dayId: string }[]>();
  for (const row of rows) days.set(row.personId, [...(days.get(row.personId) ?? []), { at: row.at.getTime(), dayId: row.dayId }]);
  return days;
}

// The check-in page for one day: the running day unless another is asked
// for.
export async function loadCheckIn(db: Db, now = Date.now(), wantedDay?: string | null): Promise<CheckInData> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const [events, people, fought, context, dayRows] = await Promise.all([
    // The rehearsal's division and its practice fighters are not on the
    // check-in list and not in its counts (see rehearsal-filter.ts).
    db.event.findMany({ where: { tournamentId: tournament.id, ...REAL_DIVISION }, orderBy: { createdAt: "asc" }, include: { entries: { include: { person: true } } } }),
    db.person.findMany({
      where: { tournamentId: tournament.id, ...REAL_PERSON },
      orderBy: [{ name: "asc" }, { createdAt: "asc" }],
      include: {
        entries: {
          include: {
            event: true,
            gearChecks: { orderBy: { at: "desc" }, take: HISTORY },
            pool: { select: { number: true, ringNumber: true, _count: { select: { matches: true } } } },
          },
        },
      },
    }),
    db.match.findMany({ where: { startedAt: { not: null }, ...REAL_MATCH }, select: { redFighterId: true, blueFighterId: true, stage: true, event: { select: { dayId: true, bracketDayId: true } } } }),
    loadDayContext(db, now),
    loadCheckedInDays(db),
  ]);
  const { days } = context;
  const dayId = wantedDay && days.some((day) => day.id === wantedDay) ? wantedDay : context.current.dayId;
  // The public picture says where each person's matches are and about
  // when: the same words as the live page. Only the running day has
  // matches on the rings.
  const picture = dayId === context.current.dayId ? await readPicture(db, now) : null;
  const multi = days.length > 1;
  // The divisions fought on the day: every one on a one-day event.
  const onDay = (event: { dayId: string | null; bracketDayId: string | null }) => !multi || divisionOnDay(divisionDays(event, days), dayId);
  const shown = events.filter(onDay);
  const shownIds = new Set(shown.map((event) => event.id));
  const hasFought = new Set(fought.filter((match) => !multi || dayOfMatch(match, days) === dayId).flatMap((match) => [match.redFighterId, match.blueFighterId]));
  const checkInOf = (person: { id: string; checkedIn: boolean; checkedInAt: Date | null }) => {
    if (dayId === FIRST_DAY_ID) return { checkedIn: person.checkedIn, at: person.checkedInAt?.getTime() ?? null };
    const row = (dayRows.get(person.id) ?? []).find((item) => item.dayId === dayId);
    return { checkedIn: row !== undefined, at: row?.at ?? null };
  };
  const gearOf = (entry: { gearStatus: string; gearDayId: string }) => gearStatusOf(gearOnDay(entry, dayId, tournament.gearEachDay));
  const named = (id: string) => {
    const day = days.find((item) => item.id === id);
    return day ? dayName(day, days) : "";
  };
  return {
    serverNow: now,
    tournamentName: tournament.name,
    days: days.map((day) => ({ id: day.id, name: dayName(day, days), title: dayTitle(day, days), date: day.date })),
    currentDayId: context.current.dayId,
    dayId,
    gearEachDay: tournament.gearEachDay,
    divisions: shown.map((event) => {
      const entered = event.entries.filter((entry) => entry.status === "entered");
      const here = entered.filter((entry) => checkInOf(entry.person).checkedIn);
      return {
        id: event.id,
        name: event.name,
        checklist: readGearChecklist(event.gearChecklist),
        drawNeedsCheckIn: event.drawNeedsCheckIn,
        gearAtRing: gearAtRingOf(event.gearAtRing),
        entered: entered.length,
        checkedIn: here.length,
        gearPassed: here.filter((entry) => gearOf(entry) === "passed").length,
      };
    }),
    people: people
      .filter((person) => person.entries.some((entry) => shownIds.has(entry.eventId)))
      .map((person) => {
        const arrived = checkInOf(person);
        const otherDayIds = multi
          ? [
              ...new Set(
                person.entries
                  .filter((entry) => entry.status === "entered")
                  .flatMap((entry) => {
                    const own = divisionDays(entry.event, days);
                    return [own.dayId, own.bracketDayId].filter((id) => id !== dayId);
                  }),
              ),
            ]
          : [];
        return {
          id: person.id,
          name: person.name,
          club: person.club,
          checkedIn: arrived.checkedIn,
          checkedInAt: arrived.at,
          undoBlocked: arrived.checkedIn && hasFought.has(person.id) ? `${person.name} has already fought${multi ? " that day" : ""}, so they stay checked in.` : null,
          otherDays: otherDayIds.sort((a, b) => dayNumber(days, a) - dayNumber(days, b)).map(named),
          entries: person.entries
            .filter((entry) => shownIds.has(entry.eventId))
            .sort((a, b) => a.event.createdAt.getTime() - b.event.createdAt.getTime())
            .map((entry) => {
              const gear = gearOf(entry);
              const counts = gear === gearStatusOf(entry.gearStatus);
              return {
                divisionId: entry.eventId,
                division: entry.event.name,
                status: entry.status === "withdrawn" ? ("withdrawn" as const) : ("entered" as const),
                gear,
                gearNote: counts ? entry.gearNote : "",
                gearHeld: entry.gearHeld,
                lastCheck: entry.gearChecks[0]
                  ? { text: gearCheckText(entry.gearChecks[0]), at: entry.gearChecks[0].at.getTime() }
                  : entry.gearCheckedAt && entry.gearStatus !== "notYet"
                    ? { text: GEAR_LABELS[gearStatusOf(entry.gearStatus)], at: entry.gearCheckedAt.getTime() }
                    : null,
                history: entry.gearChecks.map((check) => ({ text: gearCheckText(check), at: check.at.getTime() })),
                place:
                  entry.status === "withdrawn"
                    ? null
                    : checkInPlace(
                        picture,
                        person.id,
                        entry.eventId,
                        entry.pool ? { label: poolName(entry.pool.number), ringNumber: entry.pool.ringNumber, matchesMade: entry.pool._count.matches > 0 } : null,
                      ),
              };
            }),
        };
      }),
  };
}

// The public picture, shared with the live page and the overview (made at
// most once a second however many screens ask), or null when it cannot be
// read just now: the check-in page still works without it.
// It is never waited for long: the door must not stall on it.
const PICTURE_WAIT_MS = 4000;

async function readPicture(db: Db, now: number): Promise<PublicState | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), PICTURE_WAIT_MS);
    });
    const body = await Promise.race([publicBody(db, now), late]);
    return body ? (JSON.parse(body.body) as PublicState) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// The day a check-in or gear check is for: the one asked for, or the
// running day.
async function dayFor(db: DbOrTx, wanted: string | null | undefined, now: number): Promise<{ dayId: string; days: EventDay[] }> {
  const context = await loadDayContext(db, now);
  const dayId = wanted && context.days.some((day) => day.id === wanted) ? wanted : context.current.dayId;
  return { dayId, days: context.days };
}

// Checks a person in on a day (the running day unless another is given),
// or takes that back while they have not fought that day yet.
export async function setCheckedIn(db: Db, personId: string, checkedIn: boolean, now = new Date(), wantedDay?: string | null): Promise<string> {
  return db.$transaction(async (tx) => {
    const person = await tx.person.findUnique({ where: { id: personId } });
    if (!person) throw new HttpError(404, "That person is no longer on the list.");
    const { dayId, days } = await dayFor(tx, wantedDay, now.getTime());
    const multi = days.length > 1;
    const day = days.find((item) => item.id === dayId);
    const on = multi && day ? ` on ${dayName(day, days)}` : "";
    const was = dayId === FIRST_DAY_ID ? person.checkedIn : (await tx.dayCheckIn.count({ where: { personId, dayId } })) > 0;
    if (was === checkedIn) return checkedIn ? `${person.name} is already checked in${on}.` : `${person.name} was not checked in${on}.`;
    if (!checkedIn) {
      const matches = await tx.match.findMany({
        where: { startedAt: { not: null }, OR: [{ redFighterId: personId }, { blueFighterId: personId }] },
        select: { stage: true, event: { select: { dayId: true, bracketDayId: true } } },
      });
      if (matches.some((match) => !multi || dayOfMatch(match, days) === dayId)) throw new HttpError(409, `${person.name} has already fought${on}, so they stay checked in.`);
    }
    if (dayId === FIRST_DAY_ID) {
      await tx.person.update({ where: { id: personId }, data: { checkedIn, checkedInAt: checkedIn ? now : null } });
    } else if (checkedIn) {
      await tx.dayCheckIn.create({ data: { personId, dayId, at: now } });
    } else {
      await tx.dayCheckIn.deleteMany({ where: { personId, dayId } });
    }
    if (!checkedIn) return `${person.name} is no longer checked in${on}.`;
    const late = await drawnWithout(tx, personId, dayId, days);
    if (late.length === 0) return `${person.name} is checked in${on}.`;
    const names = late.length === 1 ? late[0] : `${late.slice(0, -1).join(", ")} and ${late[late.length - 1]}`;
    return `${person.name} is checked in${on}, after the draw for ${names}, so they are not in it. The division's page says what can still be done.`;
  });
}

// The divisions fought on a day whose draw (the pools, or with no pools the
// bracket) was made without this person, though they are entered: they
// arrived after it. Not yet final. By name.
async function drawnWithout(tx: DbOrTx, personId: string, dayId: string, days: EventDay[]): Promise<string[]> {
  const entries = await tx.entry.findMany({
    where: { personId, status: "entered", event: { finalAt: null } },
    select: { poolId: true, bracketSeed: true, event: { select: { name: true, format: true, advancedAt: true, dayId: true, bracketDayId: true, _count: { select: { pools: true } } } } },
  });
  return entries
    .filter((entry) => {
      if (days.length > 1 && divisionDays(entry.event, days).dayId !== dayId) return false;
      return hasPools(formatOf(entry.event.format)) ? entry.event._count.pools > 0 && entry.poolId === null : entry.event.advancedAt !== null && entry.bracketSeed === null;
    })
    .map((entry) => entry.event.name)
    .sort((a, b) => a.localeCompare(b));
}

// Records the gear check for one division. "needsFixing" takes a short
// note saying what to fix; the other two clear it. "by" is the organiser's
// sign-in name, kept with the check. Passing the gear lets a person who was
// sent back from a ring fight again. Anything else also asks a division
// that runs the full check at the ring to run it again.
export async function setGear(
  db: Db,
  personId: string,
  eventId: string,
  status: GearStatus,
  note = "",
  now = new Date(),
  by = "",
  wantedDay?: string | null,
): Promise<string> {
  const tidy = note.replace(/\s+/g, " ").trim();
  if (tidy.length > GEAR_NOTE_MAX) throw new HttpError(400, `Keep the note to ${GEAR_NOTE_MAX} letters or fewer.`);
  const entry = await db.entry.findUnique({ where: { eventId_personId: { eventId, personId } }, include: { person: true, event: true } });
  if (!entry) throw new HttpError(404, "That person is not entered in that division.");
  const released = entry.gearHeld && status === "passed";
  const { dayId } = await dayFor(db, wantedDay, now.getTime());
  await db.$transaction([
    db.entry.update({
      where: { id: entry.id },
      data: {
        gearStatus: status,
        gearNote: status === "needsFixing" ? tidy : "",
        gearCheckedAt: status === "notYet" ? null : now,
        gearCheckedBy: by,
        gearCheckedWhere: "Check-in",
        gearDayId: dayId,
        gearHeld: status === "passed" ? false : entry.gearHeld,
        ...(status === "passed" ? {} : { gearRingPassedAt: null }),
      },
    }),
    db.gearCheck.create({ data: { entryId: entry.id, result: status, note: status === "needsFixing" ? tidy : "", place: "Check-in", by, at: now } }),
  ]);
  if (released) return `${entry.person.name}, ${entry.event.name}: gear passed. Their matches can go ahead again.`;
  const what = status === "needsFixing" && tidy ? `${GEAR_LABELS[status]}: ${tidy}` : GEAR_LABELS[status];
  return `${entry.person.name}, ${entry.event.name}: ${what.charAt(0).toLowerCase()}${what.slice(1)}.`;
}

// A gear check made at a ring, from a scorekeeper's "gear" entry. Passed:
// the gear counts as passed, as if checked at the door, with the ring as
// the place. Not passed: the gear goes back to "not checked yet" with a
// note, and the person is held: their matches in this division wait until
// their gear is passed again.
export async function recordRingGearCheck(
  tx: DbOrTx,
  input: {
    eventId: string;
    personId: string;
    matchId: string;
    ringNumber: number;
    check: "sticker" | "full";
    passed: boolean;
    note: string;
    by: string;
    at: Date;
  },
): Promise<void> {
  const entry = await tx.entry.findUnique({ where: { eventId_personId: { eventId: input.eventId, personId: input.personId } } });
  if (!entry) return;
  const place = `Ring ${input.ringNumber}`;
  const { dayId } = await dayFor(tx, null, input.at.getTime());
  const note = input.note.replace(/\s+/g, " ").trim().slice(0, GEAR_NOTE_MAX);
  await tx.entry.update({
    where: { id: entry.id },
    data: input.passed
      ? {
          gearStatus: "passed",
          gearNote: "",
          gearCheckedAt: input.at,
          gearCheckedBy: input.by,
          gearCheckedWhere: place,
          gearDayId: dayId,
          gearHeld: false,
          // Checked at the ring once per fighter per division.
          gearRingPassedAt: input.at,
        }
      : {
          gearStatus: "notYet",
          gearNote: ringFailNote(input.ringNumber, input.check, note).slice(0, GEAR_NOTE_MAX),
          gearCheckedAt: input.at,
          gearCheckedBy: input.by,
          gearCheckedWhere: place,
          gearDayId: dayId,
          gearHeld: true,
          gearRingPassedAt: null,
        },
  });
  await tx.gearCheck.create({
    data: {
      entryId: entry.id,
      matchId: input.matchId,
      result: input.check === "sticker" ? (input.passed ? "sticker" : "noSticker") : input.passed ? "ringPassed" : "ringFailed",
      note: input.passed ? "" : note,
      place,
      by: input.by,
      at: input.at,
    },
  });
}

// People sent to the gear table from a ring and not passed again yet, for
// the desk's alerts. Newest first.
export async function loadGearHolds(
  db: DbOrTx,
): Promise<{ personId: string; divisionId: string; name: string; division: string; note: string; at: number | null }[]> {
  const rows = await db.entry.findMany({
    where: { gearHeld: true, status: "entered" },
    include: { person: { select: { name: true } }, event: { select: { name: true } } },
    orderBy: { gearCheckedAt: "desc" },
  });
  return rows.map((row) => ({
    personId: row.personId,
    divisionId: row.eventId,
    name: row.person.name,
    division: row.event.name,
    note: row.gearNote,
    at: row.gearCheckedAt?.getTime() ?? null,
  }));
}
