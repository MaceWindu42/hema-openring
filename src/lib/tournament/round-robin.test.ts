import { describe, expect, it } from "vitest";
import { backToBackCount, poolMatchCount, roundRobin } from "./round-robin";

const people = (count: number) => Array.from({ length: count }, (_, index) => `p${index + 1}`);
const SIZES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

describe("a pool's matches", () => {
  it("has nothing to fight with fewer than two people", () => {
    expect(roundRobin([])).toEqual([]);
    expect(roundRobin(["only"])).toEqual([]);
  });

  it.each(SIZES)("pairs everyone in a pool of %i with everyone else exactly once", (size) => {
    const ids = people(size);
    const order = roundRobin(ids);
    expect(order).toHaveLength(poolMatchCount(size));
    const met = new Set<string>();
    for (const match of order) {
      expect(match.red).not.toBe(match.blue);
      expect(ids).toContain(match.red);
      expect(ids).toContain(match.blue);
      const pair = [match.red, match.blue].sort().join(" v ");
      expect(met.has(pair), `${pair} meet twice`).toBe(false);
      met.add(pair);
    }
    expect(met.size).toBe((size * (size - 1)) / 2);
  });

  it.each(SIZES)("shares red and blue fairly in a pool of %i", (size) => {
    const ids = people(size);
    const red = new Map<string, number>(ids.map((id) => [id, 0]));
    const blue = new Map<string, number>(ids.map((id) => [id, 0]));
    for (const match of roundRobin(ids)) {
      red.set(match.red, (red.get(match.red) ?? 0) + 1);
      blue.set(match.blue, (blue.get(match.blue) ?? 0) + 1);
    }
    for (const id of ids) {
      expect(Math.abs((red.get(id) ?? 0) - (blue.get(id) ?? 0)), `${id} in a pool of ${size}`).toBeLessThanOrEqual(1);
    }
  });

  it.each(SIZES)("runs in rounds in a pool of %i: nobody fights twice in a round, and rounds come in order", (size) => {
    const order = roundRobin(people(size));
    const rounds = order.map((match) => match.round);
    expect([...rounds].sort((a, b) => a - b)).toEqual(rounds);
    const lastRound = size % 2 === 0 ? size - 1 : size;
    expect(Math.max(...rounds)).toBe(lastRound);
    for (let round = 1; round <= lastRound; round++) {
      const inRound = order.filter((match) => match.round === round).flatMap((match) => [match.red, match.blue]);
      expect(new Set(inRound).size).toBe(inRound.length);
      // Everyone fights in every round, except the one who sits out of an odd pool.
      expect(inRound.length).toBe(size % 2 === 0 ? size : size - 1);
    }
  });

  it.each([5, 6, 7, 8, 9, 10, 11, 12])("gives nobody two matches in a row in a pool of %i", (size) => {
    expect(backToBackCount(roundRobin(people(size)))).toBe(0);
  });

  it("keeps back-to-back matches to the fewest a small pool allows", () => {
    // Three people: every match shares a fighter with the next (2 in all).
    expect(backToBackCount(roundRobin(people(3)))).toBe(2);
    // Four people: the six matches make three rounds of two. A fighter
    // must carry over at each of the two joins between rounds.
    expect(backToBackCount(roundRobin(people(4)))).toBe(2);
  });

  it("spreads each fighter's matches through the running order", () => {
    for (const size of [5, 6, 8]) {
      const ids = people(size);
      const order = roundRobin(ids);
      for (const id of ids) {
        const places = order.map((match, index) => (match.red === id || match.blue === id ? index : -1)).filter((index) => index !== -1);
        const gaps = places.slice(1).map((place, index) => place - places[index]);
        // Never more than two rounds' worth of matches between two of a
        // fighter's matches.
        expect(Math.max(...gaps), `${id} in a pool of ${size}`).toBeLessThanOrEqual(size);
      }
    }
  });

  it("always gives the same order for the same pool", () => {
    expect(roundRobin(people(6))).toEqual(roundRobin(people(6)));
  });

  it("uses the people's own ids, whatever they are", () => {
    const order = roundRobin(["ines", "kaveh", "linnea"]);
    expect(order.map((match) => [match.red, match.blue].sort().join("+")).sort()).toEqual(["ines+kaveh", "ines+linnea", "kaveh+linnea"]);
  });
});
