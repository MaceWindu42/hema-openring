import { describe, expect, it } from "vitest";
import {
  buildTemplate,
  exportPeople,
  looksLikeSamePerson,
  normaliseName,
  personKey,
  planImport,
  readColumns,
  type ExistingEvent,
  type ExistingPerson,
} from "./contestants";
import { parseCsv } from "./csv";

const EVENTS: ExistingEvent[] = [
  { id: "e-open", name: "Open longsword" },
  { id: "e-rapier", name: "Rapier and dagger" },
];

const person = (extra: Partial<ExistingPerson> & { name: string }): ExistingPerson => ({
  id: `p-${extra.name}`,
  club: "",
  hemaRatingsId: null,
  ratingsConsent: null,
  noPhotos: false,
  entries: [],
  ...extra,
});

const nothingSaved = { people: [] as ExistingPerson[], events: EVENTS };

describe("reading spreadsheet text", () => {
  it("reads comma separated text with quotes, doubled quotes and line breaks inside quotes", () => {
    expect(parseCsv('name,club\r\n"Pike, Rowan","The ""Guild"""\nA,"two\nlines"\n')).toEqual([
      ["name", "club"],
      ["Pike, Rowan", 'The "Guild"'],
      ["A", "two\nlines"],
    ]);
  });

  it("reads a file with a byte order mark and no final line break", () => {
    expect(parseCsv("﻿name\nA")).toEqual([["name"], ["A"]]);
  });

  it("reads rows pasted from a spreadsheet, which are separated by tabs", () => {
    const plan = planImport("name\tclub\tOpen longsword\nMarit Solberg\tHarbour Lane\tx\n", nothingSaved);
    expect(plan.people).toHaveLength(1);
    expect(plan.people[0]).toMatchObject({ name: "Marit Solberg", club: "Harbour Lane", action: "add" });
    expect(plan.people[0].enter).toEqual([{ event: "Open longsword", tier: null }]);
  });

  it("reads files that use semicolons between columns", () => {
    const plan = planImport("name;club\nMarit Solberg;Harbour Lane\n", nothingSaved);
    expect(plan.people[0]).toMatchObject({ name: "Marit Solberg", club: "Harbour Lane" });
  });
});

describe("matching column names", () => {
  it("ignores case, spaces, dashes and underscores, and accepts obvious other names", () => {
    const columns = readColumns(["Fighter", "SCHOOL", "open  LONGSWORD", "HEMA-Ratings ID", "Tier", "Ratings Consent", "No Photos"], EVENTS, []);
    expect(columns.map((column) => column.kind)).toEqual(["name", "club", "event", "hema_ratings_id", "tier", "ratings_consent", "no_photos"]);
    expect(columns[2].eventName).toBe("Open longsword");
  });

  it("marks a column that matches nothing as unknown", () => {
    expect(readColumns(["name", "Sabre"], EVENTS, []).map((column) => column.kind)).toEqual(["name", "unknown"]);
  });

  it("treats an unknown column as a division once the organiser chooses to create it", () => {
    const columns = readColumns(["name", "Sabre"], EVENTS, ["sabre"]);
    expect(columns[1]).toMatchObject({ kind: "event", eventName: "sabre" });
  });

  it("uses the first of two columns with the same meaning", () => {
    expect(readColumns(["name", "fighter"], EVENTS, []).map((column) => column.kind)).toEqual(["name", "unknown"]);
  });
});

describe("matching people", () => {
  it("matches names whatever the case, spacing, accents or order around a comma", () => {
    expect(normaliseName("  ROWAN   Pike ")).toBe("rowan pike");
    expect(normaliseName("Pike, Rowan")).toBe("rowan pike");
    expect(normaliseName("Zoë Müller")).toBe("zoe muller");
    expect(personKey("Rowan Pike", "Ironwood Fencing Guild")).toBe(personKey("pike, rowan", "IRONWOOD  fencing guild"));
  });

  it("does not match the same name at a different club", () => {
    expect(personKey("Rowan Pike", "Ironwood")).not.toBe(personKey("Rowan Pike", "Greywater"));
  });

  it("spots likely duplicates: same surname with a short form or a slip in the first name", () => {
    expect(looksLikeSamePerson("Rob Pike", "Robert Pike")).toBe(true);
    expect(looksLikeSamePerson("R. Pike", "Rowan Pike")).toBe(true);
    expect(looksLikeSamePerson("Jon Pike", "John Pike")).toBe(true);
    expect(looksLikeSamePerson("Rowan A Pike", "Rowan Pike")).toBe(true);
  });

  it("does not flag different people who share a surname, or the very same name", () => {
    expect(looksLikeSamePerson("Alex Pike", "Maria Pike")).toBe(false);
    expect(looksLikeSamePerson("Rowan Pike", "Rowan Storm")).toBe(false);
    expect(looksLikeSamePerson("Rowan Pike", "rowan pike")).toBe(false);
  });
});

