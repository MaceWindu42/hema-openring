// A small random number maker that always gives the same numbers for the
// same starting number. A pool draw stores its starting number (the "draw
// number"), so the very same draw can be shown again later.
//
// Pure: no imports.

// Returns a function that gives the next number from 0 up to, not
// including, 1. (The mulberry32 method.)
export function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// A copy of the list in a random order (Fisher-Yates).
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const list = [...items];
  for (let index = list.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [list[index], list[other]] = [list[other], list[index]];
  }
  return list;
}

// Plain text order that does not depend on the computer's language settings.
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
