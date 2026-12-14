// The rehearsal division: what the Next step guide's "Make a rehearsal
// division" makes. Before the day, every ring station should score one match
// through the real flow (the gear check when the event has one, the clock,
// the scoring and the result), with its scorekeeper and scoreboard where
// they will be on the day. A real match cannot be taken back once scored,
// and its result would show on the public screens, so the rehearsal has a
// division of its own:
//
//   - one hidden division (Event.rehearsal), named "Rehearsal";
//   - two made-up fighters for each ring (Person.rehearsal), named
//     "Practice Red 1" and "Practice Blue 1" and so on, so nobody can take
//     them for real people;
//   - one ready match on each ring, put first in the ring's list.
//
// It borrows the rule set and the gear check at the ring from the real
// divisions (the rule set most of them use, and the strictest gear check
// any of them has), so the ring practises what it will do on the day.
//
// Nothing in it is ever shown in public: see rehearsal-filter.ts for the one
// way every reader leaves it out. The ring's own scorekeeper and scoreboard
// show its match, marked "Rehearsal".
//
// "Remove the rehearsal" deletes the division, its matches (with their
// scores) and its made-up people, and nothing else. A rehearsal match still
// being fought at a ring does not stop it: the confirm says which ring, and
// that ring's scorekeeper is told the match is gone the next time it sends
// an entry. The rings that finished their rehearsal match are kept in the
// guide's state first, so the guide's Rehearsal step stays done.
import { gearAtRingOf, type GearAtRing } from "@/lib/gear-at-ring";
import { readGuideState } from "@/lib/guide";
import { getTournament } from "./auth";
import type { Db, DbOrTx } from "./db";
import { TOURNAMENT_ID, defaultLevel, defaultRuleSetRow, ensureRings } from "./desk";
import { HttpError } from "./http";
import { REAL_DIVISION } from "./rehearsal-filter";

export const REHEARSAL_NAME = "Rehearsal";
// The made-up fighters' club, shown on the ring's screens under each name.
export const REHEARSAL_CLUB = "Rehearsal";

export const practiceNames = (ringNumber: number) => ({ red: `Practice Red ${ringNumber}`, blue: `Practice Blue ${ringNumber}` });

const GEAR_ORDER: GearAtRing[] = ["none", "sticker", "full"];

// The rule set, recording level and gear check the rehearsal borrows from
// the real divisions: the rule set most of them use (the first made, on a
// tie), with that division's recording level, and the strictest gear check
// at the ring any of them has. With no real division yet: the usual rule
// set and no gear check at the ring.
async function borrowedSettings(tx: DbOrTx): Promise<{ ruleSetId: string; recordingLevel: string; gearAtRing: GearAtRing; gearChecklist: string }> {
  const real = await tx.event.findMany({
    where: { tournamentId: TOURNAMENT_ID, ...REAL_DIVISION },
    orderBy: { createdAt: "asc" },
    select: { ruleSetId: true, recordingLevel: true, gearAtRing: true, gearChecklist: true },
  });
  if (real.length === 0) {
    const rules = await defaultRuleSetRow(tx);
    return { ruleSetId: rules.id, recordingLevel: defaultLevel(rules.config), gearAtRing: "none", gearChecklist: "" };
  }
  const uses = new Map<string, number>();
  for (const row of real) uses.set(row.ruleSetId, (uses.get(row.ruleSetId) ?? 0) + 1);
  const most = Math.max(...uses.values());
  const model = real.find((row) => uses.get(row.ruleSetId) === most) ?? real[0];
  const strictest = real.reduce<{ mode: GearAtRing; checklist: string }>(
    (best, row) => {
      const mode = gearAtRingOf(row.gearAtRing);
      return GEAR_ORDER.indexOf(mode) > GEAR_ORDER.indexOf(best.mode) ? { mode, checklist: row.gearChecklist } : best;
    },
    { mode: "none", checklist: "" },
  );
  return { ruleSetId: model.ruleSetId, recordingLevel: model.recordingLevel, gearAtRing: strictest.mode, gearChecklist: strictest.checklist };
}

