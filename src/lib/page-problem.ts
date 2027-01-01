// What the "something broke" page says and does, by the address it
// happened on. Plain functions, so the choice can be tested.

// Screens that stand on their own at a ring or on a wall, often with no
// mouse or keyboard beside them, so they must come back by themselves.
const SCREENS = ["/ring", "/board", "/overview", "/live", "/start"];

export type ProblemPlace = "desk" | "screen" | "other";

const under = (path: string, start: string) => path === start || path.startsWith(`${start}/`);

export function problemPlace(path: string): ProblemPlace {
  if (under(path, "/desk")) return "desk";
  return SCREENS.some((start) => under(path, start)) ? "screen" : "other";
}

// How long a screen waits before it tries again by itself.
export const SCREEN_RETRY_MS = 10_000;

export const PROBLEM_TEXT: Record<ProblemPlace, string> = {
  desk: "Everything saved before this is still there. Try again. If it keeps happening, open Today and carry on from there.",
  screen: "This screen tries again by itself every 10 seconds. Hits already scored are kept.",
  other: "Try again. If it keeps happening, ask the organiser to check the server.",
};
