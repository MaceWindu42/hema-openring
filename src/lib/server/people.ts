// People and the divisions they enter: adding one by hand, and the
// spreadsheet import, export and template.
//
// A person is saved once however many divisions they enter. Each division
// they are in is a separate entry row.
import {
  buildTemplate,
  exportPeople,
  personKey,
  planImport,
  type ExistingEvent,
  type ExistingPerson,
  type ImportPlan,
} from "@/lib/contestants";
import { getTournament } from "./auth";
import type { Db, DbOrTx } from "./db";
import { TOURNAMENT_ID, defaultLevel, defaultRuleSetRow } from "./desk";
import { HttpError } from "./http";
import { REAL_DIVISION, REAL_PERSON } from "./rehearsal-filter";

async function loadExisting(db: DbOrTx): Promise<{ people: ExistingPerson[]; events: ExistingEvent[] }> {
  const [people, events] = await Promise.all([
    // The rehearsal's practice fighters and division are never matched or
    // offered here (see rehearsal-filter.ts).
    db.person.findMany({
      where: { tournamentId: TOURNAMENT_ID, ...REAL_PERSON },
      orderBy: [{ name: "asc" }, { createdAt: "asc" }],
      include: { entries: true, _count: { select: { redMatches: { where: { startedAt: { not: null } } }, blueMatches: { where: { startedAt: { not: null } } } } } },
    }),
    db.event.findMany({ where: { tournamentId: TOURNAMENT_ID, ...REAL_DIVISION }, orderBy: { createdAt: "asc" } }),
  ]);
  return {
    people: people.map((person) => ({
      id: person.id,
      name: person.name,
      club: person.club,
      hemaRatingsId: person.hemaRatingsId,
      ratingsConsent: person.ratingsConsent,
      noPhotos: person.noPhotos,
      checkedIn: person.checkedIn,
      hasFought: person._count.redMatches + person._count.blueMatches > 0,
      entries: person.entries.map((entry) => ({
        eventId: entry.eventId,
        tier: entry.tier,
        status: entry.status,
        placed: entry.poolId !== null || entry.bracketSlot !== null,
      })),
    })),
    events: events.map((event) => ({ id: event.id, name: event.name })),
  };
}

export async function addPerson(db: Db, input: { name: string; club: string; eventId?: string | null }): Promise<void> {
  if (!(await getTournament(db))) throw new HttpError(409, "The event has not been set up yet.");
  const all = await db.person.findMany({ where: { tournamentId: TOURNAMENT_ID, ...REAL_PERSON } });
  const key = personKey(input.name, input.club);
  let person = all.find((row) => personKey(row.name, row.club) === key);
  if (person && !input.eventId) throw new HttpError(409, "That person is already on the list.");
  if (input.eventId && (await db.event.findUnique({ where: { id: input.eventId }, select: { rehearsal: true } }))?.rehearsal) {
    throw new HttpError(409, "The rehearsal has its own practice fighters. Nobody else can be entered in it.");
  }
  if (!person) {
    // Someone added from this version on starts not checked in.
    person = await db.person.create({ data: { tournamentId: TOURNAMENT_ID, name: input.name, club: input.club, checkedIn: false } });
  }
  if (input.eventId) {
    const event = await db.event.findUnique({ where: { id: input.eventId } });
    if (!event) throw new HttpError(400, "That division no longer exists.");
    await db.entry.upsert({
      where: { eventId_personId: { eventId: event.id, personId: person.id } },
      create: { eventId: event.id, personId: person.id, gearStatus: "notYet" },
      update: { status: "entered" },
    });
  }
}

