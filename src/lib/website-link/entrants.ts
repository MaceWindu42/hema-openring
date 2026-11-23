// What fetching the entrant list from a club website would do, worked out
// before anything is saved, the way the spreadsheet import is (see
// src/lib/contestants.ts, whose name matching this reuses).
//
// The website lists each division with its entrants. Somebody in three
// divisions appears three times with the same entrantId, which is kept on
// the person here, so a second fetch updates them instead of adding them
// again. Someone already on the list from a spreadsheet or by hand is found
// by name and club, the same way the import finds them, and linked.
//
// How the website's statuses are taken:
//   confirmed         entered
//   awaiting_payment  shown, and entered only if the organiser ticks them
//   withdrawn         withdrawn, unless they have been drawn into a pool or
//                     a bracket: then the organiser is told, and withdraws
//                     them on the division's page where their matches are
//                     dealt with
//
// Pure: no database, no network, no server-only imports.
import { looksLikeSamePerson, normaliseClub, personKey } from "@/lib/contestants";
import { consentFromWebsite, type EntrantsAnswer, type TournamentAnswer, type WebsiteEntrant } from "./contract";

export interface LinkExistingEntry {
  eventId: string;
  status: string;
  // Drawn into a pool or a bracket in that division.
  placed: boolean;
  // Withdrawn by the organiser on the division's page (with a reason).
  withdrawnByOrganiser: boolean;
}

export interface LinkExistingPerson {
  id: string;
  name: string;
  club: string;
  websiteEntrantId: string | null;
  hemaRatingsId: string | null;
  ratingsConsent: boolean | null;
  noPhotos: boolean;
  checkedIn: boolean;
  websiteCheckedIn: boolean | null;
  hasFought: boolean;
  entries: LinkExistingEntry[];
}

export interface LinkExistingEvent {
  id: string;
  name: string;
  websiteDivisionId: string | null;
}

// What the organiser chose in the preview.
export interface EntrantChoices {
  // For each website division id: "skip", "new" (make a division for it),
  // or the id of a division here. Left out: the suggestion.
  divisions?: Record<string, string>;
  // Places held for people still paying, ticked to enter them anyway, as
  // "entrantId|divisionId".
  include?: string[];
}

export interface PlannedDivision {
  websiteId: string;
  name: string;
  // Entrants listed, not counting withdrawn ones.
  entrants: number;
  // "skip", "new" or a division id here.
  choice: string;
  // The division here whose name matches, when there is one.
  suggestion: string | null;
  // The division here linked to it before this fetch.
  linkedTo: string | null;
  // The name a new division would be made with.
  newName: string;
}

export interface PersonFields {
  name?: string;
  club?: string;
  websiteEntrantId?: string;
  hemaRatingsId?: string;
  ratingsConsent?: boolean;
  noPhotos?: boolean;
  checkedIn?: boolean;
  websiteCheckedIn?: boolean;
}

export interface PlannedLinkPerson {
  entrantId: string;
  // The person here, or null for someone new.
  personId: string | null;
  action: "add" | "change" | "same";
  name: string;
  club: string;
  // Values to save. A field left out is not touched. Some changes are
  // quiet (what the website last said about check-in) and make no "change".
  set: PersonFields;
  // Divisions to enter them in: a division id here, or "new:<website id>".
  enter: string[];
  // Division ids here to withdraw them from.
  withdraw: string[];
  // What would change, in plain words.
  changes: string[];
}

export interface AwaitingPlace {
  key: string;
  name: string;
  club: string;
  division: string;
  included: boolean;
}

export interface EntrantsPlan {
  tournamentName: string;
  divisions: PlannedDivision[];
  // Divisions here, to choose from.
  events: { id: string; name: string }[];
  // Links to make and to take away, and divisions to make.
  link: { eventId: string; websiteId: string }[];
  unlink: string[];
  create: { websiteId: string; name: string }[];
  people: PlannedLinkPerson[];
  awaiting: AwaitingPlace[];
  // Things the organiser should know, in plain words. Nothing is done
  // about them here.
  notes: string[];
  likelyDuplicates: string[];
  // Choices that cannot be saved as they are.
  problems: string[];
  summary: { add: number; change: number; same: number; newEntries: number; withdrawals: number; awaiting: number };
  perDivision: { name: string; enter: number; withdraw: number }[];
  canApply: boolean;
}

const fold = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export const includeKey = (entrantId: string, divisionId: string) => `${entrantId}|${divisionId}`;
const NEW_PREFIX = "new:";
export const newTarget = (websiteId: string) => `${NEW_PREFIX}${websiteId}`;

