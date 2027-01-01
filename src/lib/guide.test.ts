// The "Next step" guide: each step worked out from a real data file with the
// made-up tournament, the ticks and skips the organiser makes, and the one
// next thing to do as the event goes from start to finish.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { freshDb, freshDemo } from "@/test/helpers";
import { runToTheEnd } from "@/test/division-helpers";
import { setCheckedIn, setGear } from "./server/check-in";
import { closeDb, type Db } from "./server/db";
import { changeGuideStep, loadDeskData, noteDownload, removeDivision, setUpTournament, updateSettings } from "./server/desk";
import { markDivisionFinal, setDivisionCheckIn } from "./server/divisions";
import { changeGuide, comingUp, EMPTY_GUIDE, guideDayLines, guideSteps, nextGuideStep, optionalLeft, readGuideState, type GuideStep } from "./guide";
import { acceptDraw, setDivisionFormat } from "./server/divisions";
import { addDivision } from "./server/desk";
import { addPerson } from "./server/people";
import { loadTwoDayDemo } from "./server/demo";
import { setDivisionDay } from "./server/days";

let db: Db;
const OPEN = "demo-division";
const WOMENS = "demo-division-2";

const steps = async () => guideSteps(await loadDeskData(db, "desk"));
const next = async () => nextGuideStep(await steps())?.id ?? null;
const stateOf = async (id: string) => (await steps()).find((step) => step.id === id)?.state;

beforeEach(async () => {
  db = await freshDemo();
  await updateSettings(db, { restSeconds: 0 });
  // The empty division a new event starts with is not used here.
  const open = await db.event.findFirstOrThrow({ where: { name: "Open" } });
  await removeDivision(db, open.id);
});

afterAll(async () => {
  await closeDb();
});

describe("the guide's state", () => {
  it("reads what was stored, and anything else as an empty guide", () => {
    expect(readGuideState("")).toEqual(EMPTY_GUIDE);
    expect(readGuideState("not json")).toEqual(EMPTY_GUIDE);
    expect(readGuideState('{"ticked":["rings",5],"skipped":["website"],"results":{"d1":10,"d2":"x"},"backupAt":20,"reportAt":"x"}')).toEqual({
      ticked: ["rings"],
      skipped: ["website"],
      results: { d1: 10 },
      backupAt: 20,
      reportAt: null,
      rehearsedRings: [],
    });
    expect(readGuideState('{"reportAt":30}').reportAt).toBe(30);
    // The rings that rehearsed before the rehearsal division was removed.
    expect(readGuideState('{"rehearsedRings":[1,"2",3.5,4]}').rehearsedRings).toEqual([1, 4]);
  });

  it("ticks, skips and takes back a step, never both at once", () => {
    let state = changeGuide(EMPTY_GUIDE, "website", "skip");
    expect(state).toMatchObject({ ticked: [], skipped: ["website"] });
    state = changeGuide(state, "website", "tick");
    expect(state).toMatchObject({ ticked: ["website"], skipped: [] });
    expect(changeGuide(state, "website", "undo")).toMatchObject({ ticked: [], skipped: [] });
  });
});

