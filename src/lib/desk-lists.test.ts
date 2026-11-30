import { describe, expect, it } from "vitest";
import { blockCount, blockPart, fighterGroups, planBlocks, ringWaitLine, shortWaitText, type BlockMatch } from "./desk-lists";

const at = (minutes: number) => minutes * 60_000;
const when = (time: number) => `10:${String(time / 60_000).padStart(2, "0")}`;

function match(key: string, divisionId: string, stage: string | null, start: number | null, extra: Partial<BlockMatch> = {}): BlockMatch {
  return { key, divisionId, division: divisionId.toUpperCase(), stage, start, end: start === null ? null : start + at(5), status: "waiting", predicted: false, ...extra };
}

describe("a ring's day as blocks", () => {
  it("names the part of a division a match belongs to", () => {
    expect(blockPart("Pool B")).toBe("Pools");
    expect(blockPart("Pool A tie-break")).toBe("Pools");
    expect(blockPart("Quarter-final")).toBe("Bracket");
    expect(blockPart("Losers round 2")).toBe("Bracket");
    expect(blockPart("Tie-break match")).toBe("Tie-breaks");
    expect(blockPart(null)).toBe("Added by hand");
  });

  it("puts each run of one division's pool or bracket in a block, with its times", () => {
    const blocks = planBlocks([
      match("1", "open", "Pool A", at(0), { status: "on now" }),
      match("2", "open", "Pool A", at(5)),
      match("3", "open", "Pool B", at(10)),
      match("4", "sabre", "Semi-final", at(15)),
      match("5", "sabre", "Final", null, { predicted: true }),
      match("6", "open", "Pool A", at(20)),
    ]);
    // Pools that share a ring take turns, so a division's pools in a row
    // are one block, named after the pools in it.
    expect(blocks.map((block) => [block.division, block.label, block.matches.length])).toEqual([
      ["OPEN", "Pools A and B", 3],
      ["SABRE", "Bracket", 2],
      ["OPEN", "Pool A", 1],
    ]);
    expect(blocks[0]).toMatchObject({ start: at(0), onNow: true, predicted: 0 });
    expect(blocks[1]).toMatchObject({ start: at(15), end: at(20), onNow: false, predicted: 1 });
    // The pools coming back later are their own block, with their own key.
    expect(new Set(blocks.map((block) => block.key)).size).toBe(3);
    expect(blockCount(blocks[1])).toBe("2 matches, 1 predicted");
    expect(blockCount(blocks[2])).toBe("1 match");
    expect(planBlocks([])).toEqual([]);
  });
});

describe("what a ring tile says it is waiting for", () => {
  it("names who and why, in a short line", () => {
    expect(shortWaitText("Waiting for Marit Solberg, fighting on ring 2", null, when)).toBe("Waiting for Marit Solberg (on ring 2)");
    expect(shortWaitText("Waiting for gear check: Marit Solberg", null, when)).toBe("Waiting for Marit Solberg (gear check)");
    expect(shortWaitText("Waiting for Marit Solberg, sent to the gear table", null, when)).toBe("Waiting for Marit Solberg (sent to the gear table)");
    expect(shortWaitText("Waiting for Marit Solberg, resting between fights", at(42), when)).toBe("Waiting for Marit Solberg (resting until 10:42)");
    expect(shortWaitText("Something new", null, when)).toBe("Something new");
  });

  it("takes the first match the ring passes over, or says it plainly", () => {
    expect(
      ringWaitLine(
        [
          { status: "finished", waitingFor: null, restingUntil: null },
          { status: "waiting", waitingFor: "Waiting for gear check: Ada Quill", restingUntil: null },
          { status: "waiting", waitingFor: "Waiting for Bo Lind, fighting on ring 3", restingUntil: null },
        ],
        when,
      ),
    ).toBe("Waiting for Ada Quill (gear check)");
    expect(ringWaitLine([{ status: "waiting", waitingFor: null, restingUntil: null }], when)).toBe("Waiting for a fighter");
  });
});

describe("fighters in groups", () => {
  it("puts people in no division first, then each division's people", () => {
    const fighters = [
      { id: "a", divisions: ["Open"] },
      { id: "b", divisions: [] },
      { id: "c", divisions: ["Open", "Sabre"] },
    ];
    const groups = fighterGroups(fighters, ["Open", "Sabre", "Rapier"]);
    expect(groups.unentered.map((fighter) => fighter.id)).toEqual(["b"]);
    expect(groups.byDivision.map((group) => [group.name, group.fighters.map((fighter) => fighter.id)])).toEqual([
      ["Open", ["a", "c"]],
      ["Sabre", ["c"]],
    ]);
  });
});
