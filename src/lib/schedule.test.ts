import { describe, expect, it } from "vitest";
import { clockAt, momentOf } from "./event-days";
import { MINUTE_MS } from "./planner";
import {
  buildSchedule,
  estimatePart,
  fighterSheet,
  fighterSlotText,
  partsOf,
  plannedPeople,
  publicMoment,
  ringsText,
  scheduleText,
  slotLabel,
  slotsFromMatches,
  type ScheduleDivisionInput,
} from "./schedule";

const ZONE = "Europe/London";
const clock = (at: number) => clockAt(at, ZONE, true);
const at = (date: string, time: string) => momentOf(date, time, ZONE) as number;
const base = { poolSize: 6, bracketType: "single" as const, bronzeMatch: true, lengthMs: 5 * MINUTE_MS, restMs: 0 };

describe("the parts of a division", () => {
  it("follows the format", () => {
    expect(partsOf("poolsOnly")).toEqual(["pools"]);
    expect(partsOf("roundRobin")).toEqual(["roundRobin"]);
    expect(partsOf("eliminationOnly")).toEqual(["bracket"]);
    expect(partsOf("poolsThenElimination")).toEqual(["pools", "bracket"]);
    expect(partsOf("poolsThenFinalPool")).toEqual(["pools", "finalPool"]);
  });

  it("plans for the expected number while entries are still coming in", () => {
    expect(plannedPeople(10, 24)).toEqual({ people: 24, from: "expected" });
    expect(plannedPeople(30, 24)).toEqual({ people: 30, from: "entered" });
    expect(plannedPeople(12, null)).toEqual({ people: 12, from: "entered" });
  });
});

describe("how long a part takes", () => {
  it("shares pools out over the rings", () => {
    // 12 people in pools of 6: two pools of 15 matches.
    expect(estimatePart({ ...base, kind: "pools", people: 12, rings: [1, 2] })).toEqual({ kind: "pools", matches: 30, durationMs: 75 * MINUTE_MS });
    expect(estimatePart({ ...base, kind: "pools", people: 12, rings: [1] }).durationMs).toBe(150 * MINUTE_MS);
  });

  it("uses the pools as drawn", () => {
    expect(estimatePart({ ...base, kind: "pools", people: 9, poolSizes: [5, 4], rings: [1, 2] })).toEqual({ kind: "pools", matches: 16, durationMs: 50 * MINUTE_MS });
  });

  it("counts rest between fights, as the rings do", () => {
    // Three people: every match shares a fighter with the one before, so
    // the ring waits out the rest twice.
    const pool = estimatePart({ ...base, kind: "pools", people: 3, poolSize: 3, lengthMs: 4 * MINUTE_MS, restMs: 5 * MINUTE_MS, rings: [1] });
    expect(pool.matches).toBe(3);
    expect(pool.durationMs).toBe(22 * MINUTE_MS);
  });

  it("puts a round robin and a final pool on one ring", () => {
    expect(estimatePart({ ...base, kind: "roundRobin", people: 6, rings: [1, 2] })).toEqual({ kind: "roundRobin", matches: 15, durationMs: 75 * MINUTE_MS });
    expect(estimatePart({ ...base, kind: "finalPool", people: 4, rings: [3, 4] })).toEqual({ kind: "finalPool", matches: 6, durationMs: 30 * MINUTE_MS });
  });

  it("runs a bracket round by round, the bronze match and the final on one ring", () => {
    const length = { ...base, lengthMs: 4 * MINUTE_MS };
    // 8 people: 4 quarter-finals, 2 semi-finals, the bronze match and the final.
    expect(estimatePart({ ...length, kind: "bracket", people: 8, rings: [1] })).toEqual({ kind: "bracket", matches: 8, durationMs: 32 * MINUTE_MS });
    // Two rings: two waves of quarter-finals, the semis side by side, then
    // the bronze match and the final one after the other.
    expect(estimatePart({ ...length, kind: "bracket", people: 8, rings: [1, 2] }).durationMs).toBe(20 * MINUTE_MS);
    // 6 people: two first-round matches (two byes).
    expect(estimatePart({ ...length, kind: "bracket", people: 6, bronzeMatch: false, rings: [1] }).matches).toBe(5);
  });

  it("gives a double elimination bracket about two matches for each person", () => {
    expect(estimatePart({ ...base, kind: "bracket", bracketType: "double", people: 8, rings: [1, 2] }).matches).toBe(14);
    expect(estimatePart({ ...base, kind: "bracket", bracketType: "double", people: 2, rings: [1] }).matches).toBe(1);
  });

  it("is nothing with fewer than two people", () => {
    expect(estimatePart({ ...base, kind: "pools", people: 1, rings: [1] })).toEqual({ kind: "pools", matches: 0, durationMs: 0 });
    expect(estimatePart({ ...base, kind: "bracket", people: 0, rings: [1] }).durationMs).toBe(0);
  });
});