describe("the steps of an event", () => {
  it("lists every stage in order, with each division's own steps", async () => {
    const all = await steps();
    expect([...new Set(all.map((step) => step.stage))]).toEqual(["before", "door", "divisions", "end"]);
    expect(all.filter((step) => step.stage !== "divisions").map((step) => step.id)).toEqual([
      "event",
      "rules",
      "divisions",
      "fighters",
      "rings",
      "ringScreens",
      "rehearsal",
      "website",
      "overviewScreens",
      "checkIn",
      "gear",
      "results",
      "backup",
    ]);
    // The open division has pools and a bracket and checks gear at the door.
    expect(all.filter((step) => step.division?.id === OPEN).map((step) => step.label)).toEqual([
      "Make the pools",
      "Put the pools on rings",
      "Fight the pool matches",
      "Confirm who goes through",
      "Fight the bracket",
      "Finish the division",
    ]);
    // The women's division is a bracket from the start and checks the
    // sticker at the ring: its gear round is one of its steps.
    expect(all.filter((step) => step.division?.id === WOMENS).map((step) => step.label)).toEqual([
      "Confirm the seeding",
      "Check gear at the ring",
      "Fight the bracket",
      "Finish the division",
    ]);
    expect(all.every((step) => step.href.startsWith("/desk"))).toBe(true);
    expect(JSON.stringify(all)).not.toMatch(/[–—]/);
  });

  it("always shows the one next thing to do, from before the day to the end", async () => {
    // The event is set up, and the made-up divisions are real ones, so there
    // is nothing to tick for them or their rules.
    expect(await stateOf("event")).toBe("done");
    expect(await stateOf("rules")).toBe("done");
    const divisions = (await steps()).find((step) => step.id === "divisions");
    expect(divisions).toMatchObject({ state: "done", tick: null, optional: false, href: "/desk/divisions" });

    // Fighters are there. The rings are for the organiser to confirm.
    expect(await stateOf("fighters")).toBe("done");
    expect(await next()).toBe("rings");
    await changeGuideStep(db, "rings", "tick");

    // Then the ring screens are set up, worked out from the screens.
    expect(await next()).toBe("ringScreens");
    expect((await steps()).find((step) => step.id === "ringScreens")).toMatchObject({ label: "Set up the rings", href: "/desk/rings/setup" });
    for (const ringNumber of [1, 2, 3]) {
      const device = await db.device.create({ data: { label: `Ring ${ringNumber} table`, role: "ring", ringNumber, codeEpoch: 1 } });
      await db.deviceRing.create({ data: { deviceId: device.id, ringNumber } });
    }
    expect(await stateOf("ringScreens")).toBe("done");

    // The rehearsal is worked out from a finished match on every ring, or
    // ticked.
    expect(await next()).toBe("rehearsal");
    expect((await steps()).find((step) => step.id === "rehearsal")?.todo).toContain("Still to do: rings 1, 2 and 3.");
    await changeGuideStep(db, "rehearsal", "tick");

    // The website link is optional: skipped, and remembered.
    expect(await next()).toBe("website");
    expect(await changeGuideStep(db, "website", "skip")).toMatch(/^Skipped/);
    expect(await stateOf("website")).toBe("skipped");

    // At the door.
    expect(await next()).toBe("overviewScreens");
    await changeGuideStep(db, "overviewScreens", "skip");

    // Two people have not arrived, and one has gear to fix.
    expect(await next()).toBe("checkIn");
    expect((await steps()).find((step) => step.id === "checkIn")?.detail).toBe("10 of 12 checked in");
    await setCheckedIn(db, "demo-fighter-8", true);
    await setCheckedIn(db, "demo-fighter-12", true);
    expect(await next()).toBe("gear");
    await setGear(db, "demo-fighter-5", OPEN, "passed");
    await setGear(db, "demo-fighter-8", OPEN, "passed");
    expect(await stateOf("gear")).toBe("done");

    // Running the divisions: the open division first.
    expect(await next()).toBe(`${OPEN}:draw`);
    // With the women's division checking gear at the door instead, Yuki's
    // gear is one more to check there.
    await setDivisionCheckIn(db, WOMENS, { gearAtRing: "none" });
    expect(await next()).toBe("gear");
    await setGear(db, "demo-fighter-12", WOMENS, "passed");
    expect(await next()).toBe(`${OPEN}:draw`);
    await runToTheEnd(db, OPEN);
    expect(await stateOf(`${OPEN}:poolsDone`)).toBe("done");
    expect(await stateOf(`${OPEN}:advance`)).toBe("done");
    expect(await stateOf(`${OPEN}:finished`)).toBe("done");
    expect(await next()).toBe(`${OPEN}:final`);
    await markDivisionFinal(db, OPEN, true);
    expect(await next()).toBe(`${WOMENS}:draw`);

    // The end waits for every division, then the results and a backup.
    await db.event.update({ where: { id: WOMENS }, data: { finalAt: new Date() } });
    const final = (await db.event.findUniqueOrThrow({ where: { id: WOMENS } })).finalAt!.getTime();
    expect((await steps()).find((step) => step.id === "results")).toMatchObject({ state: "todo", href: `/desk/division/${OPEN}#results` });
    await noteDownload(db, { results: OPEN }, final + 1);
    await noteDownload(db, { results: WOMENS }, final + 1);
    expect(await stateOf("results")).toBe("done");
    expect(await stateOf("backup")).toBe("todo");
    await noteDownload(db, { backup: true }, final + 2);
    // Women's division steps that cannot be worked out remain, but the end
    // is done.
    expect(await stateOf("backup")).toBe("done");

    // With every division final, the report to the developers is offered
    // last, as an optional step, and never in the "optional setup" line.
    const end = (await steps()).filter((step) => step.stage === "end");
    expect(end.map((step) => step.id)).toEqual(["results", "backup", "report"]);
    expect(end[2]).toMatchObject({ optional: true, state: "todo", href: "/desk/settings?tab=report" });
    expect(optionalLeft(await steps()).map((step) => step.id)).not.toContain("report");
    await noteDownload(db, { report: true }, final + 3);
    expect(await stateOf("report")).toBe("done");
  });

  it("does not offer the report while a division is still to be finished", async () => {
    await runToTheEnd(db, OPEN);
    await markDivisionFinal(db, OPEN, true);
    expect((await steps()).map((step) => step.id)).not.toContain("report");
  });

  it("follows a division that checks gear at the ring through its gear round", async () => {
    const round = async () => (await steps()).find((step) => step.id === `${WOMENS}:gearRound`);
    expect(await round()).toMatchObject({ state: "todo", detail: "Starts when the matches are on the rings" });
    // The bracket is made by hand here: the made-up matches on ring 2 are
    // waiting for the gear round already.
    await db.event.update({ where: { id: WOMENS }, data: { advancedAt: new Date() } });
    expect((await round())?.detail).toBe("7 people still to check");
    const ring2 = (await db.match.findMany({ where: { eventId: WOMENS }, select: { redFighterId: true, blueFighterId: true } })).flatMap((match) => [match.redFighterId, match.blueFighterId]);
    await db.entry.updateMany({ where: { eventId: WOMENS, personId: { in: ring2 } }, data: { gearRingPassedAt: new Date() } });
    expect(await round()).toMatchObject({ state: "done", detail: "Everyone due to fight is checked" });
  });

  it("ticks only what it cannot know, and takes a tick back", async () => {
    const all = await steps();
    expect(all.filter((step) => step.tick !== null).map((step) => step.id)).toEqual(["rings", "rehearsal"]);
    expect(all.filter((step) => step.optional).map((step) => step.id)).toEqual(["rules", "website", "overviewScreens"]);
    await changeGuideStep(db, "rings", "tick");
    expect((await steps()).find((step) => step.id === "rings")).toMatchObject({ state: "done", ticked: true });
    await changeGuideStep(db, "rings", "undo");
    expect((await steps()).find((step) => step.id === "rings")).toMatchObject({ state: "todo", ticked: false });
    // A step that is not optional cannot be skipped.
    await changeGuideStep(db, "checkIn", "skip");
    expect(await stateOf("checkIn")).toBe("todo");
  });
});