// Enters people in one division: people already in the event, by id, and
// new people by name and club (someone already on the list with the same
// name and club is entered rather than added twice). Someone withdrawn from
// the division stays withdrawn: taking a withdrawal back is done on the
// division's page. Returns how many were newly entered.
export const ENTER_AT_ONCE = 500;
export async function enterPeople(db: Db, eventId: string, input: { personIds: string[]; added: { name: string; club: string }[] }): Promise<number> {
  if (input.personIds.length + input.added.length > ENTER_AT_ONCE) throw new HttpError(400, `Enter up to ${ENTER_AT_ONCE} people at once.`);
  return db.$transaction(async (tx) => {
    const event = await tx.event.findUnique({ where: { id: eventId }, include: { entries: { select: { personId: true } } } });
    if (!event) throw new HttpError(404, "That division no longer exists.");
    if (event.rehearsal) throw new HttpError(409, "The rehearsal has its own practice fighters. Nobody else can be entered in it.");
    const already = new Set(event.entries.map((entry) => entry.personId));
    const everyone = await tx.person.findMany({ where: { tournamentId: TOURNAMENT_ID, ...REAL_PERSON } });
    const byKey = new Map(everyone.map((person) => [personKey(person.name, person.club), person.id]));
    const known = new Set(everyone.map((person) => person.id));
    const ids: string[] = [];
    for (const id of input.personIds) {
      if (!known.has(id)) throw new HttpError(400, "One of those people is no longer on the list. Look again.");
      ids.push(id);
    }
    for (const person of input.added) {
      const name = person.name.replace(/\s+/g, " ").trim();
      const club = person.club.replace(/\s+/g, " ").trim();
      if (!name) continue;
      const key = personKey(name, club);
      let id = byKey.get(key);
      if (!id) {
        // Someone added from this version on starts not checked in.
        id = (await tx.person.create({ data: { tournamentId: TOURNAMENT_ID, name, club, checkedIn: false } })).id;
        byKey.set(key, id);
      }
      ids.push(id);
    }
    let count = 0;
    for (const personId of new Set(ids)) {
      if (already.has(personId)) continue;
      await tx.entry.create({ data: { eventId, personId, gearStatus: "notYet" } });
      already.add(personId);
      count++;
    }
    return count;
  });
}

// Corrects a person from the desk: their name, club and HEMA Ratings id,
// and the divisions they are entered in. "divisionIds" is every division
// they should be entered in afterwards. An entry already drawn into pools
// or a bracket, or listed in a match, cannot be taken away here: that is a
// withdrawal, on the division's page. A withdrawn entry is left as it is.
export async function updatePerson(
  db: Db,
  input: { personId: string; name: string; club: string; hemaRatingsId?: string | null; divisionIds: string[] },
): Promise<string> {
  const name = input.name.trim();
  const club = input.club.trim();
  if (!name) throw new HttpError(400, "Give the person a name.");
  return db.$transaction(async (tx) => {
    const person = await tx.person.findUnique({ where: { id: input.personId }, include: { entries: { include: { event: true } } } });
    if (!person || person.tournamentId !== TOURNAMENT_ID || person.rehearsal) throw new HttpError(404, "That person is no longer on the list.");
    const key = personKey(name, club);
    const others = await tx.person.findMany({ where: { tournamentId: TOURNAMENT_ID, id: { not: person.id }, ...REAL_PERSON }, select: { name: true, club: true } });
    if (others.some((other) => personKey(other.name, other.club) === key)) {
      throw new HttpError(409, `Someone called ${name}${club ? ` from ${club}` : ""} is already on the list.`);
    }
    const wanted = new Set(input.divisionIds);
    const events = await tx.event.findMany({ where: { tournamentId: TOURNAMENT_ID, id: { in: [...wanted] }, ...REAL_DIVISION }, select: { id: true } });
    if (events.length !== wanted.size) throw new HttpError(400, "One of those divisions no longer exists. Reload the page and try again.");

    // Entries to take away: entered, not wanted any more.
    for (const entry of person.entries) {
      if (entry.status !== "entered" || wanted.has(entry.eventId)) continue;
      const placed = entry.poolId !== null || entry.bracketSlot !== null;
      const matched = await tx.match.count({ where: { eventId: entry.eventId, OR: [{ redFighterId: person.id }, { blueFighterId: person.id }] } });
      if (placed || matched > 0) {
        throw new HttpError(409, `${person.name} is already drawn into ${entry.event.name}, so they cannot be taken out here. Withdraw them on the division's page instead.`);
      }
      await tx.entry.delete({ where: { id: entry.id } });
    }
    // Entries to add.
    for (const eventId of wanted) {
      if (person.entries.some((entry) => entry.eventId === eventId)) continue;
      await tx.entry.create({ data: { eventId, personId: person.id, gearStatus: "notYet" } });
    }
    const ratings = input.hemaRatingsId === undefined ? undefined : (input.hemaRatingsId ?? "").trim() || null;
    await tx.person.update({ where: { id: person.id }, data: { name, club, ...(ratings === undefined ? {} : { hemaRatingsId: ratings }) } });
    return `${name} is saved. Every screen shows the change within a few seconds.`;
  });
}

