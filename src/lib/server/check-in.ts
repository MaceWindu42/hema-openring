// The check-in desk at the door: checking a person in once, and checking
// their gear for each division they are entered in.
//
// Checking in can be undone until the person's first match starts: after
// that they have plainly arrived. A gear check can be changed at any time.
//
// Gear can also be checked again at the ring (see src/lib/gear-at-ring.ts).
// Every check, at the door or at a ring, is kept in the GearCheck table with
// who made it and where.
import { GEAR_LABELS, GEAR_NOTE_MAX, gearStatusOf, readGearChecklist, type GearStatus } from "@/lib/check-in";
import { gearAtRingOf, gearCheckText, ringFailNote, type GearAtRing } from "@/lib/gear-at-ring";
import { getTournament } from "./auth";
import type { Db, DbOrTx } from "./db";
import { HttpError } from "./http";

// How many gear checks per division the check-in page shows for a person.
const HISTORY = 6;

export interface CheckInData {
  serverNow: number;
  tournamentName: string;
  // Each division with its counts and gear checklist.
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
  // Everyone with at least one entry, in name order.
  people: {
    id: string;
    name: string;
    club: string;
    checkedIn: boolean;
    checkedInAt: number | null;
    // Why checking in cannot be undone, or null when it can.
    undoBlocked: string | null;
    entries: {
      divisionId: string;
      division: string;
      status: "entered" | "withdrawn";
      gear: GearStatus;
      gearNote: string;
      // True after a ring sent the person to the gear table: their matches
      // in this division wait until their gear is passed again.
      gearHeld: boolean;
      // The last gear check in plain words, and when. Null when none.
      lastCheck: { text: string; at: number } | null;
      // The gear checks recorded for this division, newest first.
      history: { text: string; at: number }[];
    }[];
  }[];
}

export async function loadCheckIn(db: Db, now = Date.now()): Promise<CheckInData> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const [events, people, fought] = await Promise.all([
    db.event.findMany({ where: { tournamentId: tournament.id }, orderBy: { createdAt: "asc" }, include: { entries: { include: { person: true } } } }),
    db.person.findMany({
      where: { tournamentId: tournament.id },
      orderBy: [{ name: "asc" }, { createdAt: "asc" }],
      include: { entries: { include: { event: true, gearChecks: { orderBy: { at: "desc" }, take: HISTORY } } } },
    }),
    db.match.findMany({ where: { startedAt: { not: null } }, select: { redFighterId: true, blueFighterId: true } }),
  ]);
  const hasFought = new Set(fought.flatMap((match) => [match.redFighterId, match.blueFighterId]));
  return {
    serverNow: now,
    tournamentName: tournament.name,
    divisions: events.map((event) => {
      const entered = event.entries.filter((entry) => entry.status === "entered");
      return {
        id: event.id,
        name: event.name,
        checklist: readGearChecklist(event.gearChecklist),
        drawNeedsCheckIn: event.drawNeedsCheckIn,
        gearAtRing: gearAtRingOf(event.gearAtRing),
        entered: entered.length,
        checkedIn: entered.filter((entry) => entry.person.checkedIn).length,
        gearPassed: entered.filter((entry) => entry.person.checkedIn && entry.gearStatus === "passed").length,
      };
    }),
    people: people
      .filter((person) => person.entries.length > 0)
      .map((person) => ({
        id: person.id,
        name: person.name,
        club: person.club,
        checkedIn: person.checkedIn,
        checkedInAt: person.checkedInAt?.getTime() ?? null,
        undoBlocked: person.checkedIn && hasFought.has(person.id) ? `${person.name} has already fought, so they stay checked in.` : null,
        entries: person.entries
          .sort((a, b) => a.event.createdAt.getTime() - b.event.createdAt.getTime())
          .map((entry) => ({
            divisionId: entry.eventId,
            division: entry.event.name,
            status: entry.status === "withdrawn" ? ("withdrawn" as const) : ("entered" as const),
            gear: gearStatusOf(entry.gearStatus),
            gearNote: entry.gearNote,
            gearHeld: entry.gearHeld,
            lastCheck: entry.gearChecks[0]
              ? { text: gearCheckText(entry.gearChecks[0]), at: entry.gearChecks[0].at.getTime() }
              : entry.gearCheckedAt && entry.gearStatus !== "notYet"
                ? { text: GEAR_LABELS[gearStatusOf(entry.gearStatus)], at: entry.gearCheckedAt.getTime() }
                : null,
            history: entry.gearChecks.map((check) => ({ text: gearCheckText(check), at: check.at.getTime() })),
          })),
      })),
  };
}

// Checks a person in, or takes that back while they have not fought yet.
export async function setCheckedIn(db: Db, personId: string, checkedIn: boolean, now = new Date()): Promise<string> {
  return db.$transaction(async (tx) => {
    const person = await tx.person.findUnique({ where: { id: personId } });
    if (!person) throw new HttpError(404, "That person is no longer on the list.");
    if (person.checkedIn === checkedIn) return checkedIn ? `${person.name} is already checked in.` : `${person.name} was not checked in.`;
    if (!checkedIn) {
      const fought = await tx.match.count({ where: { startedAt: { not: null }, OR: [{ redFighterId: personId }, { blueFighterId: personId }] } });
      if (fought > 0) throw new HttpError(409, `${person.name} has already fought, so they stay checked in.`);
    }
    await tx.person.update({ where: { id: personId }, data: { checkedIn, checkedInAt: checkedIn ? now : null } });
    return checkedIn ? `${person.name} is checked in.` : `${person.name} is no longer checked in.`;
  });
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
): Promise<string> {
  const tidy = note.replace(/\s+/g, " ").trim();
  if (tidy.length > GEAR_NOTE_MAX) throw new HttpError(400, `Keep the note to ${GEAR_NOTE_MAX} letters or fewer.`);
  const entry = await db.entry.findUnique({ where: { eventId_personId: { eventId, personId } }, include: { person: true, event: true } });
  if (!entry) throw new HttpError(404, "That person is not entered in that division.");
  const released = entry.gearHeld && status === "passed";
  await db.$transaction([
    db.entry.update({
      where: { id: entry.id },
      data: {
        gearStatus: status,
        gearNote: status === "needsFixing" ? tidy : "",
        gearCheckedAt: status === "notYet" ? null : now,
        gearCheckedBy: by,
        gearCheckedWhere: "Check-in",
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