describe("an event over two days", () => {
  beforeEach(async () => {
    await loadTwoDayDemo(db);
  });

  it("covers the whole event before the day and at the end, and the running day at the door and in the divisions", async () => {
    const desk = await loadDeskData(db, "desk");
    const [first, second] = desk.days.list;
    const today = guideSteps(desk);
    expect(today.filter((step) => step.stage === "before").map((step) => step.id)).toEqual(["event", "rules", "divisions", "fighters", "days", "rings", "ringScreens", "rehearsal", "website"]);
    expect(new Set(today.filter((step) => step.stage === "divisions").map((step) => step.division?.id))).toEqual(new Set([OPEN]));
    // Check-in counts only the people fighting on the first day.
    expect(today.find((step) => step.id === "checkIn")?.detail).toBe("7 of 8 checked in");
    expect(today.find((step) => step.id === "checkIn")?.href).toBe(`/desk/check-in?show=notCheckedIn&day=${first.id}`);

    const tomorrow = guideSteps(desk, second.id);
    expect(new Set(tomorrow.filter((step) => step.stage === "divisions").map((step) => step.division?.id))).toEqual(new Set([WOMENS]));
    // Nobody has checked in for the second day yet.
    expect(tomorrow.find((step) => step.id === "checkIn")?.detail).toBe("0 of 7 checked in");
    expect(tomorrow.filter((step) => step.stage === "end").map((step) => step.id)).toEqual(["results", "backup"]);
  });

  it("says in a line how far each other day has got", async () => {
    const desk = await loadDeskData(db, "desk");
    const [first, second] = desk.days.list;
    expect(guideDayLines(desk)).toEqual([{ dayId: second.id, text: "Day 2: not started, 1 division, 0 of 7 people checked in" }]);
    expect(guideDayLines(desk, second.id)).toEqual([{ dayId: first.id, text: "Day 1: not started, 1 division, 7 of 8 people checked in" }]);
    await setCheckedIn(db, "demo-fighter-9", true, new Date(), second.id);
    expect(guideDayLines(await loadDeskData(db, "desk"))[0].text).toBe("Day 2: not started, 1 division, 1 of 7 people checked in");
  });

  it("puts a division's pools on its own day and its bracket steps on the bracket's day", async () => {
    const second = (await loadDeskData(db, "desk")).days.list[1];
    await setDivisionDay(db, OPEN, { bracketDayId: second.id });
    const desk = await loadDeskData(db, "desk");
    const ids = (dayId: string) => guideSteps(desk, dayId).filter((step) => step.division?.id === OPEN).map((step) => step.id.split(":")[1]);
    expect(ids(desk.days.list[0].id)).toEqual(["draw", "poolMatches", "poolsDone"]);
    expect(ids(second.id)).toEqual(["advance", "finished", "final"]);
  });

  it("keeps a one-day event's guide exactly as before", async () => {
    db = await freshDemo();
    await removeDivision(db, (await db.event.findFirstOrThrow({ where: { name: "Open" } })).id);
    const desk = await loadDeskData(db, "desk");
    expect(guideSteps(desk).some((step) => step.id === "days")).toBe(false);
    expect(guideDayLines(desk)).toEqual([]);
    expect(guideSteps(desk).find((step) => step.id === "checkIn")?.href).toBe("/desk/check-in?show=notCheckedIn");
  });
});