// The fields the website keeps up to date for someone already linked:
// their HEMA Ratings id, their consent, their photo request and whether they
// are checked in. The latest list wins (section 7 of the agreement), except
// that a blank id or "not asked" never wipes what is known here.
//
// Check-in is agreed three ways: "websiteCheckedIn" is what the website
// last said (or was last told). When the website's answer changed since,
// and the door has not changed it here meanwhile, the website's answer is
// taken. When the door changed it here, the door's answer stands and is
// sent to the website. Someone who has fought always stays checked in.
export function personFields(entrant: WebsiteEntrant, person: LinkExistingPerson | null): { set: PersonFields; changes: string[] } {
  const set: PersonFields = {};
  const changes: string[] = [];
  const ratingsId = (entrant.hemaRatingsId ?? "").trim().slice(0, 40);
  const consent = consentFromWebsite(entrant.ratingsConsent);
  const noPhotos = entrant.noPhotos === true;
  const said = entrant.checkedIn === true;
  if (!person) {
    if (ratingsId) set.hemaRatingsId = ratingsId;
    if (consent !== null) set.ratingsConsent = consent;
    set.noPhotos = noPhotos;
    set.checkedIn = said;
    set.websiteCheckedIn = said;
    return { set, changes };
  }
  if (ratingsId && ratingsId !== (person.hemaRatingsId ?? "")) {
    set.hemaRatingsId = ratingsId;
    changes.push(`HEMA Ratings id set to ${ratingsId}`);
  }
  if (consent !== null && consent !== person.ratingsConsent) {
    set.ratingsConsent = consent;
    changes.push(consent ? "agreed to HEMA Ratings" : "asked to be anonymous on HEMA Ratings");
  }
  if (noPhotos !== person.noPhotos) {
    set.noPhotos = noPhotos;
    changes.push(noPhotos ? "asked for no photos" : "photos are now allowed");
  }
  const last = person.websiteCheckedIn;
  let here = person.checkedIn;
  if (last === null) here = person.checkedIn || said;
  else if (said !== last && person.checkedIn === last) here = said;
  if (!here && person.checkedIn && person.hasFought) here = true;
  if (here !== person.checkedIn) {
    set.checkedIn = here;
    changes.push(here ? "checked in, as the website says" : "no longer checked in, as the website says");
  }
  if (said !== last) set.websiteCheckedIn = said;
  return { set, changes };
}

