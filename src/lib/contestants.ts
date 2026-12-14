// The spreadsheet layout for people and the divisions they enter, and the
// logic that works out what an import would do before anything is saved.
//
// The layout is one row per person:
//
//   name, club, <one column per division>, hema_ratings_id, tier,
//   ratings_consent, no_photos, checked_in
//
// "checked_in" carries check-in at the door, so a list can be checked in
// from a sign-in sheet. The gear check is not in the file: it is done at the
// door, for each weapon, by looking at the kit, and a cell in a spreadsheet
// cannot stand in for that.
//
// A division column is marked with anything (x, yes, 1) when the person is
// entered in it. Only "name" is needed. The same layout is used for the
// template, for import (a .csv file or rows pasted from a spreadsheet) and
// for export, so a list can be taken out, corrected and put back.
//
// Nothing here touches the data file: planImport takes the text and what is
// already saved, and returns a plan that the desk shows as a preview. No
// server-only imports.
import { parseCsv } from "./csv";
import { csvText, fromCsvText } from "./tournament/results-csv";

export interface ExistingEntry {
  eventId: string;
  tier: string | null;
  status: string;
  // True once the person has been drawn into a pool or a bracket in that
  // division. The import then does not withdraw them: the division's page
  // does, where the organiser chooses what happens to their matches.
  placed?: boolean;
}

export interface ExistingPerson {
  id: string;
  name: string;
  club: string;
  hemaRatingsId: string | null;
  ratingsConsent: boolean | null;
  noPhotos: boolean;
  // Checked in at the door. Left out by callers that do not know.
  checkedIn?: boolean;
  // True once the person has started a match: they then stay checked in.
  hasFought?: boolean;
  entries: ExistingEntry[];
}

export interface ExistingEvent {
  id: string;
  name: string;
}

export type ColumnKind = "name" | "club" | "hema_ratings_id" | "tier" | "ratings_consent" | "no_photos" | "checked_in" | "event" | "unknown";

export interface PlanColumn {
  header: string;
  kind: ColumnKind;
  // The division this column stands for, when kind is "event".
  eventName?: string;
}

export interface PlannedPerson {
  // Line in the file or pasted text, counting the header as line 1.
  line: number;
  action: "add" | "change" | "same";
  // The saved person this row matches, or null for someone new.
  personId: string | null;
  name: string;
  club: string;
  // Values to save. A field that is left out is not touched.
  set: { hemaRatingsId?: string; ratingsConsent?: boolean; noPhotos?: boolean; checkedIn?: boolean };
  // Divisions to enter the person in (or enter again, or change the tier of).
  enter: { event: string; tier: string | null }[];
  // Divisions to withdraw the person from.
  withdraw: string[];
  // What would change, in plain words.
  changes: string[];
}

export interface ImportPlan {
  columns: PlanColumn[];
  // Column headers that match no division and no known column. Each can be
  // created as a division from the preview.
  unmatchedColumns: string[];
  // The unmatched columns the organiser chose to create as divisions.
  eventsToCreate: string[];
  people: PlannedPerson[];
  summary: {
    people: number;
    add: number;
    change: number;
    same: number;
    perEvent: { name: string; count: number }[];
  };
  // Rows that were skipped and values that were ignored, in plain words.
  problems: string[];
  // New people who look like someone else. They are still added: the
  // organiser decides whether they are the same person.
  likelyDuplicates: string[];
  // False when there is nothing that could be saved.
  canApply: boolean;
}

export const MAX_IMPORT_ROWS = 2000;

// ---------------------------------------------------------------------------
// Matching names
// ---------------------------------------------------------------------------