describe("each step checks what it needs first", () => {
  const ruleSet = async () => (await db.ruleSet.findFirstOrThrow({ where: { builtIn: true } })).id;
  const tickBefore = async () => {
    for (const step of ["rings", "rehearsal"]) await changeGuideStep(db, step, "tick");
    // The ring screens are left for the tests that are about something else.
    for (const ringNumber of [1, 2, 3]) {
      const device = await db.device.create({ data: { label: `Ring ${ringNumber} table`, role: "ring", ringNumber, codeEpoch: 1 } });
      await db.deviceRing.create({ data: { deviceId: device.id, ringNumber } });
    }
  };

  it("passes over the empty division a new event starts with, until it is used or renamed", async () => {
    db = await freshDemo();
    const open = await db.event.findFirstOrThrow({ where: { name: "Open" } });
    expect((await loadDeskData(db, "desk")).divisions.find((division) => division.id === open.id)?.placeholder).toBe(true);
    expect(await stateOf("fighters")).toBe("done");
    // Renamed, it is the organiser's own division, and waits for people.
    await db.event.update({ where: { id: open.id }, data: { name: "Open sabre" } });
    expect((await steps()).find((step) => step.id === "fighters")).toMatchObject({ state: "todo", action: "Add people to Open sabre" });
  });

  it("sends an empty division to adding people, and never offers its draw", async () => {
    await addDivision(db, { name: "Empty sabre", ruleSetId: await ruleSet() });
    const empty = (await db.event.findFirstOrThrow({ where: { name: "Empty sabre" } })).id;
    await tickBefore();
    const all = await steps();
    expect(all.some((step) => step.division?.id === empty)).toBe(false);
    expect(await next()).toBe("fighters");
    expect(all.find((step) => step.id === "fighters")).toMatchObject({ href: `/desk/division/${empty}#now`, action: "Add people to Empty sabre", blocked: null });
  });

  it("asks for a division before people when there is none", async () => {
    await db.match.deleteMany({});
    await db.entry.deleteMany({});
    await db.pool.deleteMany({});
    await db.event.deleteMany({});
    const all = await steps();
    expect(all.find((step) => step.id === "divisions")).toMatchObject({ href: "/desk/divisions/new", action: "Add a division" });
    expect(all.find((step) => step.id === "fighters")?.blocked).toEqual({ reason: "There is no division to enter people in yet.", href: "/desk/divisions/new", action: "Add a division" });
    expect(all.find((step) => step.id === "checkIn")?.blocked?.reason).toBe("Nobody is entered in a division yet.");
  });

  it("does not offer the draw with one person entered: it says why and links to adding people", async () => {
    await addDivision(db, { name: "One sabre", ruleSetId: await ruleSet() });
    const one = (await db.event.findFirstOrThrow({ where: { name: "One sabre" } })).id;
    await addPerson(db, { name: "Ottilie Marsh", club: "", eventId: one });
    const draw = (await steps()).find((step) => step.id === `${one}:draw`);
    expect(draw?.state).toBe("todo");
    expect(draw?.blocked).toEqual({ reason: "Only 1 person is entered. A pool needs at least 2.", href: `/desk/division/${one}#now`, action: "Add people" });
    // The fighters step comes first and points at the same division.
    await tickBefore();
    expect(await next()).toBe("fighters");
  });

  it("does not offer the draw when people are entered but not checked in, and the division wants them checked in", async () => {
    await addDivision(db, { name: "Late sabre", ruleSetId: await ruleSet() });
    const late = (await db.event.findFirstOrThrow({ where: { name: "Late sabre" } })).id;
    for (const name of ["Ada Brook", "Bea Corr", "Cy Dunn"]) await addPerson(db, { name, club: "", eventId: late });
    const draw = (await steps()).find((step) => step.id === `${late}:draw`);
    expect(draw?.blocked?.reason).toBe(
      "None of the 3 people entered is ready for the draw (3 people not checked in). The draw only takes people who are checked in with their gear passed. A pool needs at least 2.",
    );
    expect(draw?.blocked).toMatchObject({ href: `/desk/check-in?division=${late}`, action: "Open check-in for this division" });
    // Switched to draw everyone entered, the draw can go ahead.
    await setDivisionCheckIn(db, late, { drawNeedsCheckIn: false });
    expect((await steps()).find((step) => step.id === `${late}:draw`)?.blocked).toBeNull();
    // A bracket only says "a bracket".
    await setDivisionCheckIn(db, late, { drawNeedsCheckIn: true });
    await setDivisionFormat(db, late, { format: "eliminationOnly" });
    expect((await steps()).find((step) => step.id === `${late}:draw`)?.blocked?.reason).toMatch(/A bracket needs at least 2\.$/);
  });

  it("never lets an optional setup step outrank a division that is under way", async () => {
    await tickBefore();
    expect(await next()).toBe("website");
    // The open division's pools are drawn: the event is under way, though
    // the website link was neither set up nor skipped.
    await setCheckedIn(db, "demo-fighter-8", true);
    await setCheckedIn(db, "demo-fighter-12", true);
    await setGear(db, "demo-fighter-5", OPEN, "passed");
    await setGear(db, "demo-fighter-8", OPEN, "passed");
    await acceptDraw(db, OPEN, { poolCount: 2, drawNumber: 424242 });
    const all = await steps();
    expect(nextGuideStep(all)?.id).toBe(`${OPEN}:poolMatches`);
    expect(optionalLeft(all).map((step) => step.id)).toEqual(["website", "overviewScreens"]);
    // Before anything was under way, nothing was listed as left over.
    db = await freshDemo();
    expect(optionalLeft(await steps())).toEqual([]);
  });
});