describe("planning an import into an empty list", () => {
  const text = [
    "name,club,Open longsword,Rapier and dagger,hema_ratings_id,tier,ratings_consent,no_photos",
    "Aldous Venn,Ironwood Fencing Guild,x,yes,4411,A,yes,",
    "Marit Solberg,Harbour Lane Historical Fencing,1,,,,no,yes",
    "Kaveh Darzi,Harbour Lane Historical Fencing,no,x,,,,",
    ",No Name Club,x,,,,,",
  ].join("\n");
  const plan = planImport(text, nothingSaved);

  it("counts people, and people per division", () => {
    expect(plan.summary).toMatchObject({ people: 3, add: 3, change: 0, same: 0 });
    expect(plan.summary.perEvent).toEqual([
      { name: "Open longsword", count: 2 },
      { name: "Rapier and dagger", count: 2 },
    ]);
    expect(plan.canApply).toBe(true);
  });

  it("enters each person in the divisions marked, with their tier", () => {
    expect(plan.people[0].enter).toEqual([
      { event: "Open longsword", tier: "A" },
      { event: "Rapier and dagger", tier: "A" },
    ]);
    expect(plan.people[1].enter).toEqual([{ event: "Open longsword", tier: null }]);
  });

  it("reads a clear no in a division column as not entered", () => {
    expect(plan.people[2].enter).toEqual([{ event: "Rapier and dagger", tier: null }]);
  });

  it("reads the optional columns", () => {
    expect(plan.people[0].set).toEqual({ hemaRatingsId: "4411", ratingsConsent: true });
    expect(plan.people[1].set).toEqual({ ratingsConsent: false, noPhotos: true });
    expect(plan.people[2].set).toEqual({});
  });

  it("skips a row with no name and says which line", () => {
    expect(plan.problems).toEqual(["Line 5 has no name and was skipped."]);
  });
});

describe("problems the preview reports", () => {
  it("says so when there is no name column", () => {
    const plan = planImport("club,Open longsword\nIronwood,x\n", nothingSaved);
    expect(plan.canApply).toBe(false);
    expect(plan.problems[0]).toMatch(/one of them must be "name"/);
  });

  it("says so when there is nothing to read", () => {
    expect(planImport("  \n", nothingSaved).problems[0]).toMatch(/nothing to read/);
  });

  it("reports a division column that matches no division, and enters nobody in it", () => {
    const plan = planImport("name,Sabre\nAldous Venn,x\n", nothingSaved);
    expect(plan.unmatchedColumns).toEqual(["Sabre"]);
    expect(plan.problems[0]).toMatch(/The column "Sabre" matches no division/);
    expect(plan.people[0].enter).toEqual([]);
    expect(plan.eventsToCreate).toEqual([]);
  });

  it("creates the division when the organiser ticks it", () => {
    const plan = planImport("name,Sabre\nAldous Venn,x\n", nothingSaved, ["Sabre"]);
    expect(plan.unmatchedColumns).toEqual([]);
    expect(plan.eventsToCreate).toEqual(["Sabre"]);
    expect(plan.people[0].enter).toEqual([{ event: "Sabre", tier: null }]);
    expect(plan.summary.perEvent).toEqual([{ name: "Sabre", count: 1 }]);
  });

  it("skips the same person appearing twice in the file", () => {
    const plan = planImport("name,club\nRowan Pike,Ironwood\n\"Pike, Rowan\",ironwood\n", nothingSaved);
    expect(plan.people).toHaveLength(1);
    expect(plan.problems).toEqual(["Line 3 is the same person as line 2 (Rowan Pike) and was skipped."]);
  });

  it("ignores a consent value that is neither yes nor no, and says so", () => {
    const plan = planImport("name,ratings_consent\nRowan Pike,maybe\n", nothingSaved);
    expect(plan.people[0].set).toEqual({});
    expect(plan.problems[0]).toMatch(/Line 2: ratings_consent should be yes or no/);
  });

  it("skips blank lines without complaint", () => {
    const plan = planImport("name\n\nRowan Pike\n,,\n", nothingSaved);
    expect(plan.people).toHaveLength(1);
    expect(plan.problems).toEqual([]);
  });
});