const SAT = "2026-06-13";
const SUN = "2026-06-14";
const days = [
  { id: "day-1", date: SAT, name: "Saturday", hallCloses: "18:00" },
  { id: "day-2", date: SUN, name: "Sunday", hallCloses: "" },
];

function division(over: Partial<ScheduleDivisionInput> & { id: string; name: string }): ScheduleDivisionInput {
  return {
    format: "poolsThenElimination",
    bracketType: "single",
    bronzeMatch: true,
    advanceCount: 8,
    poolSize: 6,
    entered: 12,
    expected: null,
    entrants: [],
    lengthMs: 5 * MINUTE_MS,
    restMs: 0,
    dayId: "day-1",
    bracketDayId: "day-1",
    startTime: "09:30",
    bracketStartTime: "",
    rings: [1, 2],
    secondRings: [1, 2],
    drawnPools: null,
    secondPeople: null,
    ...over,
  };
}

describe("the tentative schedule", () => {
  it("works each division out from its start, its parts one after the other", () => {
    const schedule = buildSchedule({ days, divisions: [division({ id: "ls", name: "Longsword" })], zone: ZONE, clock });
    const item = schedule.days[0].items[0];
    // Pools 75 minutes, a 10 minute break, then the bracket of 8 (25
    // minutes, said as 30: a finish is rounded up to the quarter hour).
    expect(item.parts.map((part) => [part.kind, clock(part.start), clock(part.end)])).toEqual([
      ["pools", "09:30", "10:45"],
      ["bracket", "10:55", "11:25"],
    ]);
    expect(item.start).toBe(at(SAT, "09:30"));
    expect(item.matches).toBe(38);
    expect(schedule.warnings).toEqual([]);
  });

  it("starts the bracket at its own time when that is later", () => {
    const schedule = buildSchedule({ days, divisions: [division({ id: "ls", name: "Longsword", bracketStartTime: "13:00" })], zone: ZONE, clock });
    expect(clock(schedule.days[0].items[0].parts[1].start)).toBe("13:00");
  });

  it("puts a bracket on a later day as its own line", () => {
    const schedule = buildSchedule({ days, divisions: [division({ id: "ls", name: "Longsword", bracketDayId: "day-2", bracketStartTime: "10:00" })], zone: ZONE, clock });
    expect(schedule.days[0].items.map((item) => item.parts.map((part) => part.kind))).toEqual([["pools"]]);
    expect(schedule.days[1].items[0]).toMatchObject({ laterPart: true, startSet: true });
    expect(clock(schedule.days[1].items[0].start)).toBe("10:00");
  });

  it("starts a division with no start of its own when its day starts", () => {
    const schedule = buildSchedule({
      days,
      divisions: [division({ id: "ls", name: "Longsword", startTime: "10:00", rings: [1], secondRings: [1] }), division({ id: "rp", name: "Rapier", startTime: "", rings: [2], secondRings: [2] })],
      zone: ZONE,
      clock,
    });
    const rapier = schedule.days[0].items.find((item) => item.divisionId === "rp");
    expect(rapier).toMatchObject({ startSet: false });
    expect(clock(rapier?.start ?? 0)).toBe("10:00");
  });

  it("warns when two divisions use the same ring at the same time", () => {
    const schedule = buildSchedule({
      days,
      divisions: [division({ id: "ls", name: "Longsword" }), division({ id: "rp", name: "Rapier", startTime: "10:00", rings: [2, 3], secondRings: [2, 3] })],
      zone: ZONE,
      clock,
    });
    expect(schedule.warnings).toEqual([
      { dayId: "day-1", kind: "ring", text: "Longsword and Rapier both use ring 2 from about 10:00 to 11:15. Give one of them other rings or a later start." },
    ]);
  });

  it("warns when two divisions on their own rings share people at the same time", () => {
    const schedule = buildSchedule({
      days,
      divisions: [
        division({ id: "ls", name: "Longsword", rings: [1], secondRings: [1], entrants: ["a", "b", "c"] }),
        division({ id: "rp", name: "Rapier", startTime: "11:00", rings: [2], secondRings: [2], entrants: ["b", "c", "d"] }),
      ],
      zone: ZONE,
      clock,
    });
    expect(schedule.warnings.map((warning) => warning.kind)).toEqual(["people"]);
    expect(schedule.warnings[0].text).toMatch(/^Longsword and Rapier run at the same time, from about 11:00 to .*, and 2 people are in both\. They will wait for each other, so both may run late\.$/);
  });

  it("says nothing about shared people when the times do not overlap", () => {
    const schedule = buildSchedule({
      days,
      divisions: [
        division({ id: "ls", name: "Longsword", format: "poolsOnly", rings: [1], entrants: ["a", "b"] }),
        division({ id: "rp", name: "Rapier", format: "poolsOnly", startTime: "14:00", rings: [2], entrants: ["a", "b"] }),
      ],
      zone: ZONE,
      clock,
    });
    expect(schedule.warnings).toEqual([]);
  });

  it("warns when a day runs past the hall's closing time", () => {
    const schedule = buildSchedule({ days, divisions: [division({ id: "ls", name: "Longsword", startTime: "17:00", format: "poolsOnly" })], zone: ZONE, clock });
    expect(schedule.warnings).toEqual([
      { dayId: "day-1", kind: "hall", text: "Saturday: Longsword is expected to end at about 18:15, after the hall closes at 18:00. Start earlier, use more rings or move a division to another day." },
    ]);
  });

  it("plans for the expected number of people", () => {
    const schedule = buildSchedule({ days, divisions: [division({ id: "ls", name: "Longsword", format: "poolsOnly", entered: 4, expected: 24 })], zone: ZONE, clock });
    expect(schedule.days[0].items[0]).toMatchObject({ people: 24, peopleFrom: "expected", matches: 60 });
  });

  it("writes plain text to paste", () => {
    const schedule = buildSchedule({
      days,
      divisions: [
        division({ id: "ls", name: "Longsword", format: "poolsOnly", entered: 12 }),
        division({ id: "rp", name: "Rapier", format: "roundRobin", entered: 6, startTime: "13:00", rings: [3], dayId: "day-2", bracketDayId: "day-2" }),
      ],
      zone: ZONE,
      clock,
    });
    expect(scheduleText(schedule, "Made-up Open", clock)).toBe(
      [
        "Made-up Open: schedule",
        "Times are a guess and may change. Final times are on the day.",
        "",
        "Saturday 13 June",
        "09:30 Longsword, Rings 1 and 2, about 09:30 to 10:45",
        "",
        "Sunday 14 June",
        "13:00 Rapier, Ring 3, about 13:00 to 14:15",
      ].join("\n"),
    );
  });

  it("leaves a division with nobody in it out of the warnings and the text", () => {
    const schedule = buildSchedule({
      days,
      divisions: [division({ id: "ls", name: "Longsword", format: "poolsOnly" }), division({ id: "op", name: "Open", entered: 0 })],
      zone: ZONE,
      clock,
    });
    const open = schedule.days[0].items.find((item) => item.divisionId === "op");
    expect(open).toMatchObject({ matches: 0 });
    expect(open?.end).toBe(open?.start);
    expect(schedule.warnings).toEqual([]);
    expect(scheduleText(schedule, "Made-up Open", clock)).not.toContain("Open,");
  });

  it("works across a change of the clocks in the event's own zone", () => {
    // The clocks go forward in London on 29 March 2026.
    const schedule = buildSchedule({
      days: [{ id: "day-1", date: "2026-03-29", name: "Sunday", hallCloses: "" }],
      divisions: [division({ id: "ls", name: "Longsword", format: "poolsOnly", startTime: "09:00" })],
      zone: ZONE,
      clock,
    });
    expect(clock(schedule.days[0].items[0].start)).toBe("09:00");
  });
});

