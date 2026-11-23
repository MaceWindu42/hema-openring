// What fetching the entrant list would do, worked out before anything is
// saved: divisions matched, people found by their website id or by name,
// statuses taken the agreed way, and check-in agreed three ways.
import { describe, expect, it } from "vitest";
import type { EntrantsAnswer, TournamentAnswer, WebsiteEntrant } from "./contract";
import { includeKey, personFields, planEntrants, type LinkExistingEvent, type LinkExistingPerson } from "./entrants";

const tournament: TournamentAnswer = {
  tournament: { id: "t1", name: "Example Open" },
  divisions: [
    { id: "w-long", name: "Open Longsword" },
    { id: "w-rap", name: "Rapier" },
  ],
};

const someone = (entrantId: string, displayName: string, status: string, extra: Partial<WebsiteEntrant> = {}): WebsiteEntrant => ({
  entrantId,
  displayName,
  club: "Example Guild",
  status,
  checkedIn: false,
  hemaRatingsId: null,
  ratingsConsent: "not_asked",
  noPhotos: false,
  ...extra,
});

const list = (long: WebsiteEntrant[], rapier: WebsiteEntrant[] = []): EntrantsAnswer => ({
  divisions: [
    { divisionId: "w-long", entrants: long },
    { divisionId: "w-rap", entrants: rapier },
  ],
});

const person = (id: string, name: string, extra: Partial<LinkExistingPerson> = {}): LinkExistingPerson => ({
  id,
  name,
  club: "Example Guild",
  websiteEntrantId: null,
  hemaRatingsId: null,
  ratingsConsent: null,
  noPhotos: false,
  checkedIn: false,
  websiteCheckedIn: null,
  hasFought: false,
  entries: [],
  ...extra,
});

const events: LinkExistingEvent[] = [
  { id: "e-long", name: "Open longsword", websiteDivisionId: null },
  { id: "e-sabre", name: "Sabre", websiteDivisionId: null },
];

describe("divisions", () => {
  it("suggest a division here by name, and making one for a website division with no match", () => {
    const plan = planEntrants(tournament, list([]), { people: [], events });
    expect(plan.divisions.map((item) => [item.websiteId, item.choice, item.suggestion])).toEqual([
      ["w-long", "e-long", "e-long"],
      ["w-rap", "new", null],
    ]);
    expect(plan.link).toEqual([{ eventId: "e-long", websiteId: "w-long" }]);
    expect(plan.create).toEqual([{ websiteId: "w-rap", name: "Rapier" }]);
    expect(plan.canApply).toBe(true);
  });

  it("follow the organiser's choice: another division, or skip", () => {
    const plan = planEntrants(tournament, list([]), { people: [], events }, { divisions: { "w-long": "e-sabre", "w-rap": "skip" } });
    expect(plan.link).toEqual([{ eventId: "e-sabre", websiteId: "w-long" }]);
    expect(plan.create).toEqual([]);
  });

  it("refuse two website divisions going into one division here", () => {
    const plan = planEntrants(tournament, list([]), { people: [], events }, { divisions: { "w-long": "e-sabre", "w-rap": "e-sabre" } });
    expect(plan.problems[0]).toMatch(/both set to go into Sabre/);
    expect(plan.canApply).toBe(false);
  });

  it("keep a link already made, and take it away when the organiser skips the division", () => {
    const linked = [{ ...events[0], websiteDivisionId: "w-long" }, events[1]];
    expect(planEntrants(tournament, list([]), { people: [], events: linked }, { divisions: { "w-rap": "skip" } }).canApply).toBe(false);
    const skipped = planEntrants(tournament, list([]), { people: [], events: linked }, { divisions: { "w-long": "skip", "w-rap": "skip" } });
    expect(skipped.unlink).toEqual(["e-long"]);
  });

  it("give a new division a name no other division has", () => {
    const plan = planEntrants(tournament, list([]), { people: [], events: [...events, { id: "e-rap", name: "Rapier", websiteDivisionId: "w-other" }] });
    expect(plan.create).toEqual([{ websiteId: "w-rap", name: "Rapier (website)" }]);
  });
});

