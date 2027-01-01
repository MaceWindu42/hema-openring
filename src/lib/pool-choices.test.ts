// The ready-made pool choices, and how the rings are shared.
import { describe, expect, it } from "vitest";
import { aboutTime, choiceDetail, choiceTitle, evenRings, poolChoices, ringLoads, type RingPool } from "./pool-choices";

const sizes = (people: number, rings = 2) => poolChoices(people, rings, 4).map((choice) => choice.sizes);
const best = (people: number, rings = 2) => poolChoices(people, rings, 4).find((choice) => choice.best)?.sizes;

describe("ready-made pool choices", () => {
  it("offers nothing for fewer than two people", () => {
    expect(poolChoices(0, 2, 4)).toEqual([]);
    expect(poolChoices(1, 2, 4)).toEqual([]);
  });

  it("offers one pool when there are too few to split", () => {
    for (const people of [2, 3, 4, 5]) expect(sizes(people)).toEqual([[people]]);
    expect(best(2)).toEqual([2]);
  });

  it("gives 13 people a choice, smallest pools first, with 6 or 7 marked best", () => {
    expect(sizes(13)).toEqual([[4, 3, 3, 3], [5, 4, 4], [7, 6]]);
    expect(best(13)).toEqual([7, 6]);
  });

  it("marks exactly one of two to four choices for a big division, keeping rings even", () => {
    for (const people of [13, 40, 200]) {
      for (const rings of [1, 2, 3, 8]) {
        const choices = poolChoices(people, rings, 4);
        expect(choices.length).toBeGreaterThanOrEqual(2);
        expect(choices.length).toBeLessThanOrEqual(4);
        expect(choices.filter((choice) => choice.best)).toHaveLength(1);
        for (const choice of choices) {
          expect(choice.sizes.reduce((a, b) => a + b, 0)).toBe(people);
          expect(Math.max(...choice.sizes)).toBeLessThanOrEqual(8);
          expect(Math.min(...choice.sizes)).toBeGreaterThanOrEqual(3);
        }
        const marked = best(people, rings) ?? [];
        expect(Math.max(...marked)).toBeLessThanOrEqual(7);
        expect(Math.min(...marked)).toBeGreaterThanOrEqual(5);
      }
    }
    // 40 on 2 rings: 6 pools share out exactly.
    expect(best(40)).toEqual([7, 7, 7, 7, 6, 6]);
  });

  it("keeps the number of pools the division was set up for", () => {
    const choices = poolChoices(13, 2, 4, 1);
    expect(choices.map((choice) => choice.count)).toContain(1);
    expect(choices.find((choice) => choice.best)?.count).toBe(2);
    // One that cannot be made is left out.
    expect(poolChoices(13, 2, 4, 50).map((choice) => choice.count)).toEqual([4, 3, 2]);
  });

  it("says each choice in plain words, timed by the busiest ring", () => {
    const two = poolChoices(13, 2, 4).find((choice) => choice.count === 2)!;
    expect(choiceTitle(two)).toBe("2 pools, 6 or 7 people each");
    // 21 matches on one ring, 15 on the other, at 4 minutes.
    expect(choiceDetail(two)).toBe("36 matches, 5 or 6 fights each, about 1 hour 25 minutes on 2 rings");
    expect(choiceDetail(poolChoices(13, 1, 4).find((choice) => choice.count === 2)!)).toBe("36 matches, 5 or 6 fights each, about 2 hours 20 minutes on 1 ring");
    expect(choiceTitle(poolChoices(2, 2, 4)[0])).toBe("1 pool of 2 people");
    expect(choiceDetail(poolChoices(2, 2, 4)[0])).toBe("1 match, 1 fight each, about 5 minutes on 1 ring");
  });

  it("rounds times", () => {
    expect(aboutTime(1)).toBe("about 5 minutes");
    expect(aboutTime(58)).toBe("about 1 hour");
    expect(aboutTime(84)).toBe("about 1 hour 25 minutes");
    expect(aboutTime(184)).toBe("about 3 hours");
  });
});

const pool = (number: number, ringNumber: number, total: number): RingPool => ({ number, name: `Pool ${"ABCD"[number - 1]}`, ringNumber, total });

describe("pools on rings", () => {
  it("adds up each ring", () => {
    expect(ringLoads([pool(1, 1, 21), pool(2, 1, 15)], 2, 4)).toEqual([
      { ring: 1, pools: ["Pool A", "Pool B"], matches: 36, minutes: 144 },
      { ring: 2, pools: [], matches: 0, minutes: 0 },
    ]);
  });

  it("moves pools only when it would help", () => {
    expect(evenRings([pool(1, 1, 21), pool(2, 1, 15)], 2, 4)).toEqual([{ number: 2, ringNumber: 2 }]);
    expect(evenRings([pool(1, 1, 21), pool(2, 2, 15)], 2, 4)).toEqual([]);
    // One pool cannot be split.
    expect(evenRings([pool(1, 2, 21)], 2, 4)).toEqual([]);
    expect(evenRings([pool(1, 1, 10), pool(2, 1, 10), pool(3, 1, 10), pool(4, 2, 10)], 2, 4)).toEqual([{ number: 2, ringNumber: 2 }]);
  });
});