// A name for the division no real division has: "Rehearsal", or
// "Rehearsal (practice)" when a real division already has that name.
async function freeName(tx: DbOrTx): Promise<string> {
  for (const name of [REHEARSAL_NAME, `${REHEARSAL_NAME} (practice)`, `${REHEARSAL_NAME} (practice ring check)`]) {
    if (!(await tx.event.findUnique({ where: { tournamentId_name: { tournamentId: TOURNAMENT_ID, name } } }))) return name;
  }
  return `${REHEARSAL_NAME} ${Date.now().toString(36)}`;
}

// Makes the rehearsal division, with a match on every ring the event has.
// Refused once a real division has started (its pools drawn or its bracket
// made): a rehearsal match goes first in each ring's list and would hold up
// the real matches. Returns a line for the desk.
export async function makeRehearsal(db: Db): Promise<string> {
  return db.$transaction(async (tx) => {
    const tournament = await getTournament(tx);
    if (!tournament) throw new HttpError(409, "Set the event up first.");
    if (await tx.event.findFirst({ where: { rehearsal: true }, select: { id: true } })) {
      throw new HttpError(409, "There is a rehearsal division already. Score its match on each ring, or remove the rehearsal to make a new one.");
    }
    const started = await tx.event.count({ where: { ...REAL_DIVISION, OR: [{ pools: { some: {} } }, { advancedAt: { not: null } }] } });
    if (started > 0) {
      throw new HttpError(409, "The divisions have started, so a rehearsal match would hold up real matches on the rings. A rehearsal is for before the day.");
    }
    const settings = await borrowedSettings(tx);
    await ensureRings(tx, tournament.ringCount);
    const division = await tx.event.create({
      data: {
        tournamentId: TOURNAMENT_ID,
        name: await freeName(tx),
        ruleSetId: settings.ruleSetId,
        recordingLevel: settings.recordingLevel,
        format: "poolsOnly",
        gearAtRing: settings.gearAtRing,
        gearChecklist: settings.gearChecklist,
        drawNeedsCheckIn: false,
        rehearsal: true,
      },
    });
    for (let number = 1; number <= tournament.ringCount; number++) {
      const names = practiceNames(number);
      const [red, blue] = await Promise.all(
        [names.red, names.blue].map((name) =>
          tx.person.create({
            // Checked in at the door with no time, so they never show in
            // Recent activity. Their gear passed at the door: a ring that
            // checks gear still checks it, as on the day.
            data: { tournamentId: TOURNAMENT_ID, name, club: REHEARSAL_CLUB, checkedIn: true, checkedInAt: null, rehearsal: true },
          }),
        ),
      );
      await tx.entry.createMany({
        data: [red, blue].map((person) => ({ eventId: division.id, personId: person.id, gearStatus: "passed", gearCheckedWhere: "Rehearsal" })),
      });
      const ring = await tx.ring.findUniqueOrThrow({ where: { tournamentId_number: { tournamentId: TOURNAMENT_ID, number } } });
      // First in the ring's list, so the ring offers it next.
      const first = await tx.match.findFirst({ where: { ringId: ring.id }, orderBy: { position: "asc" }, select: { position: true } });
      await tx.match.create({
        data: {
          eventId: division.id,
          ringId: ring.id,
          ruleSetId: settings.ruleSetId,
          redFighterId: red.id,
          blueFighterId: blue.id,
          position: (first?.position ?? 1) - 1,
        },
      });
    }
    const rings = tournament.ringCount === 1 ? "ring 1" : `each of the ${tournament.ringCount} rings`;
    const gear = settings.gearAtRing === "none" ? "" : settings.gearAtRing === "sticker" ? " the gear sticker check," : " the gear check,";
    return `The rehearsal division is made, with a practice match waiting on ${rings}. Score it at each ring through${gear} the clock, the scoring and the result. Nothing in it shows on the public screens. Remove the rehearsal once every ring is done.`;
  });
}