describe("importing again over a saved list", () => {
  const saved = {
    events: EVENTS,
    people: [
      person({
        name: "Aldous Venn",
        club: "Ironwood Fencing Guild",
        hemaRatingsId: "4411",
        ratingsConsent: true,
        entries: [{ eventId: "e-open", tier: "A", status: "entered" }],
      }),
      person({
        name: "Marit Solberg",
        club: "Harbour Lane",
        entries: [
          { eventId: "e-open", tier: null, status: "entered" },
          { eventId: "e-rapier", tier: null, status: "withdrawn" },
        ],
      }),
    ],
  };
  const header = "name,club,Open longsword,Rapier and dagger,hema_ratings_id,tier,ratings_consent,no_photos";

  it("leaves alone people who are already saved exactly as written", () => {
    const plan = planImport(`${header}\naldous venn,IRONWOOD fencing guild,x,,4411,A,yes,\n`, saved);
    expect(plan.people[0]).toMatchObject({ action: "same", personId: "p-Aldous Venn", changes: [] });
    expect(plan.summary).toMatchObject({ add: 0, change: 0, same: 1 });
    expect(plan.canApply).toBe(false);
  });

  it("never adds a saved person a second time", () => {
    const plan = planImport(`${header}\n"Venn, Aldous",Ironwood Fencing Guild,x,,,,,\n`, saved);
    expect(plan.summary.add).toBe(0);
    expect(plan.people[0].personId).toBe("p-Aldous Venn");
  });

  it("says what will change: a new division, a new tier, a changed flag", () => {
    const plan = planImport(`${header}\nAldous Venn,Ironwood Fencing Guild,x,x,9000,B,no,yes\n`, saved);
    expect(plan.people[0].action).toBe("change");
    expect(plan.people[0].changes).toEqual([
      "HEMA Ratings id set to 9000",
      "does not agree to HEMA Ratings",
      "asked for no photos",
      "tier in Open longsword changed to B",
      "entered in Rapier and dagger",
    ]);
    expect(plan.people[0].set).toEqual({ hemaRatingsId: "9000", ratingsConsent: false, noPhotos: true });
    expect(plan.people[0].enter).toEqual([
      { event: "Open longsword", tier: "B" },
      { event: "Rapier and dagger", tier: "B" },
    ]);
  });

  it("withdraws a person whose division mark was removed, keeping the entry on record", () => {
    const plan = planImport(`${header}\nAldous Venn,Ironwood Fencing Guild,,,,,,\n`, saved);
    expect(plan.people[0].withdraw).toEqual(["Open longsword"]);
    expect(plan.people[0].changes).toEqual(["withdrawn from Open longsword"]);
  });

  it("enters a withdrawn person again", () => {
    const plan = planImport(`${header}\nMarit Solberg,Harbour Lane,x,x,,,,\n`, saved);
    expect(plan.people[0].changes).toEqual(["entered again in Rapier and dagger"]);
  });

  it("leaves saved values alone where the optional cells are blank", () => {
    const plan = planImport(`${header}\nAldous Venn,Ironwood Fencing Guild,x,,,,,\n`, saved);
    expect(plan.people[0]).toMatchObject({ action: "same", set: {} });
  });

  it("does not touch a division whose column is not in the file", () => {
    const plan = planImport("name,club,Rapier and dagger\nAldous Venn,Ironwood Fencing Guild,\n", saved);
    expect(plan.people[0]).toMatchObject({ action: "same", withdraw: [] });
  });

  it("does not touch saved people who are not in the file", () => {
    const plan = planImport(`${header}\nNew Person,Somewhere,x,,,,,\n`, saved);
    expect(plan.people.map((item) => item.name)).toEqual(["New Person"]);
    expect(plan.summary).toMatchObject({ add: 1, change: 0, same: 0 });
  });

  it("flags a new person who looks like a saved one, and still adds them separately", () => {
    const plan = planImport(`${header}\nAl Venn,Ironwood Fencing Guild,x,,,,,\n`, saved);
    expect(plan.people[0].action).toBe("add");
    expect(plan.likelyDuplicates).toHaveLength(1);
    expect(plan.likelyDuplicates[0]).toMatch(/Line 2: Al Venn \(Ironwood Fencing Guild\) looks like Aldous Venn, who is already on the list/);
  });

  it("flags two rows in the file that look like one person", () => {
    const plan = planImport("name,club\nRobert Pike,Ironwood\nRob Pike,Ironwood\n", nothingSaved);
    expect(plan.people).toHaveLength(2);
    expect(plan.likelyDuplicates[0]).toMatch(/Line 3: Rob Pike \(Ironwood\) looks like Robert Pike on line 2/);
  });

  it("does not flag a look-alike at a different club", () => {
    const plan = planImport(`${header}\nAl Venn,Greywater,x,,,,,\n`, saved);
    expect(plan.likelyDuplicates).toEqual([]);
  });
});

