// Keeping a division's pool matches clear of the club's classes.
//
// When a division's pool matches go on the rings, someone in it may teach,
// assist at or volunteer for one of the club's classes that day (the class
// times come from a website on version 1.1 of the link: see
// website-link/commitments.ts). The day is planned again with their matches
// held clear of their classes, with the changeover gap either side, and each
// of their waiting pool matches that the plan held back is moved down its
// ring's list to where the plan put it. Nothing else changes order.
//
// This happens once, at the draw, by the organiser's own action. On the day
// nothing is moved by itself: the Day planner warns instead when a late
// running ring pushes a match into a class (the agreement asks a scoring app
// not to move anything without the desk).
import { classClashes, clearOrder } from "@/lib/commitments";
import { divisionDays } from "@/lib/event-days";
import type { Db } from "./db";
import { loadDayContext } from "./days";
import { loadPlanner } from "./planner";
import { loadCommitments } from "./website-link/commitments";

export interface ClearOfClasses {
  // How many of the division's matches were moved down their ring's list.
  moved: number;
  // People of the division whose matches still run into a class.
  stillClashing: string[];
}

export async function keepClearOfClasses(db: Db, eventId: string, now = Date.now()): Promise<ClearOfClasses | null> {
  const commitments = await loadCommitments(db);
  if (commitments.length === 0) return null;
  const event = await db.event.findUnique({ where: { id: eventId }, include: { entries: { where: { status: "entered" }, select: { personId: true } } } });
  if (!event) return null;
  const inDivision = new Set(event.entries.map((entry) => entry.personId));
  const busyPeople = new Set(commitments.filter((item) => inDivision.has(item.personId) && item.end > now).map((item) => item.personId));
  if (busyPeople.size === 0) return null;

  const context = await loadDayContext(db, now);
  const dayId = divisionDays(event, context.days).dayId;
  const held = await loadPlanner(db, now, dayId, { holdForClasses: true });
  let moved = 0;
  for (const ring of held.rings) {
    const waiting = ring.matches.filter((match) => match.matchId !== null && match.startedAt === null && match.canMove);
    const list = waiting.map((match) => ({
      id: match.matchId as string,
      start: match.start,
      held: match.divisionId === eventId && [match.red.id, match.blue.id].some((id) => id !== null && busyPeople.has(id)),
    }));
    if (!list.some((item) => item.held)) continue;
    const before = list.map((item) => item.id);
    const after = clearOrder(list);
    if (after.every((id, index) => id === before[index])) continue;
    const rows = await db.match.findMany({ where: { id: { in: before } }, select: { id: true, position: true } });
    const positions = rows.map((row) => row.position).sort((a, b) => a - b);
    await db.$transaction(async (tx) => {
      for (const [index, id] of after.entries()) {
        const row = rows.find((item) => item.id === id);
        if (row && row.position !== positions[index]) await tx.match.update({ where: { id }, data: { position: positions[index] } });
      }
    });
    moved += list.filter((item) => item.held && after.indexOf(item.id) !== before.indexOf(item.id)).length;
  }

  // What the rings will now really do, and any class that still cannot be
  // kept clear of (a class across the whole day, say).
  const plan = await loadPlanner(db, now, dayId);
  const left = classClashes(
    plan.rings.flatMap((ring) => ring.matches).filter((match) => match.divisionId === eventId),
    commitments.filter((item) => busyPeople.has(item.personId)),
    { now },
  );
  return { moved, stillClashing: [...new Set(left.map((clash) => clash.name))] };
}

// The words added to the organiser's message after the pool matches go on
// the rings. Empty when nobody in the division has a class.
export function clearOfClassesText(result: ClearOfClasses | null): string {
  if (!result) return "";
  const parts: string[] = [];
  if (result.moved > 0) {
    parts.push(`${result.moved === 1 ? "1 match was" : `${result.moved} matches were`} moved down its ring's list to keep clear of a class someone in this division teaches or helps at.`);
  } else if (result.stillClashing.length === 0) {
    parts.push("Nobody's matches run into a class they teach or help at.");
  }
  if (result.stillClashing.length > 0) {
    const names = result.stillClashing.slice(0, 3).join(", ");
    const more = result.stillClashing.length > 3 ? ` and ${result.stillClashing.length - 3} more` : "";
    parts.push(`The plan could not keep ${names}${more} clear of a class: see the Day planner, and move a match or ask the club to move the class.`);
  }
  return parts.join(" ");
}
