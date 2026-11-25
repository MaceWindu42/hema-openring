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

function gearToCheck(entry: FilterPerson["entries"][number]): boolean {
  return entry.gear !== "passed" || entry.gearHeld === true;
}

export function filterPeople<T extends FilterPerson>(people: readonly T[], filter: CheckInFilter): T[] {
  const words = foldText(filter.search).split(/\s+/).filter(Boolean);
  return people.filter((person) => {
    const entries = entriesFor(person, filter.division);
    if (filter.division !== "all" && entries.length === 0) return false;
    const text = foldText(`${person.name} ${person.club}`);
    if (!words.every((word) => text.includes(word))) return false;
    if (filter.show === "notCheckedIn") return !person.checkedIn;
    if (filter.show === "gearToCheck") return entries.some(gearToCheck);
    return true;
  });
}

// The counts for the people listed: how many, how many are checked in, and
// for their entries (in the chosen division, or all), gear passed and gear
// still to check.
export function checkInCounts(people: readonly FilterPerson[], division: string): { people: number; checkedIn: number; gearPassed: number; gearToCheck: number } {
  let gearPassed = 0;
  let toCheck = 0;
  for (const person of people) {
    for (const entry of entriesFor(person, division)) {
      if (gearToCheck(entry)) toCheck += 1;
      else gearPassed += 1;
    }
  }
  return { people: people.length, checkedIn: people.filter((person) => person.checkedIn).length, gearPassed, gearToCheck: toCheck };
}
