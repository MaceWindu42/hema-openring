// Ready-made ways to split a division into pools, so nobody has to know
// what number to type: how many pools, how big, how many matches that is,
// how many fights each person gets and about how long the rings are busy.
// Also how much each ring has to do once the pools are on rings.
//
// A pool is fought on one ring, so the time is that of the busiest ring.
//
// Pure: used by pages in the browser.
import { BIG_POOL, MIN_POOL_SIZE, POOL_SIZE, matchesInPool, maxPools, poolCountForSize, poolSizes } from "./tournament/pools";

export interface PoolChoice {
  count: number;
  // Biggest first.
  sizes: number[];
  matches: number;
  // Fights each person gets, fewest and most.
  fightsMin: number;
  fightsMax: number;
  // How long the busiest ring fights, before any rest.
  minutes: number;
  // Rings the pools can use at once.
  rings: number;
  // Marked "Best for most events". Only one choice is.
  best: boolean;
}

// What most events use.
const BEST = { min: 5, max: 7 };
const MOST_CHOICES = 4;

const sum = (numbers: readonly number[]) => numbers.reduce((total, value) => total + value, 0);

// Pools take the rings in turn, the way a new draw puts them there.
function busiestRing(sizes: readonly number[], rings: number): number {
  const loads = Array.from({ length: rings }, () => 0);
  sizes.forEach((size, index) => (loads[index % rings] += matchesInPool(size)));
  return Math.max(...loads);
}

// One way of splitting, worked out in full.
export function poolChoice(people: number, count: number, ringCount: number, matchMinutes: number): PoolChoice {
  const sizes = poolSizes(people, count);
  const rings = Math.max(1, Math.min(ringCount, count));
  return {
    count,
    sizes,
    matches: sum(sizes.map(matchesInPool)),
    fightsMin: sizes[sizes.length - 1] - 1,
    fightsMax: sizes[0] - 1,
    minutes: busiestRing(sizes, rings) * matchMinutes,
    rings,
    best: false,
  };
}

// The most sensible of these: pools of 5 to 7 where there are any, keeping
// the rings evenly busy, then nearest the usual size.
function bestCount(counts: readonly number[], people: number, ringCount: number): number {
  const inBand = counts.filter((count) => {
    const sizes = poolSizes(people, count);
    return sizes[0] <= BEST.max && sizes[sizes.length - 1] >= BEST.min;
  });
  // 1 when every ring has the same to do, more the more one ring waits on.
  const unevenness = (count: number) => {
    const sizes = poolSizes(people, count);
    return Math.round((busiestRing(sizes, ringCount) * ringCount * 10) / sum(sizes.map(matchesInPool))) / 10;
  };
  const fromUsual = (count: number) => Math.abs(people / count - POOL_SIZE.usual);
  const ranked = [...(inBand.length > 0 ? inBand : counts)].sort(
    (a, b) => (inBand.length > 0 ? unevenness(a) - unevenness(b) : 0) || fromUsual(a) - fromUsual(b) || b - a,
  );
  return ranked[0];
}

// Two to four choices where there are that many sensible ones, the smallest
// pools first. "include" is a number of pools that must be among them, such
// as the one the division was set up for.
export function poolChoices(people: number, ringCount: number, matchMinutes: number, include?: number): PoolChoice[] {
  if (people < MIN_POOL_SIZE) return [];
  const rings = Math.max(1, ringCount);
  const sensible = [...new Set([3, 4, 5, 6, 7, 8].map((size) => poolCountForSize(people, size)))].filter((count) => {
    const sizes = poolSizes(people, count);
    return sizes[0] <= BIG_POOL && sizes[sizes.length - 1] >= POOL_SIZE.min;
  });
  // Two people can only be one pool of 2.
  const counts = sensible.length > 0 ? sensible : [1];
  const best = bestCount(counts, people, rings);
  const wanted = include !== undefined && include >= 1 && include <= maxPools(people) ? include : best;
  const kept = [...new Set([best, wanted])];
  const rest = counts.filter((count) => !kept.includes(count)).sort((a, b) => Math.abs(a - best) - Math.abs(b - best) || b - a);
  return [...kept, ...rest.slice(0, MOST_CHOICES - kept.length)]
    .sort((a, b) => b - a)
    .map((count) => ({ ...poolChoice(people, count, rings, matchMinutes), best: count === best }));
}