describe("a brand new event", () => {
  const newEvent = async () => {
    db = await freshDb();
    await setUpTournament(db, { eventName: "Autumn Cup", organiserName: "desk", password: "correct horse battery", eventCode: "RING42" });
  };

  it("leads from the rules to the divisions, the fighters, the rings and the rehearsal", async () => {
    await newEvent();
    expect((await steps()).filter((step) => step.stage === "before").map((step) => step.id)).toEqual([
      "event",
      "rules",
      "divisions",
      "fighters",
      "rings",
      "ringScreens",
      "rehearsal",
      "website",
    ]);
    expect(await next()).toBe("rules");
    await changeGuideStep(db, "rules", "skip");
    expect(await next()).toBe("divisions");
    // The empty starter division does not count until they say to use it.
    expect((await steps()).find((step) => step.id === "divisions")).toMatchObject({
      state: "todo",
      tick: "Use the starter division",
      href: "/desk/divisions/new",
      detail: 'Only the empty starter division, "Open", so far',
    });
    expect(comingUp(await steps(), nextGuideStep(await steps())).map((step) => step.id)).toEqual(["fighters", "rings", "ringScreens"]);
    await changeGuideStep(db, "divisions", "tick");
    expect(await stateOf("divisions")).toBe("done");
    expect(await next()).toBe("fighters");
  });

  it("keeps an older event's tick, and does not send it back to the rules", async () => {
    await newEvent();
    await changeGuideStep(db, "divisions", "tick");
    expect(await stateOf("divisions")).toBe("done");
    expect(await stateOf("rules")).toBe("done");
  });

  it("counts a division of their own, and the rules with it", async () => {
    await newEvent();
    const rules = (await db.ruleSet.findFirstOrThrow({ where: { builtIn: true } })).id;
    await addDivision(db, { name: "Sabre", ruleSetId: rules });
    expect(await stateOf("divisions")).toBe("done");
    expect(await stateOf("rules")).toBe("done");
    expect(await next()).toBe("fighters");
  });
});