describe("each fighter's times", () => {
  const matches = [
    { personIds: ["a", "b"], dayId: "day-1", divisionId: "ls", division: "Longsword", stage: "Pool A", ringNumber: 2, start: at(SAT, "10:30"), end: at(SAT, "10:35") },
    { personIds: ["a", "c"], dayId: "day-1", divisionId: "ls", division: "Longsword", stage: "Pool A tie-break", ringNumber: 2, start: at(SAT, "11:10"), end: at(SAT, "11:15") },
    { personIds: ["a", null], dayId: "day-1", divisionId: "ls", division: "Longsword", stage: "Semi-final", ringNumber: 1, start: at(SAT, "13:00"), end: at(SAT, "13:05") },
    { personIds: ["a", "d"], dayId: "day-1", divisionId: "ls", division: "Longsword", stage: "Pool A", ringNumber: 2, start: null, end: null },
  ];

  it("gathers a person's matches into one window for each pool and the bracket", () => {
    const slots = slotsFromMatches(matches).filter((slot) => slot.personId === "a");
    expect(slots.map((slot) => fighterSlotText(slot, clock))).toEqual(["Longsword: Pool A about 10:30 to 11:15, Ring 2", "Longsword: bracket about 13:00 to 13:05, Ring 1"]);
  });

  it("says when a part is not drawn yet, or only if they go through", () => {
    const base = { personId: "a", dayId: "day-1", divisionId: "ls", division: "Longsword", rings: [1, 2], start: at(SAT, "09:30"), end: at(SAT, "11:00") };
    expect(fighterSlotText({ ...base, label: "Pools", how: "estimate" }, clock)).toBe("Longsword: pools about 09:30 to 11:00, Rings 1 and 2 (not drawn yet)");
    expect(fighterSlotText({ ...base, label: "Bracket", how: "ifThrough", rings: [1] }, clock)).toBe("Longsword: bracket from about 09:30 if they go through, Ring 1");
  });

  it("names the group a match belongs to", () => {
    expect(slotLabel("Pool B")).toBe("Pool B");
    expect(slotLabel("Pool B tie-break")).toBe("Pool B");
    expect(slotLabel("Final pool tie-break")).toBe("Final pool");
    expect(slotLabel("Quarter-final")).toBe("Bracket");
    expect(slotLabel(null)).toBe("Matches");
  });

  it("lists people by name, or by club with no club last", () => {
    const people = [
      { id: "b", name: "Bea Lark", club: "Northgate" },
      { id: "a", name: "Ada Fern", club: "" },
      { id: "c", name: "Cy Moss", club: "Eastmere" },
    ];
    const slots = slotsFromMatches(matches);
    expect(fighterSheet(people, slots, "name")[0].people.map((person) => person.name)).toEqual(["Ada Fern", "Bea Lark", "Cy Moss"]);
    expect(fighterSheet(people, slots, "club").map((group) => group.club)).toEqual(["Eastmere", "Northgate", "No club"]);
    expect(fighterSheet(people, slots, "name")[0].people[0].slots).toHaveLength(2);
  });
});