describe("the template and the export", () => {
  it("builds a template with one column per division", () => {
    expect(buildTemplate(EVENTS)).toBe("name,club,Open longsword,Rapier and dagger,hema_ratings_id,tier,ratings_consent,no_photos,checked_in\r\n");
  });

  it("builds a template that the import reads as having no people and no problems", () => {
    const plan = planImport(buildTemplate(EVENTS), nothingSaved);
    expect(plan.people).toEqual([]);
    expect(plan.problems).toEqual([]);
    expect(plan.unmatchedColumns).toEqual([]);
  });

  it("exports the list so that importing it again changes nothing", () => {
    const people = [
      person({
        name: "Pike, Rowan",
        club: 'The "Old" Guild, North',
        hemaRatingsId: "77",
        ratingsConsent: false,
        noPhotos: true,
        entries: [
          { eventId: "e-open", tier: "B", status: "entered" },
          { eventId: "e-rapier", tier: "B", status: "entered" },
        ],
      }),
      person({ name: "Marit Solberg", club: "Harbour Lane", entries: [{ eventId: "e-rapier", tier: null, status: "withdrawn" }] }),
      person({
        name: "Two Tiers",
        entries: [
          { eventId: "e-open", tier: "A", status: "entered" },
          { eventId: "e-rapier", tier: "C", status: "entered" },
        ],
      }),
    ];
    const text = exportPeople(people, EVENTS);
    const plan = planImport(text, { people, events: EVENTS });
    expect(plan.problems).toEqual([]);
    expect(plan.summary).toMatchObject({ people: 3, add: 0, change: 0, same: 3 });
    // A withdrawn entry is exported as not entered.
    expect(parseCsv(text)[2]).toEqual(["Marit Solberg", "Harbour Lane", "", "", "", "", "", "", ""]);
  });

  it("writes a name or club that starts like a formula as text, and reads it back unchanged", () => {
    const people = [
      person({ name: '=HYPERLINK("http://example.invalid","Click")', club: "+Formula Club", entries: [{ eventId: "e-open", tier: "-1", status: "entered" }] }),
      person({ name: "@Someone", club: "-Minus Club", entries: [] }),
    ];
    const text = exportPeople(people, EVENTS);
    const rows = parseCsv(text);
    expect(rows[1].slice(0, 2)).toEqual(['\'=HYPERLINK("http://example.invalid","Click")', "'+Formula Club"]);
    expect(rows[1][5]).toBe("'-1");
    expect(rows[2].slice(0, 2)).toEqual(["'@Someone", "'-Minus Club"]);
    // No cell starts with a formula character.
    expect(rows.flat().some((cell) => /^[=+\-@]/.test(cell))).toBe(false);
    // Put back, the list is the same people.
    const plan = planImport(text, { people, events: EVENTS });
    expect(plan.problems).toEqual([]);
    expect(plan.summary).toMatchObject({ people: 2, add: 0, change: 0, same: 2 });
  });
});