// What removing the rehearsal would cut short: the rings where its match
// is on now. Empty when nothing is being fought.
export async function rehearsalOnNow(db: DbOrTx): Promise<number[]> {
  const rows = await db.match.findMany({ where: { event: { rehearsal: true }, status: "queued", startedAt: { not: null } }, select: { ring: { select: { number: true } } } });
  return [...new Set(rows.map((row) => row.ring.number))].sort((a, b) => a - b);
}

// Deletes the rehearsal division, its matches and their scores, and its
// made-up people. Real divisions, their matches and their people are never
// touched. Returns a line for the desk.
export async function removeRehearsal(db: Db): Promise<string> {
  return db.$transaction(async (tx) => {
    const divisions = await tx.event.findMany({ where: { rehearsal: true }, select: { id: true } });
    if (divisions.length === 0) throw new HttpError(409, "There is no rehearsal to remove.");
    const ids = divisions.map((division) => division.id);
    // A made-up fighter can only be in the rehearsal's own matches. If one
    // was somehow put in a real match, nothing is removed: that match is
    // real and is kept.
    const inReal = await tx.match.count({ where: { eventId: { notIn: ids }, OR: [{ red: { rehearsal: true } }, { blue: { rehearsal: true } }] } });
    if (inReal > 0) throw new HttpError(409, "A practice fighter is in a match of a real division. Take them out of it first, then remove the rehearsal.");

    const matches = await tx.match.findMany({ where: { eventId: { in: ids } }, select: { status: true, startedAt: true, ring: { select: { number: true } } } });
    const finished = [...new Set(matches.filter((match) => match.status === "finished").map((match) => match.ring.number))];
    const cutShort = [...new Set(matches.filter((match) => match.status === "queued" && match.startedAt !== null).map((match) => match.ring.number))].sort((a, b) => a - b);

    // The guide remembers which rings finished their rehearsal match, so its
    // Rehearsal step stays done once the matches are gone.
    const tournament = await getTournament(tx);
    if (tournament && finished.length > 0) {
      const state = readGuideState(tournament.guideState);
      const rehearsedRings = [...new Set([...state.rehearsedRings, ...finished])].sort((a, b) => a - b);
      await tx.tournament.update({ where: { id: TOURNAMENT_ID }, data: { guideState: JSON.stringify({ ...state, rehearsedRings }) } });
    }

    // Exchanges, penalties and gear checks go with their match or entry.
    await tx.match.deleteMany({ where: { eventId: { in: ids } } });
    await tx.person.deleteMany({ where: { rehearsal: true } });
    await tx.event.deleteMany({ where: { id: { in: ids } } });

    const cut = cutShort.length === 0 ? "" : ` The match on ${cutShort.length === 1 ? `ring ${cutShort[0]}` : `rings ${cutShort.join(", ")}`} was still being fought: its scorekeeper is told the match is gone when it next sends a score.`;
    return `The rehearsal is removed: its division, its ${matches.length === 1 ? "match" : `${matches.length} matches`} and the practice fighters. No real result was touched.${cut}`;
  });
}

// The rehearsal division is made and removed whole, from its own page and
// the guide. The ordinary division actions (draw, add a match, remove the
// division, its rules or day) never offer it; this refuses them if one is
// sent by hand, so the practice match stays as the rehearsal made it.
export async function refuseRehearsalChange(db: DbOrTx, eventId: string | null | undefined): Promise<void> {
  if (!eventId) return;
  const division = await db.event.findUnique({ where: { id: eventId }, select: { rehearsal: true } });
  if (division?.rehearsal) throw new HttpError(409, "The rehearsal division cannot be changed like a real one. Remove the rehearsal and make it again.");
}