describe("rough times for the public", () => {
  it("rounds down to five minutes", () => {
    expect(clock(publicMoment(at(SAT, "11:44")))).toBe("11:40");
    expect(clock(publicMoment(at(SAT, "11:40")))).toBe("11:40");
  });

  it("names rings in plain words", () => {
    expect(ringsText([2])).toBe("Ring 2");
    expect(ringsText([2, 1])).toBe("Rings 1 and 2");
    expect(ringsText([3, 1, 2])).toBe("Rings 1, 2 and 3");
  });
});

describe("classes on the tentative schedule", () => {
  const commitment = (from: string, to: string, extra: object = {}) => ({ personId: "b", name: "Ada Example", role: "instructor", sessionId: "class-1", title: "Longsword basics", start: at(SAT, from), end: at(SAT, to), location: null, ...extra });

  it("warns when someone entered has a class while their division runs, counting the gap", () => {
    const schedule = buildSchedule({
      days,
      divisions: [division({ id: "ls", name: "Longsword", entrants: ["a", "b", "c"] })],
      zone: ZONE,
      clock,
      commitments: [commitment("10:00", "11:00"), commitment("18:00", "19:00", { sessionId: "class-2" }), { ...commitment("10:00", "11:00"), personId: "z", sessionId: "class-3" }],
    });
    const classes = schedule.warnings.filter((warning) => warning.kind === "class");
    expect(classes).toHaveLength(1);
    expect(classes[0].text).toBe(
      "Ada Example teaches Longsword basics from 10:00 to 11:00, while Longsword's pools are expected to run (about 09:30 to 10:45). When the pool matches go on the rings, theirs are kept clear of the class where the plan allows.",
    );
  });

  it("says a bracket is not moved by itself", () => {
    const schedule = buildSchedule({ days, divisions: [division({ id: "ls", name: "Longsword", entrants: ["b"] })], zone: ZONE, clock, commitments: [commitment("11:00", "12:00")] });
    expect(schedule.warnings.filter((warning) => warning.kind === "class").map((warning) => warning.text)).toEqual([
      expect.stringMatching(/^Ada Example teaches Longsword basics from 11:00 to 12:00, while Longsword's bracket is expected to run \(about 10:55 to .*\)\. Their matches there are not moved by themselves: change the start, or ask the club to move the class\.$/),
    ]);
  });
});
