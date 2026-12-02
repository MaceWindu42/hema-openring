// Drawing pools.
//
// drawPools takes the people entered in a division, how many pools to make
// and a draw number, and returns who is in which pool. The same people, the
// same number of pools and the same draw number always give the same draw,
// whatever order the people are handed over in, so "show me that draw again"
// works. A different draw number gives a different draw.
//
// What the draw does, in order:
//   1. People with a seed number go in first, strongest first, in a
//      serpentine: pools 1, 2, 3, then 3, 2, 1, and so on. That keeps the
//      strongest apart and the pools level.
//   2. Everyone else goes in after, in an order that is random but fixed by
//      the draw number, one club at a time with the biggest club first. Each
//      person goes to one of the smallest pools so far, and among those to
//      the one with the fewest people from their own club.
//
// Spreading clubmates is the organiser's choice ("spreadClubs", on unless
// switched off). Switched off, step 2 ignores clubs entirely: everyone else
// goes in in random order, each to one of the smallest pools.
//
// Pool sizes never differ by more than one.
//
// Pure: no database or framework imports.
import { compareText, makeRandom, shuffled } from "./random";

export interface DrawEntrant {
  id: string;
  club: string;
  // The seed number on the person's entry: 1 is the strongest. Null when
  // none was given.
  seed: number | null;
}

// "Pool A", "Pool B", and after "Pool Z", "Pool AA".
export function poolName(number: number): string {
  let rest = Math.max(1, Math.floor(number));
  let letters = "";
  while (rest > 0) {
    rest -= 1;
    letters = String.fromCharCode(65 + (rest % 26)) + letters;
    rest = Math.floor(rest / 26);
  }
  return `Pool ${letters}`;
}

export const MIN_POOL_SIZE = 2;

// The most pools a number of people can fill.
export function maxPools(entrants: number): number {
  return Math.floor(entrants / MIN_POOL_SIZE);
}

// How many pools give pools of about the size asked for.
export function poolCountForSize(entrants: number, targetSize: number): number {
  if (entrants < MIN_POOL_SIZE) return 0;
  const size = Math.max(MIN_POOL_SIZE, Math.floor(targetSize));
  return Math.min(maxPools(entrants), Math.max(1, Math.round(entrants / size)));
}

// About how many people a division can ask for in each pool, and the
// usual choice. Pools of 5 to 7 are what most events use: with 6, 40
// people make 7 pools (5 of 6 and 2 of 5).
export const POOL_SIZE = { min: 3, max: 12, usual: 6 };
// Above this, a pool has so many matches that the draw warns about it.
export const BIG_POOL = 8;

// The sizes a number of pools comes to, biggest first: pool sizes never
// differ by more than one.
export function poolSizes(entrants: number, poolCount: number): number[] {
  if (poolCount < 1 || entrants < 1) return [];
  const small = Math.floor(entrants / poolCount);
  const big = entrants % poolCount;
  return Array.from({ length: poolCount }, (_, index) => (index < big ? small + 1 : small));
}

// Every pairing in a pool of this size: 7 people make 21 matches.
export const matchesInPool = (size: number) => (size * (size - 1)) / 2;

// What a pool size means, while the organiser chooses: "Pools of 7 mean
// 21 matches each." With a warning above BIG_POOL: "Pools of 20 mean 190
// matches each. Most events use 5 to 7."
export function poolSizeWords(size: number): { text: string; warn: boolean } {
  const text = `Pools of ${size} mean ${matchesInPool(size)} ${matchesInPool(size) === 1 ? "match" : "matches"} each.`;
  return size > BIG_POOL ? { text: `${text} Most events use 5 to 7.`, warn: true } : { text, warn: false };
}

// A round robin: the whole division in one pool, so everyone fights
// everyone. All of a pool's matches are fought on one ring (a pool has one
// ring, see Pool.ringNumber), so its size is what one ring can fight in a
// day: 16 people make 120 matches, about 8 hours at the usual 4 minutes a
// match, before any rest between fights. 20 would be 190 matches, more
// than a day on one ring. Above "long" (10 people, 45 matches, about 3
// hours) the organiser is warned. A final pool has the same limits.
export const ROUND_ROBIN = { max: 16, long: 10 };

// "4 hours and 24 minutes" from a number of minutes.
function hoursText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  if (hours === 0) return `${rest} minutes`;
  const hourText = `${hours} ${hours === 1 ? "hour" : "hours"}`;
  return rest === 0 ? hourText : `${hourText} and ${rest} ${rest === 1 ? "minute" : "minutes"}`;
}

// What a round robin of this many people means, while the organiser
// chooses and on the division's page: "8 people fight 28 matches, everyone
// against everyone, all on one ring." Above ROUND_ROBIN.long it warns that
// the day is long, and above ROUND_ROBIN.max that it cannot be drawn.
// "what" names the pool: "a round robin" or "the final pool".
export function roundRobinWords(people: number, options: { minutes?: number; what?: string } = {}): { text: string; warn: boolean; tooMany: boolean } {
  const minutes = options.minutes ?? 4;
  const what = options.what ?? "a round robin";
  const matches = matchesInPool(people);
  const matchWord = matches === 1 ? "match" : "matches";
  if (people < MIN_POOL_SIZE) return { text: `${capitalFirst(what)} needs at least 2 people.`, warn: false, tooMany: false };
  if (people > ROUND_ROBIN.max) {
    return {
      text: `${people} people would fight ${matches} matches, all on one ring. ${capitalFirst(what)} takes at most ${ROUND_ROBIN.max} people (${matchesInPool(ROUND_ROBIN.max)} matches). For more, use pools, then a final pool.`,
      warn: true,
      tooMany: true,
    };
  }
  const text = `${people} people fight ${matches} ${matchWord}, everyone against everyone, all on one ring.`;
  if (people > ROUND_ROBIN.long) {
    return {
      text: `${text} That is a long day: about ${hoursText(matches * minutes)} at ${minutes} minutes a match, before any rest between fights. Pools, then a final pool, is quicker.`,
      warn: true,
      tooMany: false,
    };
  }
  return { text, warn: false, tooMany: false };
}

function capitalFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// A plain reason the draw cannot be made, or null when it can.
export function drawProblem(entrants: number, poolCount: number): string | null {
  if (entrants < MIN_POOL_SIZE) return "A pool needs at least two people. Enter more people in this division first.";
  if (!Number.isInteger(poolCount) || poolCount < 1) return "Choose at least one pool.";
  if (poolCount > maxPools(entrants)) {
    const most = maxPools(entrants);
    return `${entrants} people can fill at most ${most} ${most === 1 ? "pool" : "pools"}, because a pool needs at least two people.`;
  }
  return null;
}

// "4 pools: 2 of 5 and 2 of 4".
export function describeSizes(sizes: readonly number[]): string {
  const counts = new Map<number, number>();
  for (const size of sizes) counts.set(size, (counts.get(size) ?? 0) + 1);
  const parts = [...counts.entries()].sort((a, b) => b[0] - a[0]).map(([size, count]) => `${count} of ${size}`);
  return `${sizes.length} ${sizes.length === 1 ? "pool" : "pools"}: ${parts.join(" and ")}`;
}

// People with no club are never treated as clubmates of each other.
function clubKey(entrant: DrawEntrant): string {
  const club = entrant.club.trim().toLowerCase().replace(/\s+/g, " ");
  return club === "" ? `no-club:${entrant.id}` : `club:${club}`;
}

// Returns the pools in order, each a list of person ids in the order they
// were drawn into it.
export function drawPools(
  entrants: readonly DrawEntrant[],
  poolCount: number,
  drawSeed: number,
  options: { spreadClubs?: boolean } = {},
): string[][] {
  const spreadClubs = options.spreadClubs ?? true;
  const problem = drawProblem(entrants.length, poolCount);
  if (problem) throw new Error(problem);
  const random = makeRandom(drawSeed);
  const everyone = [...entrants].sort((a, b) => compareText(a.id, b.id));
  const pools: DrawEntrant[][] = Array.from({ length: poolCount }, () => []);

  // 1. Seeded people, strongest first, in a serpentine.
  const seeded = everyone
    .filter((entrant) => entrant.seed !== null)
    .sort((a, b) => (a.seed as number) - (b.seed as number) || compareText(a.id, b.id));
  seeded.forEach((entrant, index) => {
    const row = Math.floor(index / poolCount);
    const column = index % poolCount;
    pools[row % 2 === 0 ? column : poolCount - 1 - column].push(entrant);
  });

  // 2. Everyone else, biggest club first, in an order fixed by the draw number.
  const unseeded = shuffled(
    everyone.filter((entrant) => entrant.seed === null),
    random,
  );
  const clubs = new Map<string, DrawEntrant[]>();
  for (const entrant of unseeded) {
    const key = clubKey(entrant);
    clubs.set(key, [...(clubs.get(key) ?? []), entrant]);
  }
  // A stable sort: clubs of the same size keep their random order.
  const byClub = [...clubs.values()].sort((a, b) => b.length - a.length);
  // Which pool wins when two are equally good, so pool 1 is not always first.
  const preference = shuffled(
    pools.map((_, index) => index),
    random,
  );

  for (const entrant of spreadClubs ? byClub.flat() : unseeded) {
    // With clubs not spread, every person counts as a club of their own.
    const key = spreadClubs ? clubKey(entrant) : `person:${entrant.id}`;
    const smallest = Math.min(...pools.map((pool) => pool.length));
    let best = -1;
    let bestClubmates = Infinity;
    for (const index of preference) {
      if (pools[index].length !== smallest) continue;
      const clubmates = pools[index].filter((other) => clubKey(other) === key).length;
      if (clubmates < bestClubmates) {
        best = index;
        bestClubmates = clubmates;
      }
    }
    pools[best].push(entrant);
  }

  return pools.map((pool) => pool.map((entrant) => entrant.id));
}

// Where the draw had to put clubmates together: one line for each club
// with more than one person in a pool. Empty when every pool has at most
// one person from each club.
export function clubmateNotes(pools: readonly (readonly { club: string }[])[]): string[] {
  const notes: string[] = [];
  pools.forEach((pool, index) => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const member of pool) {
      const name = member.club.trim();
      if (name === "") continue;
      const key = name.toLowerCase().replace(/\s+/g, " ");
      const seen = counts.get(key) ?? { name, count: 0 };
      seen.count += 1;
      counts.set(key, seen);
    }
    for (const { name, count } of counts.values()) {
      if (count > 1) notes.push(`${poolName(index + 1)} has ${count} people from ${name}.`);
    }
  });
  return notes;
}
