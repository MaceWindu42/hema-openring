import { describe, expect, it } from "vitest";
import { clubmateNotes, describeSizes, drawPools, drawProblem, maxPools, poolCountForSize, poolName, poolSizes, poolSizeWords, POOL_SIZE, type DrawEntrant } from "./pools";
import { makeRandom, shuffled } from "./random";

const CLUBS = ["Ironwood", "Harbour Lane", "Three Rivers", "Greywater", "Saltmarsh", "Fenbridge"];

// A made-up entry list: "clubSizes" people in each club, nobody seeded.
function entrantsFrom(clubSizes: number[]): DrawEntrant[] {
  const list: DrawEntrant[] = [];
  clubSizes.forEach((size, club) => {
    for (let index = 0; index < size; index++) list.push({ id: `c${club}-p${index}`, club: CLUBS[club] ?? `Club ${club}`, seed: null });
  });
  return list;
}

// A random entry list from a starting number, so a failure can be repeated.
function randomEntrants(seed: number): DrawEntrant[] {
  const random = makeRandom(seed);
  const count = 2 + Math.floor(random() * 39);
  const clubCount = 1 + Math.floor(random() * 6);
  const seededCount = Math.floor(random() * Math.min(count, 9));
  return Array.from({ length: count }, (_, index) => ({
    id: `r${seed}-${index}`,
    club: random() < 0.15 ? "" : CLUBS[Math.floor(random() * clubCount)],
    seed: index < seededCount ? index + 1 : null,
  }));
}

describe("pool names", () => {
  it("go A, B, C and carry on past Z", () => {
    expect([1, 2, 3, 26, 27, 28, 52, 53].map(poolName)).toEqual(["Pool A", "Pool B", "Pool C", "Pool Z", "Pool AA", "Pool AB", "Pool AZ", "Pool BA"]);
  });
});

describe("how many pools", () => {
  it("follows a target size", () => {
    expect(poolCountForSize(20, 5)).toBe(4);
    expect(poolCountForSize(18, 5)).toBe(4);
    expect(poolCountForSize(8, 4)).toBe(2);
    expect(poolCountForSize(7, 20)).toBe(1);
    // Never more pools than there are pairs of people.
    expect(poolCountForSize(5, 2)).toBe(2);
    expect(poolCountForSize(1, 4)).toBe(0);
  });

  it("is refused in plain words when it cannot be done", () => {
    expect(drawProblem(1, 1)).toMatch(/at least two people/);
    expect(drawProblem(8, 0)).toMatch(/at least one pool/);
    expect(drawProblem(5, 3)).toBe("5 people can fill at most 2 pools, because a pool needs at least two people.");
    expect(drawProblem(8, 4)).toBeNull();
    expect(maxPools(9)).toBe(4);
    expect(() => drawPools(entrantsFrom([3]), 2, 1)).toThrow(/at most 1 pool,/);
  });

  it("is described by its sizes", () => {
    expect(describeSizes([5, 5, 4, 4])).toBe("4 pools: 2 of 5 and 2 of 4");
    expect(describeSizes([4])).toBe("1 pool: 1 of 4");
  });
});