describe("people", () => {
  it("adds someone new once, in every division they are confirmed in, not checked in, with what the website says", () => {
    const ada = someone("x-ada", "Ada Example", "confirmed", { hemaRatingsId: "4821", noPhotos: true, ratingsConsent: "granted" });
    const plan = planEntrants(tournament, list([ada], [ada]), { people: [], events });
    expect(plan.people).toHaveLength(1);
    expect(plan.people[0]).toMatchObject({
      action: "add",
      personId: null,
      enter: ["e-long", "new:w-rap"],
      set: { name: "Ada Example", club: "Example Guild", websiteEntrantId: "x-ada", hemaRatingsId: "4821", ratingsConsent: true, noPhotos: true, checkedIn: false, websiteCheckedIn: false },
    });
    expect(plan.summary).toMatchObject({ add: 1, newEntries: 2 });
    expect(plan.perDivision).toEqual([
      { name: "Open longsword", enter: 1, withdraw: 0 },
      { name: "Rapier", enter: 1, withdraw: 0 },
    ]);
  });

  it("finds someone already here by name and club, links them, and finds them by the website's id after that, even renamed", () => {
    const here = person("p1", "Rowan Pike", { entries: [{ eventId: "e-long", status: "entered", placed: false, withdrawnByOrganiser: false }] });
    const first = planEntrants(tournament, list([someone("x-rowan", "rowan PIKE", "confirmed")]), { people: [here], events });
    expect(first.people[0]).toMatchObject({ personId: "p1", action: "change", enter: [], set: { websiteEntrantId: "x-rowan", name: "rowan PIKE" } });
    const linked = { ...here, websiteEntrantId: "x-rowan", websiteCheckedIn: false };
    const renamed = planEntrants(tournament, list([someone("x-rowan", "Rowan Pike-Ashby", "confirmed", { club: "Other Hall" })]), { people: [linked], events });
    expect(renamed.people[0].changes).toEqual(["name changed from Rowan Pike to Rowan Pike-Ashby", "club changed to Other Hall"]);
    expect(renamed.summary.add).toBe(0);
  });

  it("flags a new person who looks like someone already here, and adds them anyway", () => {
    const plan = planEntrants(tournament, list([someone("x-rob", "Rob Pike", "confirmed")]), { people: [person("p1", "Robert Pike")], events });
    expect(plan.summary.add).toBe(1);
    expect(plan.likelyDuplicates[0]).toMatch(/Rob Pike \(Example Guild\) looks like Robert Pike/);
  });

  it("shows a place held while somebody pays, and enters them only when ticked", () => {
    const bea = someone("x-bea", "Bea Pending", "awaiting_payment");
    const plain = planEntrants(tournament, list([bea]), { people: [], events });
    expect(plain.people).toEqual([]);
    expect(plain.awaiting).toEqual([{ key: includeKey("x-bea", "w-long"), name: "Bea Pending", club: "Example Guild", division: "Open longsword", included: false }]);
    expect(plain.summary.awaiting).toBe(1);
    const ticked = planEntrants(tournament, list([bea]), { people: [], events }, { include: [includeKey("x-bea", "w-long")] });
    expect(ticked.people[0]).toMatchObject({ action: "add", enter: ["e-long"] });
  });

  it("withdraws someone the website says withdrew, unless they have been drawn: then the organiser is told", () => {
    const entered = (placed: boolean) => person("p1", "Cal Gone", { websiteEntrantId: "x-cal", websiteCheckedIn: false, entries: [{ eventId: "e-long", status: "entered", placed, withdrawnByOrganiser: false }] });
    const cal = someone("x-cal", "Cal Gone", "withdrawn");
    const before = planEntrants(tournament, list([cal]), { people: [entered(false)], events });
    expect(before.people[0]).toMatchObject({ action: "change", withdraw: ["e-long"], changes: ["withdrawn from Open longsword"] });
    const drawn = planEntrants(tournament, list([cal]), { people: [entered(true)], events });
    expect(drawn.people[0]?.withdraw ?? []).toEqual([]);
    expect(drawn.notes[0]).toMatch(/drawn into a pool or a bracket here, so they were not withdrawn/);
    // Someone withdrawn who was never here is not added.
    expect(planEntrants(tournament, list([someone("x-new", "New Gone", "withdrawn")]), { people: [], events }).people).toEqual([]);
  });

  it("enters again someone withdrawn by a file or the website, never someone the organiser withdrew", () => {
    const by = (withdrawnByOrganiser: boolean) => person("p1", "Dee Back", { websiteEntrantId: "x-dee", websiteCheckedIn: false, entries: [{ eventId: "e-long", status: "withdrawn", placed: false, withdrawnByOrganiser }] });
    const dee = someone("x-dee", "Dee Back", "confirmed");
    expect(planEntrants(tournament, list([dee]), { people: [by(false)], events }).people[0].enter).toEqual(["e-long"]);
    const organiser = planEntrants(tournament, list([dee]), { people: [by(true)], events });
    expect(organiser.people[0]?.enter ?? []).toEqual([]);
    expect(organiser.notes[0]).toMatch(/take the withdrawal back on the division's page/);
  });

  it("tells the organiser about someone linked who is no longer on the website's list, and changes nothing", () => {
    const gone = person("p1", "Eli Vanish", { websiteEntrantId: "x-eli", entries: [{ eventId: "e-long", status: "entered", placed: false, withdrawnByOrganiser: false }] });
    const plan = planEntrants(tournament, list([]), { people: [gone], events: [{ ...events[0], websiteDivisionId: "w-long" }, events[1]] });
    expect(plan.notes.some((note) => /Eli Vanish is no longer on the website's list for Open longsword/.test(note))).toBe(true);
    expect(plan.people).toEqual([]);
  });
});

describe("what the website keeps up to date", () => {
  const linked = (extra: Partial<LinkExistingPerson>) => person("p1", "Ada Example", { websiteEntrantId: "x-ada", websiteCheckedIn: false, ...extra });
  const ada = (extra: Partial<WebsiteEntrant>) => someone("x-ada", "Ada Example", "confirmed", extra);

  it("consent: granted and anonymous are taken, not asked leaves what is known", () => {
    expect(personFields(ada({ ratingsConsent: "anonymous" }), linked({ ratingsConsent: true })).set.ratingsConsent).toBe(false);
    expect(personFields(ada({ ratingsConsent: "granted" }), linked({ ratingsConsent: null })).set.ratingsConsent).toBe(true);
    expect(personFields(ada({ ratingsConsent: "not_asked" }), linked({ ratingsConsent: true })).set).toEqual({});
  });

  it("the photo request both ways, and the HEMA Ratings id unless the website has none", () => {
    expect(personFields(ada({ noPhotos: true }), linked({})).set).toEqual({ noPhotos: true });
    expect(personFields(ada({ noPhotos: false }), linked({ noPhotos: true })).set).toEqual({ noPhotos: false });
    expect(personFields(ada({ hemaRatingsId: "77" }), linked({ hemaRatingsId: "12" })).set).toEqual({ hemaRatingsId: "77" });
    expect(personFields(ada({ hemaRatingsId: null }), linked({ hemaRatingsId: "12" })).set).toEqual({});
  });

  it("check-in: the website's change is taken when the door has not changed it", () => {
    expect(personFields(ada({ checkedIn: true }), linked({ checkedIn: false, websiteCheckedIn: false })).set).toEqual({ checkedIn: true, websiteCheckedIn: true });
    expect(personFields(ada({ checkedIn: false }), linked({ checkedIn: true, websiteCheckedIn: true })).set).toEqual({ checkedIn: false, websiteCheckedIn: false });
  });

  it("check-in: the door's change stands when the website has not caught up", () => {
    // Checked in at the door, not yet told: the website still says no.
    expect(personFields(ada({ checkedIn: false }), linked({ checkedIn: true, websiteCheckedIn: false })).set).toEqual({});
  });

  it("check-in: someone who has fought stays checked in, and first linking never checks anyone out", () => {
    expect(personFields(ada({ checkedIn: false }), linked({ checkedIn: true, websiteCheckedIn: true, hasFought: true })).set).toEqual({ websiteCheckedIn: false });
    expect(personFields(ada({ checkedIn: false }), linked({ checkedIn: true, websiteCheckedIn: null })).set).toEqual({ websiteCheckedIn: false });
  });
});
