// The bracket drawn as a tree: where each match goes and the lines that
// join them.
import { describe, expect, it } from "vitest";
import { bracketMatch, bracketOf, doubleBracketOf, person } from "@/test/public-fixtures";
import { TREE, feedersOf, layoutTree } from "./bracket-tree";
import { bracketSections } from "./overview";
import type { PublicBracketRound } from "./public-types";
import { doubleFollowers, losersRoundCount, partKey } from "./tournament/double-elimination";

const centres = (layout: ReturnType<typeof layoutTree>, column: number) => layout.matches.filter((item) => item.column === column).map((item) => item.centre);
const step = TREE.cardHeight + TREE.gapY;

describe("the tree's shape", () => {
  it("stacks the first round evenly under the round names", () => {
    const layout = layoutTree(bracketOf(8).rounds, null);
    const first = centres(layout, 0);
    expect(first[0]).toBe(TREE.header + TREE.cardHeight / 2);
    first.slice(1).forEach((centre, index) => expect(centre - first[index]).toBeCloseTo(step));
    expect(layout.columns.map((column) => column.name)).toEqual(["Quarter-finals", "Semi-finals", "Final"]);
  });

  it("puts every later match midway between the two that feed it", () => {
    const layout = layoutTree(bracketOf(16).rounds, null);
    for (let column = 1; column < 4; column++) {
      const before = centres(layout, column - 1);
      centres(layout, column).forEach((centre, index) => expect(centre).toBeCloseTo((before[index * 2] + before[index * 2 + 1]) / 2));
    }
    // The final sits in the middle of the first round.
    const first = centres(layout, 0);
    expect(centres(layout, 3)[0]).toBeCloseTo((first[0] + first[7]) / 2);
  });

  it("joins each pair with a fork, and is as wide as its columns", () => {
    const layout = layoutTree(bracketOf(8).rounds, null);
    expect(layout.connectors.filter((item) => item.kind === "fork")).toHaveLength(3);
    expect(layout.connectors.every((item) => item.kind === "fork")).toBe(true);
    const fork = layout.connectors[0];
    expect(fork.kind === "fork" && [fork.x, fork.top, fork.bottom]).toEqual([TREE.cardWidth, centres(layout, 0)[0], centres(layout, 0)[1]]);
    expect(layout.width).toBe(3 * TREE.cardWidth + 2 * TREE.gapX);
  });

  it("draws the bronze match under the final, with room for its heading", () => {
    const layout = layoutTree(bracketOf(8).rounds, bracketOf(8).bronze);
    const final = layout.matches.find((item) => item.column === 2);
    expect(layout.bronze?.column).toBe(2);
    expect(layout.bronze?.headingTop).toBeGreaterThan((final?.top ?? 0) + TREE.cardHeight);
    expect(layout.bronze?.top).toBe((layout.bronze?.headingTop ?? 0) + TREE.bronzeHeading);
    expect(layout.height).toBeGreaterThanOrEqual((layout.bronze?.top ?? 0) + TREE.cardHeight);
  });

  it("keeps byes in their places, so an odd number of people still makes a true tree", () => {
    // Five people in a bracket of 8: three byes in the first round.
    const bye = (slot: number) => bracketMatch(8, slot, person(`b${slot}`, `Seed ${slot + 1}`), null, { status: "bye", blue: { fighter: null, seed: null, from: "Bye" } });
    const bracket = bracketOf(8, { "8:0": bye(0), "8:1": bye(1), "8:2": bye(2) });
    const layout = layoutTree(bracket.rounds, null);
    expect(centres(layout, 0)).toHaveLength(4);
    expect(centres(layout, 1)[0]).toBeCloseTo((centres(layout, 0)[0] + centres(layout, 0)[1]) / 2);
  });

  it("stacks a match whose feeders are on another page under the one before it, never on top of it", () => {
    // Only the final's half of a section: the semi-final column has one match
    // whose feeders are not on the page.
    const rounds: PublicBracketRound[] = [
      { round: 4, name: "Semi-finals", matches: [bracketMatch(4, 1, null, null)] },
      { round: 2, name: "Final", matches: [bracketMatch(2, 0, null, null)] },
    ];
    const layout = layoutTree(rounds, null);
    expect(centres(layout, 0)).toEqual([TREE.header + TREE.cardHeight / 2]);
    // The final has one feeder on the page: level with it, joined by a straight line.
    expect(centres(layout, 1)).toEqual(centres(layout, 0));
    expect(layout.connectors).toEqual([{ kind: "line", column: 1, x: TREE.cardWidth, y: centres(layout, 0)[0], length: TREE.gapX }]);
    // A column with feeders missing entirely still never overlaps.
    const loose = layoutTree([{ round: 8, name: "Quarter-finals", matches: [bracketMatch(8, 2, null, null), bracketMatch(8, 3, null, null)] }], null);
    expect(centres(loose, 0)[1] - centres(loose, 0)[0]).toBeCloseTo(step);
  });

  it("follows each section of a big bracket with the same rules", () => {
    for (const section of bracketSections(bracketOf(32))) {
      const layout = layoutTree(section.rounds, section.bronze);
      const all = layout.matches.map((item) => item.top);
      for (let column = 0; column < section.rounds.length; column++) {
        const here = centres(layout, column);
        here.slice(1).forEach((centre, index) => expect(centre - here[index]).toBeGreaterThanOrEqual(step - 1e-9));
      }
      expect(Math.min(...all)).toBeGreaterThanOrEqual(TREE.header - 1e-9);
    }
  });
});

