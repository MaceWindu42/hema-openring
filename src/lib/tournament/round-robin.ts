// The matches of one pool: everyone against everyone else, once.
//
// The order comes from the usual "circle" method, which makes rounds in
// which each person fights once (with an odd number of people, one sits out
// each round). Inside a round the matches are put in the order that gives
// the people who fought most recently the longest wait, so a fighter's
// matches are spread out as evenly as the pool's size allows. In a pool of
// three or four some back-to-back matches cannot be avoided.
//
// Red and blue are shared out so that nobody is red more than one time
// oftener than they are blue, or the other way round.
//
// Pure: no database or framework imports.

export interface Pairing {
  // 1 for the first round.
  round: number;
  red: string;
  blue: string;
}

// "ids" is the pool's people in their drawn order.
export function roundRobin(ids: readonly string[]): Pairing[] {
  const count = ids.length;
  if (count < 2) return [];
  // People are numbered by their place in the pool. -1 is "nobody": the
  // person drawn against it sits the round out.
  const circle: number[] = ids.map((_, index) => index);
  if (count % 2 === 1) circle.push(-1);
  const size = circle.length;

  const lastFought = new Array<number>(count).fill(-Infinity);
  const order: { round: number; a: number; b: number }[] = [];

  for (let round = 0; round < size - 1; round++) {
    const pairs: [number, number][] = [];
    for (let index = 0; index < size / 2; index++) {
      const a = circle[index];
      const b = circle[size - 1 - index];
      if (a !== -1 && b !== -1) pairs.push([Math.min(a, b), Math.max(a, b)]);
    }
    // Inside the round: whoever has waited longest goes first.
    while (pairs.length > 0) {
      let best = 0;
      let bestShortest = -Infinity;
      let bestTotal = -Infinity;
      pairs.forEach(([a, b], index) => {
        const waitA = order.length - lastFought[a];
        const waitB = order.length - lastFought[b];
        const shortest = Math.min(waitA, waitB);
        const total = waitA + waitB;
        if (shortest > bestShortest || (shortest === bestShortest && total > bestTotal)) {
          best = index;
          bestShortest = shortest;
          bestTotal = total;
        }
      });
      const [a, b] = pairs.splice(best, 1)[0];
      lastFought[a] = order.length;
      lastFought[b] = order.length;
      order.push({ round: round + 1, a, b });
    }
    // Turn the circle: the first person stays, everyone else moves one on.
    circle.splice(1, 0, circle.pop() as number);
  }

  return order.map(({ round, a, b }) => {
    // With a < b: the lower number is red when the two add up to an odd
    // number, the higher when they add up to an even one. That gives
    // everyone as near to half and half as the pool's size allows.
    const lowerIsRed = (a + b) % 2 === 1;
    return { round, red: ids[lowerIsRed ? a : b], blue: ids[lowerIsRed ? b : a] };
  });
}

// How many matches a pool of this many people has.
export function poolMatchCount(people: number): number {
  return people < 2 ? 0 : (people * (people - 1)) / 2;
}

// How many times a fighter has two matches in a row in a running order.
export function backToBackCount(order: readonly Pairing[]): number {
  let count = 0;
  for (let index = 1; index < order.length; index++) {
    const before = order[index - 1];
    const now = order[index];
    for (const id of [now.red, now.blue]) {
      if (id === before.red || id === before.blue) count += 1;
    }
  }
  return count;
}
