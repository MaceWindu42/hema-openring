// Entrants in: reading the tournament and its entrants from the website,
// previewing what would change, and saving it.
//
// Both reads keep the website's ETag and ask "only if something changed"
// (section 6 of the agreement), so checking again costs a few hundred bytes
// when nothing has.
import type { WebsiteLink } from "@/generated/prisma/client";
import { entrantsAnswer, tournamentAnswer, type EntrantsAnswer, type TournamentAnswer } from "@/lib/website-link/contract";
import { personFields, planEntrants, type EntrantChoices, type EntrantsPlan, type LinkExistingEvent, type LinkExistingPerson } from "@/lib/website-link/entrants";
import { getTournament } from "../auth";
import type { Db, DbOrTx } from "../db";
import { TOURNAMENT_ID, defaultLevel, defaultRuleSetRow } from "../desk";
import { HttpError } from "../http";
import { LinkError, callWebsite, type FetchLike } from "./client";
import { readCommitments } from "./commitments";
import { LINK_ID, fingerprintOf, linkReady, listFingerprint, loadLink } from "./settings";
import { REAL_DIVISION, REAL_PERSON } from "../rehearsal-filter";

function target(link: WebsiteLink, fetch?: FetchLike) {
  return { baseUrl: link.baseUrl, accessCode: link.accessCode, fetch };
}

function requireReady(link: WebsiteLink | null): WebsiteLink {
  if (!linkReady(link)) throw new HttpError(409, "Save the website's address and the access code first.");
  return link;
}

// GET /tournament. Keeps the answer and its tag. "fresh" asks again whatever
// the tag says (the test button).
export async function readTournament(db: DbOrTx, link: WebsiteLink, options: { fetch?: FetchLike; fresh?: boolean } = {}): Promise<TournamentAnswer> {
  const answer = await callWebsite(target(link, options.fetch), "GET", "/tournament", { etag: options.fresh || !link.tournamentBody ? null : link.tournamentEtag });
  let body = link.tournamentBody ?? "";
  if (answer.status !== 304) body = answer.text;
  const parsed = tournamentAnswer.safeParse(JSON.parse(body || "null"));
  if (!parsed.success) throw new LinkError("version", "The website answered, but its tournament was not in the shape the scoring link, version 1, describes. The website may speak a different version.");
  await db.websiteLink.update({
    where: { id: LINK_ID },
    data: { tournamentBody: body, tournamentEtag: answer.status === 304 ? link.tournamentEtag : answer.etag, websiteName: parsed.data.tournament.name.slice(0, 200) },
  });
  return parsed.data;
}

// GET /entrants, the same way. Returns whether the list changed.
export async function readEntrants(db: DbOrTx, link: WebsiteLink, options: { fetch?: FetchLike; now?: Date } = {}): Promise<{ answer: EntrantsAnswer; changed: boolean }> {
  const answer = await callWebsite(target(link, options.fetch), "GET", "/entrants", { etag: link.entrantsBody ? link.entrantsEtag : null });
  const changed = answer.status !== 304 && answer.text !== link.entrantsBody;
  const body = answer.status === 304 ? (link.entrantsBody ?? "") : answer.text;
  const parsed = entrantsAnswer.safeParse(JSON.parse(body || "null"));
  if (!parsed.success) throw new LinkError("version", "The website answered, but its entrant list was not in the shape the scoring link, version 1, describes. The website may speak a different version.");
  await db.websiteLink.update({
    where: { id: LINK_ID },
    data: { entrantsBody: body, entrantsEtag: answer.status === 304 ? link.entrantsEtag : answer.etag, entrantsReadAt: options.now ?? new Date() },
  });
  return { answer: parsed.data, changed };
}

// "Test the link": one fresh read of the tournament, in plain words.
export async function testLink(db: Db, options: { fetch?: FetchLike } = {}): Promise<{ ok: boolean; message: string }> {
  const link = requireReady(await loadLink(db));
  try {
    const tournament = await readTournament(db, link, { fetch: options.fetch, fresh: true });
    const count = tournament.divisions.length;
    await db.websiteLink.update({ where: { id: LINK_ID }, data: { stoppedReason: null } });
    return {
      ok: true,
      message: `Connected to ${tournament.tournament.name.slice(0, 200)}. The website has ${count === 1 ? "1 division" : `${count} divisions`}.${tournament.tournament.cancelled ? " It says the tournament was called off." : ""}`,
    };
  } catch (problem) {
    if (problem instanceof LinkError) return { ok: false, message: problem.message };
    throw problem;
  }
}

