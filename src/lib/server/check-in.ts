// The check-in desk at the door: checking a person in once, and checking
// their gear for each division they are entered in.
//
// Checking in can be undone until the person's first match starts: after
// that they have plainly arrived. A gear check can be changed at any time.
import { GEAR_LABELS, GEAR_NOTE_MAX, gearStatusOf, readGearChecklist, type GearStatus } from "@/lib/check-in";
import { getTournament } from "./auth";
import type { Db } from "./db";
import { HttpError } from "./http";

export interface CheckInData {
  serverNow: number;
  tournamentName: string;
  // Each division with its counts and gear checklist.
  divisions: {
    id: string;
    name: string;
    checklist: string[];
    drawNeedsCheckIn: boolean;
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
    entries: { divisionId: string; division: string; status: "entered" | "withdrawn"; gear: GearStatus; gearNote: string }[];
  }[];
}

export async function loadCheckIn(db: Db, now = Date.now()): Promise<CheckInData> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  const [events, people, fought] = await Promise.all([
    db.event.findMany({ where: { tournamentId: tournament.id }, orderBy: { createdAt: "asc" }, include: { entries: { include: { person: true } } } }),
    db.person.findMany({ where: { tournamentId: tournament.id }, orderBy: [{ name: "asc" }, { createdAt: "asc" }], include: { entries: { include: { event: true } } } }),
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
// note saying what to fix; the other two clear it.
export async function setGear(db: Db, personId: string, eventId: string, status: GearStatus, note = "", now = new Date()): Promise<string> {
  const tidy = note.replace(/\s+/g, " ").trim();
  if (tidy.length > GEAR_NOTE_MAX) throw new HttpError(400, `Keep the note to ${GEAR_NOTE_MAX} letters or fewer.`);
  const entry = await db.entry.findUnique({ where: { eventId_personId: { eventId, personId } }, include: { person: true, event: true } });
  if (!entry) throw new HttpError(404, "That person is not entered in that division.");
  await db.entry.update({
    where: { id: entry.id },
    data: { gearStatus: status, gearNote: status === "needsFixing" ? tidy : "", gearCheckedAt: status === "notYet" ? null : now },
  });
  const what = status === "needsFixing" && tidy ? `${GEAR_LABELS[status]}: ${tidy}` : GEAR_LABELS[status];
  return `${entry.person.name}, ${entry.event.name}: ${what.charAt(0).toLowerCase()}${what.slice(1)}.`;
}
