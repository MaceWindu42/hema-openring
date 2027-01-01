// The step tracker at the top of a division's page: which steps a format
// has, which one is current at each stage, and why a step cannot be done
// yet, with the link that fixes it.
import { describe, expect, it } from "vitest";
import { currentStep, divisionSteps, drawBlocked, type DivisionFacts } from "./division-steps";

const empty: DivisionFacts = {
  id: "d1",
  format: "poolsThenElimination",
  entered: 0,
  drawNeedsCheckIn: true,
  gearAtDoor: true,
  ready: 0,
  notCheckedIn: 0,
  gearToPass: 0,
  poolsDrawn: false,
  poolMatchesMade: false,
  poolsComplete: false,
  tieBreaksOpen: 0,
  advanced: false,
  complete: false,
  final: false,
  poolDone: 0,
  poolTotal: 0,
};

const ready = (count: number): Partial<DivisionFacts> => ({ entered: count, ready: count });
const at = (facts: Partial<DivisionFacts>) => currentStep(divisionSteps({ ...empty, ...facts }));
const ids = (facts: Partial<DivisionFacts>) => divisionSteps({ ...empty, ...facts }).map((step) => step.id);

describe("the steps each format has", () => {
  it("shows every step for pools then a bracket", () => {
    expect(ids({})).toEqual(["setup", "people", "checkIn", "draw", "poolMatches", "poolsDone", "advance", "bracket", "final"]);
  });
  it("leaves out the bracket steps for pools only", () => {
    expect(ids({ format: "poolsOnly" })).toEqual(["setup", "people", "checkIn", "draw", "poolMatches", "poolsDone", "final"]);
  });
  it("leaves out the pool steps for a bracket only, and calls the cut the seeding", () => {
    expect(ids({ format: "eliminationOnly" })).toEqual(["setup", "people", "checkIn", "advance", "bracket", "final"]);
    expect(divisionSteps({ ...empty, format: "eliminationOnly" }).find((step) => step.id === "advance")?.label).toBe("Confirm the seeding");
  });
  it("numbers the steps from 1 and never uses a long dash", () => {
    const steps = divisionSteps(empty);
    expect(steps.map((step) => step.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(JSON.stringify(steps)).not.toMatch(/[–—]/);
  });
});

describe("the current step at each stage", () => {
  it("asks for people in an empty division, never for the draw", () => {
    const step = at({});
    expect(step?.id).toBe("people");
    expect(step?.todo).toMatch(/^Tick people already in the event/);
    const steps = divisionSteps(empty);
    expect(steps.filter((item) => item.state === "done").map((item) => item.id)).toEqual(["setup"]);
    expect(steps.filter((item) => item.state === "later").map((item) => item.id)).toContain("draw");
  });

  it("still asks for people when only one is entered", () => {
    expect(at({ ...ready(1) })?.id).toBe("people");
    expect(at({ ...ready(1) })?.todo).toBe("Only 1 person is entered. Add at least one more.");
  });

  it("asks for check-in when people are entered but not checked in, and the division wants it", () => {
    const step = at({ entered: 6, ready: 0, notCheckedIn: 6 });
    expect(step?.id).toBe("checkIn");
    expect(step?.label).toBe("Check people in and check their gear");
  });

  it("lets the organiser go on without everyone once two are ready", () => {
    const some = { entered: 6, ready: 4, notCheckedIn: 2 };
    expect(at(some)?.id).toBe("checkIn");
    expect(at(some)?.todo).toMatch(/^4 of 6 are ready\. .*left out of the draw\.$/);
    expect(at({ ...some, goOnWithoutAll: true })?.id).toBe("draw");
    // Not with fewer than two ready.
    expect(at({ entered: 6, ready: 1, notCheckedIn: 5, goOnWithoutAll: true })?.id).toBe("checkIn");
  });

  it("skips check-in when the draw takes everyone entered", () => {
    expect(at({ ...ready(5), drawNeedsCheckIn: false })?.id).toBe("draw");
    expect(divisionSteps({ ...empty, ...ready(5), drawNeedsCheckIn: false })[2].line).toBe("The draw takes everyone entered, checked in or not.");
  });

  it("follows pools then a bracket from the draw to the final", () => {
    const base = { ...ready(8) };
    expect(at(base)?.id).toBe("draw");
    expect(at({ ...base, poolsDrawn: true })?.id).toBe("poolMatches");
    const fighting = { ...base, poolsDrawn: true, poolMatchesMade: true, poolDone: 3, poolTotal: 12 };
    expect(at(fighting)?.id).toBe("poolsDone");
    expect(divisionSteps({ ...empty, ...fighting }).find((step) => step.id === "poolsDone")?.line).toBe("3 of 12 pool matches finished.");
    expect(at({ ...fighting, poolsComplete: true, tieBreaksOpen: 1 })?.todo).toBe("A tie-break match is waiting to be fought.");
    const pooled = { ...fighting, poolsComplete: true, poolDone: 12 };
    expect(at(pooled)?.id).toBe("advance");
    expect(at({ ...pooled, advanced: true })?.id).toBe("bracket");
    expect(at({ ...pooled, advanced: true, complete: true })?.id).toBe("final");
    expect(at({ ...pooled, advanced: true, complete: true })?.blocked).toBeNull();
    expect(at({ ...pooled, advanced: true, complete: true, final: true })).toBeNull();
  });

  it("follows pools only to the placings", () => {
    const pooled = { ...ready(5), format: "poolsOnly" as const, poolsDrawn: true, poolMatchesMade: true, poolsComplete: true, complete: true, poolDone: 10, poolTotal: 10 };
    expect(at(pooled)?.id).toBe("final");
  });

  it("follows a bracket only from the seeding", () => {
    const bracket = { ...ready(6), format: "eliminationOnly" as const };
    expect(at(bracket)?.id).toBe("advance");
    expect(at({ ...bracket, advanced: true })?.id).toBe("bracket");
    // Once the bracket is made, people and check-in count as done even if
    // someone has withdrawn since.
    expect(divisionSteps({ ...empty, format: "eliminationOnly", entered: 1, ready: 1, advanced: true }).slice(0, 3).map((step) => step.state)).toEqual(["done", "done", "done"]);
  });
});

describe("the words for each step", () => {
  it("gives an instruction until a step is done, then a short result", () => {
    const labels = (facts: Partial<DivisionFacts>) => divisionSteps({ ...empty, ...facts }).map((step) => step.label);
    expect(labels({})).toEqual([
      "Set up",
      "Add the people",
      "Check people in and check their gear",
      "Make the pools",
      "Put the pools on rings",
      "Fight the pool matches",
      "Confirm who goes through",
      "Fight the bracket",
      "Finish the division",
    ]);
    expect(labels({ ...ready(8), poolsDrawn: true }).slice(1, 5)).toEqual(["People added", "Checked in and gear passed", "Pools made", "Put the pools on rings"]);
  });
  it("keeps the reason to one sentence", () => {
    for (const format of ["poolsThenElimination", "poolsOnly", "roundRobin", "poolsThenFinalPool", "eliminationOnly"] as const) {
      for (const step of divisionSteps({ ...empty, format })) expect(step.why.split(". ").length).toBe(1);
    }
  });
});

describe("why a step cannot be done yet", () => {
  it("says nobody is entered, and links to adding people", () => {
    expect(drawBlocked({ ...empty })).toEqual({ reason: "Nobody is entered yet. A pool needs at least 2 people.", fix: { label: "Add people", href: "/desk/division/d1#now" } });
  });
  it("says only one is entered", () => {
    expect(drawBlocked({ ...empty, ...ready(1) })?.reason).toBe("Only 1 person is entered. A pool needs at least 2.");
    expect(drawBlocked({ ...empty, ...ready(1), format: "eliminationOnly" })?.reason).toBe("Only 1 person is entered. A bracket needs at least 2.");
  });
  it("says who is not ready, and links to check-in for the division", () => {
    const blocked = drawBlocked({ ...empty, entered: 6, ready: 1, notCheckedIn: 4, gearToPass: 1 });
    expect(blocked?.reason).toBe(
      "Only 1 of the 6 people entered is ready for the draw (4 people not checked in, 1 person with gear still to pass). The draw only takes people who are checked in with their gear passed. A pool needs at least 2.",
    );
    expect(blocked?.fix).toEqual({ label: "Open check-in for this division", href: "/desk/check-in?division=d1" });
  });
  it("is clear once two are ready", () => {
    expect(drawBlocked({ ...empty, entered: 6, ready: 2, notCheckedIn: 4 })).toBeNull();
  });
  it("shows the block on the draw step and on a bracket's seeding step", () => {
    const steps = divisionSteps({ ...empty, entered: 3, ready: 0, notCheckedIn: 3, goOnWithoutAll: true });
    expect(steps.find((step) => step.id === "draw")?.blocked?.fix.label).toBe("Open check-in for this division");
    expect(divisionSteps({ ...empty, format: "eliminationOnly", ...ready(1) }).find((step) => step.id === "advance")?.blocked?.reason).toMatch(/^Only 1 person/);
  });
});