async function loadExisting(db: DbOrTx): Promise<{ people: LinkExistingPerson[]; events: LinkExistingEvent[] }> {
  const [people, events] = await Promise.all([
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
      websiteEntrantId: person.websiteEntrantId,
      hemaRatingsId: person.hemaRatingsId,
      ratingsConsent: person.ratingsConsent,
      noPhotos: person.noPhotos,
      checkedIn: person.checkedIn,
      websiteCheckedIn: person.websiteCheckedIn,
      hasFought: person._count.redMatches + person._count.blueMatches > 0,
      entries: person.entries.map((entry) => ({
        eventId: entry.eventId,
        status: entry.status,
        placed: entry.poolId !== null || entry.bracketSlot !== null,
        withdrawnByOrganiser: entry.status === "withdrawn" && entry.withdrawnAt !== null,
      })),
    })),
    events: events.map((event) => ({ id: event.id, name: event.name, websiteDivisionId: event.websiteDivisionId })),
  };
}

function storedAnswers(link: WebsiteLink): { tournament: TournamentAnswer; entrants: EntrantsAnswer; fingerprint: string } {
  const tournament = tournamentAnswer.safeParse(JSON.parse(link.tournamentBody || "null"));
  const entrants = entrantsAnswer.safeParse(JSON.parse(link.entrantsBody || "null"));
  if (!tournament.success || !entrants.success) throw new HttpError(409, "Fetch the entrants from the website first.");
  return { tournament: tournament.data, entrants: entrants.data, fingerprint: fingerprintOf(link.tournamentBody, link.entrantsBody) };
}

export interface EntrantsPreview {
  plan: EntrantsPlan;
  // Says which answers from the website the preview was made from, so a
  // save is refused if they changed in between.
  fingerprint: string;
  readAt: number | null;
}

// "Fetch entrants": reads both lists (unless "again" is false, when the
// organiser only changed a choice in the preview) and works out what would
// change. Nothing is saved but the website's answers.
export async function previewEntrants(db: Db, options: { again: boolean; choices: EntrantChoices; fetch?: FetchLike; now?: Date }): Promise<EntrantsPreview> {
  if (!(await getTournament(db))) throw new HttpError(409, "The event has not been set up yet.");
  let link = requireReady(await loadLink(db));
  if (options.again || !link.tournamentBody || !link.entrantsBody) {
    try {
      await readTournament(db, link, { fetch: options.fetch });
      link = requireReady(await loadLink(db));
      await readEntrants(db, link, { fetch: options.fetch, now: options.now });
      link = requireReady(await loadLink(db));
    } catch (problem) {
      if (problem instanceof LinkError) throw new HttpError(502, problem.message);
      throw problem;
    }
    // The class times too (version 1.1), so they are there before the link
    // is turned on. A problem here is no reason to hold the preview up: the
    // background check asks again.
    try {
      await readCommitments(db, link, { fetch: options.fetch, now: options.now });
      link = requireReady(await loadLink(db));
    } catch (problem) {
      if (!(problem instanceof LinkError)) throw problem;
    }
  }
  const stored = storedAnswers(link);
  const plan = planEntrants(stored.tournament, stored.entrants, await loadExisting(db), options.choices);
  return { plan, fingerprint: stored.fingerprint, readAt: link.entrantsReadAt?.getTime() ?? null };
}