describe("the card once the event is over", () => {
  const step = (id: string, stage: GuideStep["stage"], state: GuideStep["state"], optional = false): GuideStep => ({
    id,
    stage,
    label: id,
    todo: "",
    detail: "",
    state,
    ticked: false,
    optional,
    tick: null,
    href: "/desk",
    action: "Open",
    blocked: null,
    ...(stage === "divisions" ? { division: { id: "d", name: "Open" } } : {}),
  });
  const finished = (end: GuideStep["state"][]) => [
    step("event", "before", "done"),
    step("website", "before", "todo", true),
    step("ringScreens", "door", "done"),
    step("overviewScreens", "door", "todo", true),
    step("d:draw", "divisions", "done"),
    step("d:final", "divisions", "done"),
    step("results", "end", end[0]),
    step("backup", "end", end[1]),
    step("report", "end", end[2], true),
  ];

  it("never goes back to an optional setup step once every division is final", () => {
    // The backup is still to do: it takes the card, not the overview screens.
    expect(nextGuideStep(finished(["done", "todo", "todo"]))?.id).toBe("backup");
    expect(optionalLeft(finished(["done", "todo", "todo"]))).toEqual([]);
    // Then the report, which is optional but belongs to the end.
    expect(nextGuideStep(finished(["done", "done", "todo"]))?.id).toBe("report");
    // With the report sent, every step that matters is done.
    expect(nextGuideStep(finished(["done", "done", "done"]))).toBeNull();
    expect(nextGuideStep(finished(["done", "done", "skipped"]))).toBeNull();
    expect(optionalLeft(finished(["done", "done", "done"]))).toEqual([]);
  });
});