function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// "Pike, Rowan" and "rowan  PIKE" both become "rowan pike".
export function normaliseName(name: string): string {
  let text = name.trim();
  const comma = text.split(",");
  if (comma.length === 2 && comma[0].trim() && comma[1].trim()) text = `${comma[1].trim()} ${comma[0].trim()}`;
  return fold(text)
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normaliseClub(club: string): string {
  return fold(club)
    .replace(/[.,'"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Two rows are the same person when this is the same for both.
export function personKey(name: string, club: string): string {
  return `${normaliseName(name)}|${normaliseClub(club)}`;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = keep;
    }
  }
  return row[b.length];
}

// True when two different names could well be one person: the same surname
// with first names that are the same, a short form of each other ("Rob" and
// "Robert", "R" and "Rowan") or one slip of the keyboard apart.
export function looksLikeSamePerson(nameA: string, nameB: string): boolean {
  const a = normaliseName(nameA).split(" ");
  const b = normaliseName(nameB).split(" ");
  if (a.length < 2 || b.length < 2) return false;
  if (a.join(" ") === b.join(" ")) return false;
  if (a[a.length - 1] !== b[b.length - 1]) return false;
  const [firstA, firstB] = [a[0], b[0]];
  if (firstA === firstB) return true;
  if (firstA.startsWith(firstB) || firstB.startsWith(firstA)) return true;
  const allowed = Math.min(firstA.length, firstB.length) >= 5 ? 2 : 1;
  return editDistance(firstA, firstB) <= allowed;
}

// ---------------------------------------------------------------------------
// Reading the table
// ---------------------------------------------------------------------------

const KNOWN_HEADERS: Record<Exclude<ColumnKind, "event" | "unknown">, string[]> = {
  name: ["name", "fighter", "fighter name", "full name", "contestant", "person"],
  club: ["club", "school", "team", "academy"],
  hema_ratings_id: ["hema ratings id", "hemaratings id", "hema ratings", "ratings id", "hema id"],
  tier: ["tier", "level"],
  ratings_consent: ["ratings consent", "hema ratings consent", "consent"],
  no_photos: ["no photos", "no photo", "no photography"],
  checked_in: ["checked in", "check in", "checkin", "arrived", "here"],
};

// Headers are matched without regard to case, spaces, dashes or underscores.
function normaliseHeader(header: string): string {
  return fold(header)
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NO_WORDS = new Set(["no", "n", "0", "false", "-"]);
const YES_WORDS = new Set(["yes", "y", "1", "true", "x"]);

// A division column counts as marked with anything except a clear "no".
function isMarked(cell: string): boolean {
  const value = cell.trim().toLowerCase();
  return value !== "" && !NO_WORDS.has(value);
}

function detectDelimiter(text: string): string {
  const firstLine = text.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
  const counts = ["\t", ",", ";"].map((mark) => ({ mark, count: firstLine.split(mark).length - 1 }));
  counts.sort((a, b) => b.count - a.count);
  return counts[0].count > 0 ? counts[0].mark : ",";
}

export function readColumns(header: string[], events: ExistingEvent[], eventsToCreate: string[]): PlanColumn[] {
  const eventByName = new Map(events.map((event) => [normaliseHeader(event.name), event.name]));
  const creating = new Map(eventsToCreate.map((name) => [normaliseHeader(name), name.trim()]));
  const used = new Set<string>();
  return header.map((raw) => {
    const text = raw.trim();
    const key = normaliseHeader(text);
    let column: PlanColumn = { header: text, kind: "unknown" };
    const eventName = eventByName.get(key) ?? creating.get(key);
    if (eventName) {
      column = { header: text, kind: "event", eventName };
    } else {
      for (const [kind, names] of Object.entries(KNOWN_HEADERS) as [PlanColumn["kind"], string[]][]) {
        if (names.includes(key)) column = { header: text, kind };
      }
    }
    // The first column of each kind wins. A repeat is ignored.
    const tag = column.kind === "event" ? `event:${column.eventName}` : column.kind;
    if (column.kind !== "unknown" && used.has(tag)) return { header: text, kind: "unknown" as const };
    used.add(tag);
    return column;
  });
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

export function planImport(
  text: string,
  existing: { people: ExistingPerson[]; events: ExistingEvent[] },
  createEvents: string[] = [],
): ImportPlan {
  const plan: ImportPlan = {
    columns: [],
    unmatchedColumns: [],
    eventsToCreate: [],
    people: [],
    summary: { people: 0, add: 0, change: 0, same: 0, perEvent: [] },
    problems: [],
    likelyDuplicates: [],
    canApply: false,
  };

  // A cell this app exported with an apostrophe before a formula character
  // (see exportPeople) is read back without it.
  const table = parseCsv(text, detectDelimiter(text))
    .filter((cells) => cells.some((cell) => cell.trim() !== ""))
    .map((cells) => cells.map(fromCsvText));
  if (table.length === 0) {
    plan.problems.push("There is nothing to read. The first row must name the columns.");
    return plan;
  }

  plan.columns = readColumns(table[0], existing.events, createEvents);
  if (!plan.columns.some((column) => column.kind === "name")) {
    plan.problems.push('The first row must name the columns, and one of them must be "name". Download the template to see the layout.');
    return plan;
  }
  plan.unmatchedColumns = plan.columns.filter((column) => column.kind === "unknown" && column.header !== "").map((column) => column.header);
  const existingEventNames = new Set(existing.events.map((event) => normaliseHeader(event.name)));
  plan.eventsToCreate = plan.columns
    .filter((column) => column.kind === "event" && !existingEventNames.has(normaliseHeader(column.eventName ?? "")))
    .map((column) => column.eventName ?? "");
  for (const header of plan.unmatchedColumns) {
    plan.problems.push(
      `The column "${header}" matches no division and is not one of the known columns, so it was ignored. If it is a division, tick it below to create it.`,
    );
  }

  const at = (kind: ColumnKind) => plan.columns.findIndex((column) => column.kind === kind);
  const nameAt = at("name");
  const clubAt = at("club");
  const idAt = at("hema_ratings_id");
  const tierAt = at("tier");
  const consentAt = at("ratings_consent");
  const photosAt = at("no_photos");
  const checkedInAt = at("checked_in");
  const eventColumns = plan.columns
    .map((column, index) => ({ column, index }))
    .filter(({ column }) => column.kind === "event");

  const eventNameById = new Map(existing.events.map((event) => [event.id, event.name]));
  const savedByKey = new Map<string, ExistingPerson>();
  for (const person of existing.people) savedByKey.set(personKey(person.name, person.club), person);
  const seenInFile = new Map<string, { line: number; name: string }>();
  const perEvent = new Map<string, number>(eventColumns.map(({ column }) => [column.eventName ?? "", 0]));

  for (let index = 1; index < table.length; index++) {
    const cells = table[index];
    const line = index + 1;
    const cell = (position: number) => (position === -1 ? "" : (cells[position] ?? "").replace(/\s+/g, " ").trim());

    const name = cell(nameAt);
    if (!name) {
      plan.problems.push(`Line ${line} has no name and was skipped.`);
      continue;
    }
    if (name.length > 120) {
      plan.problems.push(`Line ${line}: the name is too long and the row was skipped.`);
      continue;
    }
    if (plan.people.length >= MAX_IMPORT_ROWS) {
      plan.problems.push(`Only the first ${MAX_IMPORT_ROWS} people were read. Import the rest separately.`);
      break;
    }
    const club = cell(clubAt).slice(0, 120);
    const key = personKey(name, club);
    const earlier = seenInFile.get(key);
    if (earlier) {
      plan.problems.push(`Line ${line} is the same person as line ${earlier.line} (${earlier.name}) and was skipped.`);
      continue;
    }
    seenInFile.set(key, { line, name });

    const saved = savedByKey.get(key) ?? null;
    const person: PlannedPerson = {
      line,
      action: saved ? "same" : "add",
      personId: saved?.id ?? null,
      name: saved?.name ?? name,
      club: saved?.club ?? club,
      set: {},
      enter: [],
      withdraw: [],
      changes: [],
    };

    // Optional columns. A blank cell leaves the saved value alone.
    const ratingsId = cell(idAt).slice(0, 40);
    if (ratingsId && ratingsId !== (saved?.hemaRatingsId ?? "")) {
      person.set.hemaRatingsId = ratingsId;
      if (saved) person.changes.push(`HEMA Ratings id set to ${ratingsId}`);
    }
    const consent = cell(consentAt).toLowerCase();
    if (consent) {
      if (YES_WORDS.has(consent) || NO_WORDS.has(consent)) {
        const value = YES_WORDS.has(consent);
        if (value !== (saved?.ratingsConsent ?? null)) {
          person.set.ratingsConsent = value;
          if (saved) person.changes.push(value ? "agreed to HEMA Ratings" : "does not agree to HEMA Ratings");
        }
      } else {
        plan.problems.push(`Line ${line}: ratings_consent should be yes or no. "${cell(consentAt)}" was ignored.`);
      }
    }
    const photos = cell(photosAt).toLowerCase();
    if (photos) {
      const value = !NO_WORDS.has(photos);
      if (value !== (saved?.noPhotos ?? false)) {
        person.set.noPhotos = value;
        if (saved) person.changes.push(value ? "asked for no photos" : "photos are now allowed");
      }
    }

    const arrived = cell(checkedInAt).toLowerCase();
    if (arrived) {
      if (YES_WORDS.has(arrived) || NO_WORDS.has(arrived)) {
        const value = YES_WORDS.has(arrived);
        if (value !== (saved?.checkedIn ?? false)) {
          if (!value && saved?.hasFought) {
            plan.problems.push(`Line ${line}: ${saved.name} has already fought, so they stay checked in.`);
          } else {
            person.set.checkedIn = value;
            if (saved) person.changes.push(value ? "checked in" : "no longer checked in");
          }
        }
      } else {
        plan.problems.push(`Line ${line}: checked_in should be yes or no. "${cell(checkedInAt)}" was ignored.`);
      }
    }

    // Division columns. A blank cell means not entered.
    const tier = cell(tierAt).slice(0, 40) || null;
    for (const { column, index: position } of eventColumns) {
      const eventName = column.eventName ?? "";
      const marked = isMarked(cell(position));
      const entry = saved?.entries.find((item) => eventNameById.get(item.eventId) === eventName) ?? null;
      if (marked) {
        perEvent.set(eventName, (perEvent.get(eventName) ?? 0) + 1);
        if (!entry) {
          person.enter.push({ event: eventName, tier });
          if (saved) person.changes.push(`entered in ${eventName}`);
        } else if (entry.status !== "entered") {
          person.enter.push({ event: eventName, tier: tier ?? entry.tier });
          person.changes.push(`entered again in ${eventName}`);
        } else if (tier && tier !== entry.tier) {
          person.enter.push({ event: eventName, tier });
          person.changes.push(`tier in ${eventName} changed to ${tier}`);
        }
      } else if (entry && entry.status === "entered" && entry.placed) {
        plan.problems.push(
          `Line ${line}: ${person.name} has been drawn into a pool or a bracket in ${eventName}, so the import does not withdraw them. Withdraw them on the division's page, where you choose what happens to their matches.`,
        );
      } else if (entry && entry.status === "entered") {
        person.withdraw.push(eventName);
        person.changes.push(`withdrawn from ${eventName}`);
      }
    }

    if (saved && person.changes.length > 0) person.action = "change";
    plan.people.push(person);
  }

  // People who are new but look like someone else: flag, never merge.
  const added = plan.people.filter((person) => person.action === "add");
  for (const person of added) {
    const club = normaliseClub(person.club);
    const savedTwin = existing.people.find(
      (other) => normaliseClub(other.club) === club && looksLikeSamePerson(other.name, person.name),
    );
    const fileTwin = plan.people.find(
      (other) => other.line < person.line && normaliseClub(other.club) === club && looksLikeSamePerson(other.name, person.name),
    );
    const where = person.club ? ` (${person.club})` : "";
    if (savedTwin) {
      plan.likelyDuplicates.push(
        `Line ${person.line}: ${person.name}${where} looks like ${savedTwin.name}, who is already on the list. They will be added as a separate person. If they are the same person, make the name in the file match and check again.`,
      );
    } else if (fileTwin) {
      plan.likelyDuplicates.push(
        `Line ${person.line}: ${person.name}${where} looks like ${fileTwin.name} on line ${fileTwin.line}. They will be kept as two people. If they are the same person, remove one of the rows and check again.`,
      );
    }
  }

  plan.summary = {
    people: plan.people.length,
    add: plan.people.filter((person) => person.action === "add").length,
    change: plan.people.filter((person) => person.action === "change").length,
    same: plan.people.filter((person) => person.action === "same").length,
    perEvent: [...perEvent.entries()].map(([name, count]) => ({ name, count })),
  };
  plan.canApply = plan.summary.add + plan.summary.change > 0 || plan.eventsToCreate.length > 0;
  return plan;
}

// ---------------------------------------------------------------------------
// Writing the layout: the template and the export
// ---------------------------------------------------------------------------

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

// Every cell is written through csvText, so a name, club or division that
// starts like a spreadsheet formula ("=HYPERLINK(...)", "+Formula Club")
// is shown as text and never run when the file is opened.
function csvLine(cells: string[]): string {
  return cells.map((cell) => csvCell(csvText(cell))).join(",");
}

function headerRow(events: ExistingEvent[]): string[] {
  return ["name", "club", ...events.map((event) => event.name), "hema_ratings_id", "tier", "ratings_consent", "no_photos", "checked_in"];
}

// An empty sheet with the right columns for this tournament's divisions.
export function buildTemplate(events: ExistingEvent[]): string {
  return csvLine(headerRow(events)) + "\r\n";
}

// Everyone on the list, in the same layout the import reads.
export function exportPeople(people: ExistingPerson[], events: ExistingEvent[]): string {
  const lines = [csvLine(headerRow(events))];
  for (const person of people) {
    const entered = person.entries.filter((entry) => entry.status === "entered");
    const tiers = new Set(entered.map((entry) => entry.tier ?? ""));
    // The layout has one tier per person. If their divisions differ, the
    // cell is left blank, which the import reads as "leave alone".
    const tier = tiers.size === 1 ? [...tiers][0] : "";
    lines.push(
      csvLine([
        person.name,
        person.club,
        ...events.map((event) => (entered.some((entry) => entry.eventId === event.id) ? "x" : "")),
        person.hemaRatingsId ?? "",
        tier,
        person.ratingsConsent === null ? "" : person.ratingsConsent ? "yes" : "no",
        person.noPhotos ? "yes" : "",
        person.checkedIn === undefined ? "" : person.checkedIn ? "yes" : "no",
      ]),
    );
  }
  return lines.join("\r\n") + "\r\n";
}