// "about 1 hour 25 minutes": to the nearest 5 minutes, or 10 above 2 hours.
export function aboutTime(minutes: number): string {
  const step = minutes > 120 ? 10 : 5;
  const rounded = Math.max(step, Math.round(minutes / step) * step);
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  const parts = [hours > 0 ? `${hours} ${hours === 1 ? "hour" : "hours"}` : "", rest > 0 ? `${rest} minutes` : ""];
  return `about ${parts.filter(Boolean).join(" ")}`;
}

const either = (low: number, high: number) => (low === high ? `${low}` : high === low + 1 ? `${low} or ${high}` : `${low} to ${high}`);

// "2 pools, 6 or 7 people each"
export function choiceTitle(choice: PoolChoice): string {
  const small = choice.sizes[choice.sizes.length - 1];
  const big = choice.sizes[0];
  if (choice.count === 1) return `1 pool of ${big} people`;
  return `${choice.count} pools, ${either(small, big)} people each`;
}

// "36 matches, 5 or 6 fights each, about 1 hour 25 minutes on 2 rings"
export function choiceDetail(choice: PoolChoice): string {
  const matches = `${choice.matches} ${choice.matches === 1 ? "match" : "matches"}`;
  const fights = `${either(choice.fightsMin, choice.fightsMax)} ${choice.fightsMax === 1 ? "fight" : "fights"} each`;
  return `${matches}, ${fights}, ${aboutTime(choice.minutes)} on ${choice.rings === 1 ? "1 ring" : `${choice.rings} rings`}`;
}

// ---------------------------------------------------------------------------
// Pools on rings
// ---------------------------------------------------------------------------

export interface RingPool {
  number: number;
  name: string;
  ringNumber: number;
  // Its matches in all.
  total: number;
}

export interface RingLoad {
  ring: number;
  pools: string[];
  matches: number;
  minutes: number;
}

// What each ring has to do, from this division.
export function ringLoads(pools: readonly RingPool[], ringCount: number, matchMinutes: number): RingLoad[] {
  return Array.from({ length: ringCount }, (_, index) => {
    const own = pools.filter((pool) => pool.ringNumber === index + 1);
    const matches = sum(own.map((pool) => pool.total));
    return { ring: index + 1, pools: own.map((pool) => pool.name), matches, minutes: matches * matchMinutes };
  });
}

// A gap smaller than this is not worth a warning.
const UNEVEN_MINUTES = 20;

// When one ring has far more to do than another and moving pools would
// help, the pools to move, biggest first onto the quietest ring. Empty
// when things are as even as this can make them.
export function evenRings(pools: readonly RingPool[], ringCount: number, matchMinutes: number): { number: number; ringNumber: number }[] {
  const now = ringLoads(pools, ringCount, matchMinutes).map((load) => load.matches);
  if ((Math.max(...now) - Math.min(...now)) * matchMinutes < UNEVEN_MINUTES) return [];
  const loads = Array.from({ length: ringCount }, () => 0);
  const moves: { number: number; ringNumber: number }[] = [];
  for (const pool of [...pools].sort((a, b) => b.total - a.total || a.number - b.number)) {
    // Stays where it is when its ring is as quiet as any.
    const quietest = Math.min(...loads);
    const ring = loads[pool.ringNumber - 1] === quietest ? pool.ringNumber - 1 : loads.indexOf(quietest);
    loads[ring] += pool.total;
    if (ring + 1 !== pool.ringNumber) moves.push({ number: pool.number, ringNumber: ring + 1 });
  }
  return Math.max(...loads) < Math.max(...now) ? moves : [];
}