describe("drawing pools", () => {
  it("puts everyone in exactly one pool, with sizes that differ by at most one", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const entrants = randomEntrants(seed);
      for (const poolCount of new Set([1, 2, 3, Math.max(1, Math.floor(entrants.length / 5)), maxPools(entrants.length)])) {
        if (drawProblem(entrants.length, poolCount)) continue;
        const pools = drawPools(entrants, poolCount, seed * 7);
        expect(pools).toHaveLength(poolCount);
        const everyone = pools.flat();
        expect(everyone).toHaveLength(entrants.length);
        expect(new Set(everyone).size).toBe(entrants.length);
        expect([...everyone].sort()).toEqual(entrants.map((entrant) => entrant.id).sort());
        const sizes = pools.map((pool) => pool.length);
        expect(Math.max(...sizes) - Math.min(...sizes), `seed ${seed}, ${poolCount} pools`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("gives the same draw for the same draw number, whatever order the people are handed over in", () => {
    const entrants = entrantsFrom([5, 4, 4, 3, 2, 1]);
    const first = drawPools(entrants, 4, 20261121);
    expect(drawPools(entrants, 4, 20261121)).toEqual(first);
    expect(drawPools([...entrants].reverse(), 4, 20261121)).toEqual(first);
    expect(drawPools(shuffled(entrants, makeRandom(99)), 4, 20261121)).toEqual(first);
  });

  it("gives a different draw for a different draw number", () => {
    const entrants = entrantsFrom([5, 4, 4, 3, 2, 1]);
    const draws = new Set(Array.from({ length: 12 }, (_, index) => JSON.stringify(drawPools(entrants, 4, 1000 + index))));
    expect(draws.size).toBeGreaterThan(8);
  });

  it("spreads each club across the pools as evenly as it can when nobody is seeded", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const random = makeRandom(seed);
      const sizes = Array.from({ length: 2 + Math.floor(random() * 5) }, () => 1 + Math.floor(random() * 8));
      const entrants = entrantsFrom(sizes);
      const poolCount = 1 + Math.floor(random() * Math.min(6, maxPools(entrants.length)));
      const clubOf = new Map(entrants.map((entrant) => [entrant.id, entrant.club]));
      const pools = drawPools(entrants, poolCount, seed);
      sizes.forEach((_, club) => {
        const counts = pools.map((pool) => pool.filter((id) => clubOf.get(id) === CLUBS[club]).length);
        expect(Math.max(...counts) - Math.min(...counts), `seed ${seed}: ${CLUBS[club]} is spread ${counts.join(", ")}`).toBeLessThanOrEqual(1);
      });
    }
  });

  it("ignores clubs when the organiser switches spreading off, and still keeps the sizes even and the draw repeatable", () => {
    const entrants = entrantsFrom([8, 4]);
    let together = false;
    for (let seed = 1; seed <= 30; seed++) {
      const pools = drawPools(entrants, 4, seed, { spreadClubs: false });
      expect(pools.flat().sort()).toEqual(entrants.map((entrant) => entrant.id).sort());
      expect(pools.map((pool) => pool.length)).toEqual([3, 3, 3, 3]);
      expect(drawPools([...entrants].reverse(), 4, seed, { spreadClubs: false })).toEqual(pools);
      // Spreading would put exactly two of the club of eight in every pool.
      if (pools.some((pool) => pool.filter((id) => id.startsWith("c0-")).length !== 2)) together = true;
    }
    expect(together).toBe(true);
  });

  it("keeps four clubmates out of each other's pools when there are four pools", () => {
    const entrants = entrantsFrom([4, 4, 4, 4]);
    for (let seed = 1; seed <= 25; seed++) {
      const clubOf = new Map(entrants.map((entrant) => [entrant.id, entrant.club]));
      for (const pool of drawPools(entrants, 4, seed)) {
        expect(new Set(pool.map((id) => clubOf.get(id))).size).toBe(4);
      }
    }
  });

  it("does not treat people with no club as clubmates", () => {
    const entrants: DrawEntrant[] = [
      ...entrantsFrom([4]),
      ...Array.from({ length: 4 }, (_, index) => ({ id: `solo-${index}`, club: " ", seed: null })),
    ];
    for (let seed = 1; seed <= 25; seed++) {
      const pools = drawPools(entrants, 4, seed);
      // The four clubmates are split one to a pool. The people with no
      // club fill the other places.
      for (const pool of pools) expect(pool.filter((id) => id.startsWith("c0-")).length).toBe(1);
    }
  });

  it("places seeded people first, strongest first, in a serpentine", () => {
    const entrants: DrawEntrant[] = [
      ...Array.from({ length: 8 }, (_, index) => ({ id: `seed-${index + 1}`, club: "Ironwood", seed: index + 1 })),
      ...entrantsFrom([0, 3, 3, 2]),
    ];
    for (let seed = 1; seed <= 25; seed++) {
      const pools = drawPools(entrants, 4, seed);
      expect(pools.map((pool) => pool.slice(0, 2))).toEqual([
        ["seed-1", "seed-8"],
        ["seed-2", "seed-7"],
        ["seed-3", "seed-6"],
        ["seed-4", "seed-5"],
      ]);
      expect(pools.map((pool) => pool.length)).toEqual([4, 4, 4, 4]);
    }
  });

  it("uses the seed number, not the order people were entered in, and puts unseeded people after", () => {
    const entrants: DrawEntrant[] = [
      { id: "a", club: "", seed: null },
      { id: "b", club: "", seed: 2 },
      { id: "c", club: "", seed: 1 },
      { id: "d", club: "", seed: null },
    ];
    const pools = drawPools(entrants, 2, 5);
    expect(pools[0][0]).toBe("c");
    expect(pools[1][0]).toBe("b");
    expect(pools.flat().sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("fills around the seeds with the fewest clubmates it can", () => {
    // Two seeds from Ironwood are in pools A and B. The two unseeded
    // Ironwood people must go to pools C and D.
    const entrants: DrawEntrant[] = [
      { id: "s1", club: "Ironwood", seed: 1 },
      { id: "s2", club: "Ironwood", seed: 2 },
      { id: "s3", club: "Greywater", seed: 3 },
      { id: "s4", club: "Greywater", seed: 4 },
      { id: "i1", club: "Ironwood", seed: null },
      { id: "i2", club: "Ironwood", seed: null },
      { id: "g1", club: "Greywater", seed: null },
      { id: "g2", club: "Greywater", seed: null },
    ];
    for (let seed = 1; seed <= 25; seed++) {
      const pools = drawPools(entrants, 4, seed);
      expect(pools.map((pool) => [...pool].sort().join("+")).every((pool) => /^(g\d\+s[12]|i\d\+s[34])$/.test(pool)), JSON.stringify(pools)).toBe(true);
    }
  });
});

describe("clubmates in one pool", () => {
  it("are pointed out, pool by pool", () => {
    expect(
      clubmateNotes([
        [{ club: "Ironwood" }, { club: "ironwood " }, { club: "Greywater" }],
        [{ club: "" }, { club: "" }, { club: "Greywater" }],
      ]),
    ).toEqual(["Pool A has 2 people from Ironwood."]);
  });
});

describe("the pool count the draw offers first", () => {
  it("comes from about 6 in each pool unless the division asks for another size", () => {
    expect(POOL_SIZE.usual).toBe(6);
    expect(poolCountForSize(40, POOL_SIZE.usual)).toBe(7);
    expect(describeSizes(poolSizes(40, 7))).toBe("7 pools: 5 of 6 and 2 of 5");
    expect(poolSizes(40, 6)).toEqual([7, 7, 7, 7, 6, 6]);
    expect(poolCountForSize(64, 8)).toBe(8);
    expect(poolCountForSize(7, POOL_SIZE.usual)).toBe(1);
    expect(poolCountForSize(1, POOL_SIZE.usual)).toBe(0);
  });

  it("says how many matches a pool size means, and warns above 8", () => {
    expect(poolSizeWords(7)).toEqual({ text: "Pools of 7 mean 21 matches each.", warn: false });
    expect(poolSizeWords(8).warn).toBe(false);
    expect(poolSizeWords(20)).toEqual({ text: "Pools of 20 mean 190 matches each. Most events use 5 to 7.", warn: true });
    expect(poolSizeWords(2).text).toBe("Pools of 2 mean 1 match each.");
  });
});
