// The club's class times as plain functions: busy blocks with the
// changeover gap, the earliest free start, the warnings for matches that
// now run into a class, their words, and the new order that keeps a busy
// fighter's matches clear of their class.
import { describe, expect, it } from "vitest";
import { CLASS_CHANGEOVER_MS, busyBlocks, classClashText, classClashes, clearOrder, commitmentLine, freeFrom, type ClassCommitment, type ClashMatch } from "./commitments";

const MIN = 60_000;
const T = Date.UTC(2026, 11, 5, 9, 0, 0);
const at = (minutes: number) => T + minutes * MIN;
const clock = (ms: number) => {
  const date = new Date(ms);
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
};

const lesson = (personId: string, from: number, to: number, extra: Partial<ClassCommitment> = {}): ClassCommitment => ({
  personId,
  name: personId === "ada" ? "Ada Example" : "Bram Example",
  role: "instructor",
  sessionId: `class-${personId}-${from}`,
  title: "Longsword basics",
  start: at(from),
  end: at(to),
  location: "Studio B",
  ...extra,
});

const bout = (key: string, red: string | null, blue: string | null, from: number, length = 10, extra: Partial<ClashMatch> = {}): ClashMatch => ({
  key,
  matchId: key,
  ringNumber: 2,
  division: "Example rapier",
  stage: "Pool A",
  red: { id: red },
  blue: { id: blue },
  start: at(from),
  end: at(from + length),
  startedAt: null,
  ...extra,
});

describe("busy blocks", () => {
  it("widens each class by the changeover gap either side and joins blocks that meet", () => {
    expect(CLASS_CHANGEOVER_MS).toBe(15 * MIN);
    const blocks = busyBlocks([lesson("ada", 60, 120), lesson("ada", 140, 170), lesson("ada", 300, 330), lesson("bram", 0, 30)]);
    expect(blocks.get("ada")).toEqual([
      { from: at(45), to: at(185) },
      { from: at(285), to: at(345) },
    ]);
    expect(blocks.get("bram")).toEqual([{ from: at(-15), to: at(45) }]);
  });

  it("finds the earliest start that keeps a match out of every block", () => {
    const blocks = busyBlocks([lesson("ada", 60, 120)]).get("ada");
    expect(freeFrom(at(0), 10 * MIN, blocks)).toBe(at(0));
    // 09:40 to 09:50 would run into the gap before the class at 10:00.
    expect(freeFrom(at(40), 10 * MIN, blocks)).toBe(at(135));
    expect(freeFrom(at(35), 10 * MIN, blocks)).toBe(at(35));
    expect(freeFrom(at(40), 10 * MIN, undefined)).toBe(at(40));
  });
});

describe("matches that run into a class", () => {
  it("names who, which class and by how much, once for each class", () => {
    const clashes = classClashes([bout("m1", "ada", "x", 50), bout("m2", "x", "ada", 70), bout("m3", "bram", "y", 0)], [lesson("ada", 60, 120)]);
    expect(clashes).toHaveLength(1);
    // 09:50 to 10:00, and 15 minutes after it, runs 15 minutes into the class at 10:00.
    expect(clashes[0]).toMatchObject({ personId: "ada", matchKey: "m1", overlapMinutes: 15, title: "Longsword basics" });
    expect(classClashText(clashes[0], clock)).toBe(
      "Ada Example teaches Longsword basics (Studio B) from 10:00 to 11:00. Their match on ring 2 (Example rapier, Pool A) is expected at about 09:50, which runs into the class by 15 minutes, counting 15 minutes either side to change and get there. Move the match, or ask the club to move the class.",
    );
  });

  it("counts the gap after a class too, and only after for a match already under way", () => {
    expect(classClashes([bout("m1", "ada", "x", 130)], [lesson("ada", 60, 120)])[0]?.overlapMinutes).toBe(5);
    expect(classClashes([bout("m1", "ada", "x", 136)], [lesson("ada", 60, 120)])).toEqual([]);
    const live = classClashes([bout("m1", "ada", "x", 40, 10, { startedAt: at(40) })], [lesson("ada", 60, 120, { role: "volunteer", title: "Kids' sabre", location: null })]);
    expect(live[0]).toMatchObject({ underWay: true, overlapMinutes: 5 });
    expect(classClashText(live[0], clock)).toMatch(/^Ada Example volunteers at Kids' sabre from 10:00 to 11:00\. Their match on ring 2 \(Example rapier, Pool A\) is on now and expected to end at about 09:50, which runs into the class by 5 minutes/);
  });

  it("leaves out classes already over, matches with no time, and people not known yet", () => {
    expect(classClashes([bout("m1", "ada", "x", 50)], [lesson("ada", 60, 120)], { now: at(121) })).toEqual([]);
    expect(classClashes([{ ...bout("m1", "ada", "x", 50), start: null, end: null }], [lesson("ada", 60, 120)])).toEqual([]);
    expect(classClashes([bout("m1", null, null, 50)], [lesson("ada", 60, 120)])).toEqual([]);
    expect(classClashes([bout("m1", "ada", "x", 50)], [])).toEqual([]);
  });

  it("writes a class for a list", () => {
    expect(commitmentLine(lesson("ada", 60, 150), clock)).toBe("Teaching Longsword basics, 10:00 to 11:30, Studio B");
    expect(commitmentLine(lesson("ada", 60, 150, { role: "assistant", location: null }), clock)).toBe("Assisting at Longsword basics, 10:00 to 11:30");
  });
});

describe("keeping a busy fighter's matches clear of their class", () => {
  it("moves only the matches that may move, to just before the first match planned after them", () => {
    const order = clearOrder([
      { id: "a", start: at(0), held: false },
      { id: "busy", start: at(140), held: true },
      { id: "b", start: at(10), held: false },
      { id: "c", start: at(130), held: false },
      { id: "d", start: at(150), held: false },
      { id: "late", start: null, held: false },
    ]);
    expect(order).toEqual(["a", "b", "c", "busy", "d", "late"]);
  });

  it("leaves a list alone when nothing was held back", () => {
    expect(clearOrder([{ id: "a", start: at(0), held: false }, { id: "busy", start: at(10), held: true }, { id: "b", start: at(20), held: false }])).toEqual(["a", "busy", "b"]);
    expect(clearOrder([{ id: "busy", start: at(500), held: true }, { id: "a", start: at(0), held: false }])).toEqual(["a", "busy"]);
  });
});