export async function removePerson(db: Db, personId: string): Promise<void> {
  const used = await db.match.count({ where: { OR: [{ redFighterId: personId }, { blueFighterId: personId }] } });
  if (used > 0) throw new HttpError(409, "This person is in a match, so they cannot be removed.");
  const placed = await db.entry.count({ where: { personId, OR: [{ poolId: { not: null } }, { bracketSlot: { not: null } }] } });
  if (placed > 0) throw new HttpError(409, "This person has been drawn into a pool or a bracket, so they cannot be removed.");
  await db.person.deleteMany({ where: { id: personId } });
}

// Works out what an import would do. Nothing is saved.
export async function previewImport(db: Db, text: string, createEvents: string[]): Promise<ImportPlan> {
  if (!(await getTournament(db))) throw new HttpError(409, "The event has not been set up yet.");
  return planImport(text, await loadExisting(db), createEvents);
}

// Saves an import. The plan is worked out again from the text and from what
// is saved at this moment, inside one transaction, so what is saved is
// always what a fresh preview would show.
export async function applyImport(db: Db, text: string, createEvents: string[]): Promise<ImportPlan> {
  if (!(await getTournament(db))) throw new HttpError(409, "The event has not been set up yet.");
  return db.$transaction(
    async (tx) => {
      const existing = await loadExisting(tx);
      const plan = planImport(text, existing, createEvents);
      if (!plan.canApply) return plan;

      const eventIdByName = new Map(existing.events.map((event) => [event.name, event.id]));
      if (plan.eventsToCreate.length > 0) {
        const rules = await defaultRuleSetRow(tx);
        for (const name of plan.eventsToCreate) {
          const created = await tx.event.create({
            data: { tournamentId: TOURNAMENT_ID, name, ruleSetId: rules.id, recordingLevel: defaultLevel(rules.config) },
          });
          eventIdByName.set(name, created.id);
        }
      }

      for (const person of plan.people) {
        if (person.action === "same") continue;
        let personId = person.personId;
        if (personId === null) {
          // Someone added from this version on starts not checked in,
          // unless the file says they are.
          const created = await tx.person.create({
            data: {
              tournamentId: TOURNAMENT_ID,
              name: person.name,
              club: person.club,
              checkedIn: false,
              ...person.set,
              checkedInAt: person.set.checkedIn ? new Date() : null,
            },
          });
          personId = created.id;
        } else if (Object.keys(person.set).length > 0) {
          const arrived = person.set.checkedIn === undefined ? {} : { checkedInAt: person.set.checkedIn ? new Date() : null };
          await tx.person.update({ where: { id: personId }, data: { ...person.set, ...arrived } });
        }
        for (const entry of person.enter) {
          const eventId = eventIdByName.get(entry.event);
          if (!eventId) continue;
          await tx.entry.upsert({
            where: { eventId_personId: { eventId, personId } },
            create: { eventId, personId, tier: entry.tier, gearStatus: "notYet" },
            update: { status: "entered", tier: entry.tier },
          });
        }
        for (const eventName of person.withdraw) {
          const eventId = eventIdByName.get(eventName);
          if (!eventId) continue;
          await tx.entry.updateMany({ where: { eventId, personId }, data: { status: "withdrawn" } });
        }
      }
      return plan;
    },
    { timeout: 60_000 },
  );
}

// A short account of a saved import for the desk to show.
export function describeImport(plan: ImportPlan): string {
  if (!plan.canApply) return "Nothing needed saving: everyone in the file is already on the list as written.";
  const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);
  const parts = [`${people(plan.summary.add)} added`, `${people(plan.summary.change)} changed`, `${people(plan.summary.same)} left as they were`];
  let message = `Saved: ${parts.join(", ")}.`;
  if (plan.eventsToCreate.length > 0) message += ` New divisions: ${plan.eventsToCreate.join(", ")}.`;
  return message;
}

export async function templateCsv(db: Db): Promise<string> {
  return buildTemplate((await loadExisting(db)).events);
}

export async function exportCsv(db: Db): Promise<string> {
  const existing = await loadExisting(db);
  return exportPeople(existing.people, existing.events);
}