// Saves what the preview showed. The plan is worked out again inside one
// transaction from the same answers, so what is saved is what a fresh
// preview would show.
export async function saveEntrants(db: Db, options: { fingerprint: string; choices: EntrantChoices; now?: Date }): Promise<string> {
  const now = options.now ?? new Date();
  return db.$transaction(
    async (tx) => {
      const link = requireReady(await loadLink(tx));
      const stored = storedAnswers(link);
      if (stored.fingerprint !== options.fingerprint) throw new HttpError(409, "The website's list changed since this preview was made. Fetch the entrants again and check the new preview.");
      const plan = planEntrants(stored.tournament, stored.entrants, await loadExisting(tx), options.choices);
      if (plan.problems.length > 0) throw new HttpError(400, plan.problems[0]);

      const targetId = new Map<string, string>();
      if (plan.create.length > 0) {
        const rules = await defaultRuleSetRow(tx);
        for (const item of plan.create) {
          const created = await tx.event.create({
            data: { tournamentId: TOURNAMENT_ID, name: item.name, ruleSetId: rules.id, recordingLevel: defaultLevel(rules.config), websiteDivisionId: item.websiteId },
          });
          targetId.set(`new:${item.websiteId}`, created.id);
        }
      }
      for (const eventId of plan.unlink) await tx.event.update({ where: { id: eventId }, data: { websiteDivisionId: null } });
      for (const item of plan.link) await tx.event.update({ where: { id: item.eventId }, data: { websiteDivisionId: item.websiteId } });

      let added = 0;
      let changed = 0;
      let entered = 0;
      let withdrawn = 0;
      for (const person of plan.people) {
        let personId = person.personId;
        const set = person.set;
        const arrived = set.checkedIn === undefined ? {} : { checkedInAt: set.checkedIn ? now : null };
        if (personId === null) {
          // Someone new from the website starts with their gear not checked
          // yet, and checked in only if the website says they are.
          const created = await tx.person.create({
            data: {
              tournamentId: TOURNAMENT_ID,
              name: set.name ?? person.name,
              club: set.club ?? person.club,
              websiteEntrantId: person.entrantId,
              hemaRatingsId: set.hemaRatingsId ?? null,
              ratingsConsent: set.ratingsConsent ?? null,
              noPhotos: set.noPhotos ?? false,
              checkedIn: set.checkedIn ?? false,
              websiteCheckedIn: set.websiteCheckedIn ?? false,
              checkedInAt: set.checkedIn ? now : null,
            },
          });
          personId = created.id;
          added += 1;
        } else if (Object.keys(set).length > 0) {
          await tx.person.update({ where: { id: personId }, data: { ...set, ...arrived } });
          if (person.action === "change") changed += 1;
        }
        for (const target of person.enter) {
          const eventId = targetId.get(target) ?? target;
          await tx.entry.upsert({
            where: { eventId_personId: { eventId, personId } },
            create: { eventId, personId, gearStatus: "notYet" },
            update: { status: "entered" },
          });
          entered += 1;
        }
        for (const eventId of person.withdraw) {
          await tx.entry.updateMany({ where: { eventId, personId, status: "entered", poolId: null, bracketSlot: null }, data: { status: "withdrawn" } });
          withdrawn += 1;
        }
      }
      await tx.websiteLink.update({ where: { id: LINK_ID }, data: { entrantsSavedHash: listFingerprint(link.entrantsBody) } });

      const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);
      const parts = [`${people(added)} added`, `${people(changed)} changed`, `${entered} ${entered === 1 ? "entry" : "entries"} made`, `${withdrawn} withdrawn`];
      let message = `Saved from the website: ${parts.join(", ")}.`;
      if (plan.create.length > 0) message += ` New divisions: ${plan.create.map((item) => item.name).join(", ")}.`;
      const linked = plan.link.length + plan.create.length;
      if (linked > 0) message += ` ${linked === 1 ? "1 division is" : `${linked} divisions are`} now linked to the website.`;
      return message;
    },
    { timeout: 60_000 },
  );
}

// The background check: reads the entrant list only if it changed, and
// keeps the website's latest answers for people already linked (their HEMA
// Ratings id, consent, photo request and check-in). Anything else (new
// people, names, entries, withdrawals) waits for the organiser to fetch and
// look at the preview.
export async function refreshLinkedPeople(db: Db, link: WebsiteLink, options: { fetch?: FetchLike; now?: Date } = {}): Promise<number> {
  const { answer, changed } = await readEntrants(db, link, options);
  if (!changed) return 0;
  const existing = await loadExisting(db);
  const byEntrant = new Map(existing.people.filter((person) => person.websiteEntrantId).map((person) => [person.websiteEntrantId as string, person]));
  const linkedDivisions = new Set(existing.events.map((event) => event.websiteDivisionId).filter((id): id is string => id !== null));
  const done = new Set<string>();
  let updated = 0;
  const now = options.now ?? new Date();
  for (const division of answer.divisions) {
    if (!linkedDivisions.has(division.divisionId)) continue;
    for (const entrant of division.entrants) {
      const person = byEntrant.get(entrant.entrantId);
      if (!person || done.has(person.id)) continue;
      done.add(person.id);
      const { set } = personFields(entrant, person);
      if (Object.keys(set).length === 0) continue;
      const arrived = set.checkedIn === undefined ? {} : { checkedInAt: set.checkedIn ? now : null };
      await db.person.update({ where: { id: person.id }, data: { ...set, ...arrived } });
      updated += 1;
    }
  }
  return updated;
}