export function planEntrants(
  tournament: TournamentAnswer,
  entrants: EntrantsAnswer,
  existing: { people: LinkExistingPerson[]; events: LinkExistingEvent[] },
  choices: EntrantChoices = {},
): EntrantsPlan {
  const plan: EntrantsPlan = {
    tournamentName: tournament.tournament.name,
    divisions: [],
    events: existing.events.map((event) => ({ id: event.id, name: event.name })),
    link: [],
    unlink: [],
    create: [],
    people: [],
    awaiting: [],
    notes: [],
    likelyDuplicates: [],
    problems: [],
    summary: { add: 0, change: 0, same: 0, newEntries: 0, withdrawals: 0, awaiting: 0 },
    perDivision: [],
    canApply: false,
  };
  if (tournament.tournament.cancelled) plan.notes.push("The website says this tournament was called off, and everybody has been withdrawn.");

  // -------------------------------------------------------------------------
  // Divisions: which division here each website division goes to.
  // -------------------------------------------------------------------------
  const eventById = new Map(existing.events.map((event) => [event.id, event]));
  const listed = new Map(entrants.divisions.map((item) => [item.divisionId, item.entrants]));
  const usedNames = new Set(existing.events.map((event) => fold(event.name)));
  const suggested = new Set<string>();
  const targetOf = new Map<string, string | null>();
  for (const division of tournament.divisions) {
    const linked = existing.events.find((event) => event.websiteDivisionId === division.id) ?? null;
    const byName = existing.events.find((event) => fold(event.name) === fold(division.name) && (event.websiteDivisionId === null || event.websiteDivisionId === division.id)) ?? null;
    const suggestion = linked?.id ?? (byName && !suggested.has(byName.id) ? byName.id : null);
    if (suggestion) suggested.add(suggestion);
    let choice = choices.divisions?.[division.id] ?? suggestion ?? "new";
    if (choice !== "skip" && choice !== "new" && !eventById.has(choice)) choice = suggestion ?? "new";
    let newName = division.name.replace(/\s+/g, " ").trim().slice(0, 80) || "Website division";
    if (choice === "new") {
      if (usedNames.has(fold(newName))) {
        const base = `${newName.slice(0, 70)} (website)`;
        let candidate = base;
        for (let number = 2; usedNames.has(fold(candidate)); number++) candidate = `${base} ${number}`;
        newName = candidate;
      }
      usedNames.add(fold(newName));
    }
    plan.divisions.push({
      websiteId: division.id,
      name: division.name,
      entrants: (listed.get(division.id) ?? []).filter((item) => item.status !== "withdrawn").length,
      choice,
      suggestion: byName?.id ?? linked?.id ?? null,
      linkedTo: linked?.id ?? null,
      newName,
    });
    targetOf.set(division.id, choice === "skip" ? null : choice === "new" ? newTarget(division.id) : choice);
  }

  const chosenBy = new Map<string, string[]>();
  for (const division of plan.divisions) {
    if (division.choice === "skip" || division.choice === "new") continue;
    chosenBy.set(division.choice, [...(chosenBy.get(division.choice) ?? []), division.name]);
  }
  for (const [eventId, names] of chosenBy) {
    if (names.length > 1) plan.problems.push(`${names.join(" and ")} are both set to go into ${eventById.get(eventId)?.name}. Choose a different division for one of them.`);
  }

  for (const division of plan.divisions) {
    if (division.choice === "new") plan.create.push({ websiteId: division.websiteId, name: division.newName });
    else if (division.choice !== "skip" && eventById.get(division.choice)?.websiteDivisionId !== division.websiteId) {
      plan.link.push({ eventId: division.choice, websiteId: division.websiteId });
    }
  }
  const onWebsite = new Set(tournament.divisions.map((division) => division.id));
  for (const event of existing.events) {
    if (event.websiteDivisionId === null) continue;
    if (!onWebsite.has(event.websiteDivisionId)) {
      plan.notes.push(`${event.name} is linked to a division that is no longer on the website. Its results are still sent, and the website may refuse them.`);
      continue;
    }
    const stays = plan.divisions.some((division) => division.websiteId === event.websiteDivisionId && division.choice === event.id);
    if (!stays) plan.unlink.push(event.id);
  }

  const targetName = (target: string) => {
    if (target.startsWith(NEW_PREFIX)) return plan.create.find((item) => newTarget(item.websiteId) === target)?.name ?? "a new division";
    return eventById.get(target)?.name ?? "a division";
  };

  // -------------------------------------------------------------------------
  // People
  // -------------------------------------------------------------------------
  const byEntrantId = new Map(existing.people.filter((person) => person.websiteEntrantId).map((person) => [person.websiteEntrantId as string, person]));
  const unlinkedByKey = new Map<string, LinkExistingPerson>();
  for (const person of existing.people) if (!person.websiteEntrantId) unlinkedByKey.set(personKey(person.name, person.club), person);
  const claimed = new Set<string>();
  const include = new Set(choices.include ?? []);

  // Each person once, with every division they are listed in.
  const rows = new Map<string, { entrant: WebsiteEntrant; places: { websiteId: string; status: string }[] }>();
  for (const division of tournament.divisions) {
    if (targetOf.get(division.id) === null) continue;
    for (const entrant of listed.get(division.id) ?? []) {
      const found = rows.get(entrant.entrantId) ?? { entrant, places: [] };
      found.places.push({ websiteId: division.id, status: entrant.status });
      rows.set(entrant.entrantId, found);
    }
  }

  const perDivision = new Map<string, { enter: number; withdraw: number }>();
  const count = (target: string, what: "enter" | "withdraw") => {
    const name = targetName(target);
    const item = perDivision.get(name) ?? { enter: 0, withdraw: 0 };
    item[what] += 1;
    perDivision.set(name, item);
  };

  for (const { entrant, places } of rows.values()) {
    const name = entrant.displayName.replace(/\s+/g, " ").trim().slice(0, 120);
    const club = (entrant.club ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!name) {
      plan.notes.push(`An entrant with no name was left out (website id ${entrant.entrantId.slice(0, 40)}).`);
      continue;
    }
    let saved = byEntrantId.get(entrant.entrantId) ?? null;
    let matchedByName = false;
    if (!saved) {
      const twin = unlinkedByKey.get(personKey(name, club));
      if (twin && !claimed.has(twin.id)) {
        saved = twin;
        matchedByName = true;
      }
    }
    if (saved) claimed.add(saved.id);

    const person: PlannedLinkPerson = {
      entrantId: entrant.entrantId,
      personId: saved?.id ?? null,
      action: saved ? "same" : "add",
      name: saved?.name ?? name,
      club: saved?.club ?? club,
      set: {},
      enter: [],
      withdraw: [],
      changes: [],
    };
    const fields = personFields(entrant, saved);
    person.set = { ...fields.set };
    person.changes.push(...fields.changes);
    if (saved) {
      if (matchedByName) {
        person.set.websiteEntrantId = entrant.entrantId;
        person.changes.unshift("found on the website by name and club, and linked to it");
      }
      if (saved.name !== name) {
        person.set.name = name;
        person.changes.push(`name changed from ${saved.name} to ${name}`);
        person.name = name;
      }
      if (saved.club !== club) {
        person.set.club = club;
        person.changes.push(club ? `club changed to ${club}` : "club removed");
        person.club = club;
      }
    } else {
      person.set = { ...person.set, name, club, websiteEntrantId: entrant.entrantId };
    }

    for (const place of places) {
      const target = targetOf.get(place.websiteId);
      if (!target) continue;
      const division = targetName(target);
      const entry = saved && !target.startsWith(NEW_PREFIX) ? (saved.entries.find((item) => item.eventId === target) ?? null) : null;
      const enter = () => {
        if (!entry) {
          person.enter.push(target);
          person.changes.push(`entered in ${division}`);
          count(target, "enter");
        } else if (entry.status !== "entered") {
          if (entry.withdrawnByOrganiser) {
            plan.notes.push(
              `${person.name} was withdrawn from ${division} here, and the website lists them as entered. Nothing was changed: take the withdrawal back on the division's page if they are fencing.`,
            );
          } else {
            person.enter.push(target);
            person.changes.push(`entered again in ${division}`);
            count(target, "enter");
          }
        }
      };
      if (place.status === "confirmed") {
        enter();
      } else if (place.status === "awaiting_payment") {
        const key = includeKey(entrant.entrantId, place.websiteId);
        if (entry?.status === "entered") continue;
        const included = include.has(key);
        plan.awaiting.push({ key, name: person.name, club: person.club, division, included });
        if (included) enter();
      } else if (place.status === "withdrawn") {
        if (!entry || entry.status !== "entered") continue;
        if (entry.placed) {
          plan.notes.push(
            `The website says ${person.name} withdrew from ${division}, and they have been drawn into a pool or a bracket here, so they were not withdrawn. Withdraw them on the division's page, where you choose what happens to their matches.`,
          );
        } else {
          person.withdraw.push(target);
          person.changes.push(`withdrawn from ${division}`);
          count(target, "withdraw");
        }
      } else {
        plan.notes.push(`${person.name} in ${division} has a status this version does not know ("${place.status.slice(0, 30)}"). They were left as they are.`);
      }
    }

    // Someone new is only added when they are entered somewhere.
    if (!saved && person.enter.length === 0) continue;
    const visible = saved ? person.changes.length > 0 : true;
    person.action = saved ? (visible ? "change" : "same") : "add";
    plan.people.push(person);
  }

  // Linked people the website no longer lists in a linked division.
  for (const event of existing.events) {
    if (event.websiteDivisionId === null || plan.unlink.includes(event.id) || !onWebsite.has(event.websiteDivisionId)) continue;
    const there = new Set((listed.get(event.websiteDivisionId) ?? []).map((item) => item.entrantId));
    for (const person of existing.people) {
      if (!person.websiteEntrantId || there.has(person.websiteEntrantId)) continue;
      if (person.entries.some((entry) => entry.eventId === event.id && entry.status === "entered")) {
        plan.notes.push(`${person.name} is no longer on the website's list for ${event.name}. Nothing was changed: withdraw them on the division's page if they are not fencing.`);
      }
    }
  }

  for (const person of plan.people) {
    if (person.action !== "add") continue;
    const club = normaliseClub(person.club);
    const twin = existing.people.find((other) => !claimed.has(other.id) && normaliseClub(other.club) === club && looksLikeSamePerson(other.name, person.name));
    if (twin) {
      plan.likelyDuplicates.push(
        `${person.name}${person.club ? ` (${person.club})` : ""} looks like ${twin.name}, who is already on the list. They will be added as a separate person. If they are the same person, correct the name here or on the website and fetch again.`,
      );
    }
  }

  plan.summary = {
    add: plan.people.filter((person) => person.action === "add").length,
    change: plan.people.filter((person) => person.action === "change").length,
    same: plan.people.filter((person) => person.action === "same").length,
    newEntries: plan.people.reduce((sum, person) => sum + person.enter.length, 0),
    withdrawals: plan.people.reduce((sum, person) => sum + person.withdraw.length, 0),
    awaiting: plan.awaiting.filter((item) => !item.included).length,
  };
  plan.perDivision = [...perDivision.entries()].map(([name, item]) => ({ name, ...item }));
  const somethingToSave =
    plan.summary.add + plan.summary.change > 0 ||
    plan.people.some((person) => Object.keys(person.set).length > 0) ||
    plan.link.length + plan.unlink.length + plan.create.length > 0;
  plan.canApply = plan.problems.length === 0 && somethingToSave;
  return plan;
}
