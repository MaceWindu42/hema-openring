// Who the check-in page lists: a search on name and club, one division or
// all, and everyone, those not checked in, or those whose gear still needs
// checking. With the counts for what is listed.
//
// No server-only imports: used by pages in the browser as well.
import type { GearStatus } from "./check-in";

export type CheckInShow = "everyone" | "notCheckedIn" | "gearToCheck";

export const CHECK_IN_SHOWS: { id: CheckInShow; label: string }[] = [
  { id: "everyone", label: "Everyone" },
  { id: "notCheckedIn", label: "Not checked in" },
  { id: "gearToCheck", label: "Gear to check" },
];

export function isCheckInShow(value: string | null | undefined): value is CheckInShow {
  return CHECK_IN_SHOWS.some((item) => item.id === value);
}

// Lower case with accents taken off, so "ines" finds "Inês".
export function foldText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export interface FilterPerson {
  name: string;
  club: string;
  checkedIn: boolean;
  entries: { divisionId: string; status: "entered" | "withdrawn"; gear: GearStatus; gearHeld?: boolean }[];
}

export interface CheckInFilter {
  search: string;
  show: CheckInShow;
  // A division's id, or "all".
  division: string;
}

// The entries that count for the filter: entered (not withdrawn), in the
// chosen division or any.
function entriesFor<T extends FilterPerson>(person: T, division: string): T["entries"] {
  return person.entries.filter((entry) => entry.status === "entered" && (division === "all" || entry.divisionId === division));
}

// A gear check still to do: an entry of a person who is checked in, whose
// gear is not passed, or was sent back to the gear table from a ring. The
// desk's Today page counts the same thing (checked in, less gear passed).
// Someone not checked in yet is under "Not checked in" instead.
function gearToCheck(entry: FilterPerson["entries"][number]): boolean {
  return entry.gear !== "passed" || entry.gearHeld === true;
}

// "1 gear check to do", "4 gear checks to do", "No gear checks to do".
export function gearChecksText(count: number): string {
  if (count === 0) return "No gear checks to do";
  return count === 1 ? "1 gear check to do" : `${count} gear checks to do`;
}

export function filterPeople<T extends FilterPerson>(people: readonly T[], filter: CheckInFilter): T[] {
  const words = foldText(filter.search).split(/\s+/).filter(Boolean);
  return people.filter((person) => {
    const entries = entriesFor(person, filter.division);
    if (filter.division !== "all" && entries.length === 0) return false;
    const text = foldText(`${person.name} ${person.club}`);
    if (!words.every((word) => text.includes(word))) return false;
    // Someone withdrawn from every division listed is not still to come.
    if (filter.show === "notCheckedIn") return !person.checkedIn && entries.length > 0;
    if (filter.show === "gearToCheck") return person.checkedIn && entries.some(gearToCheck);
    return true;
  });
}

// The counts for the people listed: how many, how many are checked in, and
// for the entries of those checked in (in the chosen division, or all),
// gear passed and gear checks still to do. Only people still entered (in
// the chosen division, or any) count: someone withdrawn from everything is
// listed, marked withdrawn, but is not expected at the door. Today counts
// the same way, so both pages give the same "checked in" figures.
export function checkInCounts(people: readonly FilterPerson[], division: string): { people: number; checkedIn: number; gearPassed: number; gearToCheck: number } {
  const counted = people.filter((person) => entriesFor(person, division).length > 0);
  let gearPassed = 0;
  let toCheck = 0;
  for (const person of counted) {
    if (!person.checkedIn) continue;
    for (const entry of entriesFor(person, division)) {
      if (gearToCheck(entry)) toCheck += 1;
      else gearPassed += 1;
    }
  }
  return { people: counted.length, checkedIn: counted.filter((person) => person.checkedIn).length, gearPassed, gearToCheck: toCheck };
}

// The order at the door: the people who still need something first (not
// checked in, or checked in with a gear check to do), then everyone who is
// done. Each group keeps the order it came in, so the list does not jump
// about as the names are typed.
export function sortForDoor<T extends FilterPerson>(people: readonly T[], division: string): T[] {
  const needs = (person: T) => !person.checkedIn || entriesFor(person, division).some(gearToCheck);
  return [...people.filter(needs), ...people.filter((person) => !needs(person))];
}

// The door's default view in two groups: the people who still need
// something (not checked in, or a gear check to do), listed first, and
// everyone who is done, folded away under its count.
export function splitForDoor<T extends FilterPerson>(people: readonly T[], division: string): { needs: T[]; done: T[] } {
  const needs = (person: T) => !person.checkedIn || entriesFor(person, division).some(gearToCheck);
  return { needs: people.filter(needs), done: people.filter((person) => !needs(person)) };
}
