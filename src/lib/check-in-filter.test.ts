// The check-in page's filter: search, division and who to list, combined,
// with counts for what is listed.
import { describe, expect, it } from "vitest";
import { checkInCounts, filterPeople, gearChecksText, sortForDoor, splitForDoor, type FilterPerson } from "./check-in-filter";

const OPEN = "open";
const WOMENS = "womens";

const people: (FilterPerson & { id: string })[] = [
  { id: "aldous", name: "Aldous Venn", club: "Ironwood Fencing Guild", checkedIn: true, entries: [{ divisionId: OPEN, status: "entered", gear: "passed" }] },
  {
    id: "marit",
    name: "Marit Solberg",
    club: "Harbour Lane Historical Fencing",
    checkedIn: true,
    entries: [
      { divisionId: OPEN, status: "entered", gear: "passed" },
      { divisionId: WOMENS, status: "entered", gear: "notYet" },
    ],
  },
  { id: "ines", name: "Inês Carvalho", club: "Greywater Fencing Society", checkedIn: false, entries: [{ divisionId: WOMENS, status: "entered", gear: "needsFixing" }] },
  { id: "rowan", name: "Rowan Pike", club: "Ironwood Fencing Guild", checkedIn: true, entries: [{ divisionId: OPEN, status: "entered", gear: "passed", gearHeld: true }] },
  { id: "yuki", name: "Yuki Tanabe", club: "Greywater Fencing Society", checkedIn: false, entries: [{ divisionId: WOMENS, status: "withdrawn", gear: "notYet" }] },
];

const ids = (list: { id: string }[]) => list.map((person) => person.id);

describe("the check-in filter", () => {
  it("lists everyone with no filter, and one division's entered people when chosen", () => {
    expect(ids(filterPeople(people, { search: "", show: "everyone", division: "all" }))).toEqual(["aldous", "marit", "ines", "rowan", "yuki"]);
    expect(ids(filterPeople(people, { search: "", show: "everyone", division: WOMENS }))).toEqual(["marit", "ines"]);
    expect(ids(filterPeople(people, { search: "", show: "everyone", division: OPEN }))).toEqual(["aldous", "marit", "rowan"]);
  });

  it("combines the division with not checked in and gear to check", () => {
    // Yuki is withdrawn from her only division: she is not still to come.
    expect(ids(filterPeople(people, { search: "", show: "notCheckedIn", division: "all" }))).toEqual(["ines"]);
    expect(ids(filterPeople(people, { search: "", show: "notCheckedIn", division: OPEN }))).toEqual([]);
    // Gear checks to do are for people checked in: Inês is listed under not
    // checked in until she arrives.
    expect(ids(filterPeople(people, { search: "", show: "gearToCheck", division: "all" }))).toEqual(["marit", "rowan"]);
    // Marit's gear is passed for the open division: she has none to check there.
    expect(ids(filterPeople(people, { search: "", show: "gearToCheck", division: OPEN }))).toEqual(["rowan"]);
    expect(ids(filterPeople(people, { search: "", show: "gearToCheck", division: WOMENS }))).toEqual(["marit"]);
  });

  it("searches name and club, ignoring capitals and accents, inside the division", () => {
    expect(ids(filterPeople(people, { search: "ines", show: "everyone", division: "all" }))).toEqual(["ines"]);
    expect(ids(filterPeople(people, { search: "ironwood", show: "everyone", division: "all" }))).toEqual(["aldous", "rowan"]);
    expect(ids(filterPeople(people, { search: "greywater", show: "everyone", division: WOMENS }))).toEqual(["ines"]);
  });

  it("counts what is listed, for the chosen division's gear, the same way as the desk's Today page", () => {
    // Gear checks to do: entries of people checked in whose gear is not
    // passed, or was sent back from a ring (Rowan).
    expect(checkInCounts(filterPeople(people, { search: "", show: "everyone", division: WOMENS }), WOMENS)).toEqual({ people: 2, checkedIn: 1, gearPassed: 0, gearToCheck: 1 });
    // Yuki is listed, marked withdrawn, but not counted, as on Today.
    expect(checkInCounts(filterPeople(people, { search: "", show: "everyone", division: "all" }), "all")).toEqual({ people: 4, checkedIn: 3, gearPassed: 2, gearToCheck: 2 });
    // Withdrawn after checking in: still not counted, so Today's "3 of 4"
    // and this page's "4 people: 3 checked in" agree.
    const checkedInThenWithdrawn = [...people, { id: "kai", name: "Kai Moss", club: "", checkedIn: true, entries: [{ divisionId: OPEN, status: "withdrawn" as const, gear: "passed" as const }] }];
    expect(checkInCounts(checkedInThenWithdrawn, "all")).toMatchObject({ people: 4, checkedIn: 3 });
    expect(gearChecksText(0)).toBe("No gear checks to do");
    expect(gearChecksText(1)).toBe("1 gear check to do");
    expect(gearChecksText(4)).toBe("4 gear checks to do");
  });
});

describe("the order at the door (m13)", () => {
  const person = (name: string, checkedIn: boolean, gear: "passed" | "notYet", gearHeld = false): FilterPerson => ({
    name,
    club: "",
    checkedIn,
    entries: [{ divisionId: "d1", status: "entered", gear, gearHeld }],
  });

  it("puts people who still need something first, keeping each group in order", () => {
    const list = [person("Ada", true, "passed"), person("Bo", false, "notYet"), person("Cy", true, "notYet"), person("Di", true, "passed", true), person("Ed", true, "passed")];
    expect(sortForDoor(list, "all").map((item) => item.name)).toEqual(["Bo", "Cy", "Di", "Ada", "Ed"]);
  });

  it("splits the default view into who still needs something and who is done", () => {
    const list = [person("Ada", true, "passed"), person("Bo", false, "notYet"), person("Cy", true, "notYet"), person("Ed", true, "passed")];
    const split = splitForDoor(list, "all");
    expect(split.needs.map((item) => item.name)).toEqual(["Bo", "Cy"]);
    expect(split.done.map((item) => item.name)).toEqual(["Ada", "Ed"]);
    // A division nobody of them is in: they still split by check-in alone.
    expect(splitForDoor(list, "other").done.map((item) => item.name)).toEqual(["Ada", "Cy", "Ed"]);
  });
});