describe("a tree too wide for one page", () => {
  it("draws only the columns asked for, each match where it is in the whole tree", () => {
    const losers = doubleBracketOf(16).losers;
    const whole = layoutTree(losers, null);
    const later = layoutTree(losers, null, TREE, { from: 3, to: 5 });
    expect(later.columns.map((column) => column.name)).toEqual(losers.slice(3).map((round) => round.name));
    expect(later.columns[0].x).toBe(0);
    expect(later.width).toBe(3 * TREE.cardWidth + 2 * TREE.gapX);
    expect(later.height).toBe(whole.height);
    // The same heights as in the whole tree.
    expect(centres(later, 0)).toEqual(centres(whole, 3));
    // Only the lines between the columns shown.
    expect(later.connectors.every((item) => item.column >= 1 && item.column <= 2)).toBe(true);
    expect(later.connectors).toHaveLength(whole.connectors.filter((item) => item.column >= 4).length);
  });

  it("keeps the bronze match only with the last column", () => {
    const bracket = bracketOf(16);
    expect(layoutTree(bracket.rounds, bracket.bronze, TREE, { from: 0, to: 1 }).bronze).toBeNull();
    expect(layoutTree(bracket.rounds, bracket.bronze, TREE, { from: 2, to: 3 }).bronze?.column).toBe(1);
  });
});

describe("double elimination", () => {
  it("takes the losers bracket's links from the bracket model: one feeder in a drop-in round, two in the rounds between", () => {
    for (const size of [8, 16, 32]) {
      const bracket = doubleBracketOf(size);
      bracket.losers.forEach((round, index) => {
        if (index === 0) return;
        const previous = bracket.losers[index - 1];
        for (const match of round.matches) {
          const fed = feedersOf(match, previous).map((item) => item.slot);
          // Straight from the model: every match of the round before whose winner comes here.
          const expected = previous.matches.filter((item) => doubleFollowers(size, "losers", item.round, item.slot)[0] === partKey("losers", match.round, match.slot)).map((item) => item.slot);
          expect(fed).toEqual(expected);
          expect(fed).toHaveLength(round.round % 2 === 0 ? 1 : 2);
        }
      });
      expect(bracket.losers).toHaveLength(losersRoundCount(size));
    }
  });

  it("draws a drop-in round level with the round before, joined by straight lines", () => {
    const losers = doubleBracketOf(16).losers;
    const layout = layoutTree(losers, null);
    // Losers round 2 takes its winners from round 1, one to one.
    expect(centres(layout, 1)).toEqual(centres(layout, 0));
    // Round 3 pairs them up again.
    const second = centres(layout, 1);
    centres(layout, 2).forEach((centre, index) => expect(centre).toBeCloseTo((second[index * 2] + second[index * 2 + 1]) / 2));
    expect(layout.connectors.filter((item) => item.kind === "line")).toHaveLength(4 + 2 + 1);
  });

  it("joins the grand final to its second match", () => {
    const bracket = doubleBracketOf(8);
    const rounds: PublicBracketRound[] = [
      { round: 1, name: "Grand final", matches: [bracket.grandFinal!] },
      { round: 0, name: "Grand final, second match", matches: [bracket.reset!] },
    ];
    const layout = layoutTree(rounds, null);
    expect(centres(layout, 1)).toEqual(centres(layout, 0));
    expect(layout.connectors).toHaveLength(1);
  });

  it("draws the winners bracket like a single elimination one", () => {
    const layout = layoutTree(doubleBracketOf(8).rounds, null);
    const first = centres(layout, 0);
    expect(centres(layout, 1)[0]).toBeCloseTo((first[0] + first[1]) / 2);
  });
});
