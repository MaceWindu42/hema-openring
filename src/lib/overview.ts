// What the overview screen shows, worked out from the public picture of the
// event. Everything here is a plain function of that picture and the time,
// so the screen itself only has to draw the answer, and all of it can be
// tested without a browser.
//
// No server-only imports: this runs in the browser.
import type { PublicCurrent, PublicResult, PublicRing, PublicState, PublicWaiting } from "./public-types";

// ---------------------------------------------------------------------------
// Which rings to show, and how to lay them out
// ---------------------------------------------------------------------------

// A ring with nothing left to fight stays on the screen this long after its
// last result, so the result is not wiped the moment it is confirmed.
export const RESULT_LINGER_MS = 3 * 60 * 1000;

// The most ring panels on one page.
export const MAX_PANELS = 9;

// Every ring that has a match on or waiting, plus any that has only just
// finished its last match.
export function visibleRings(state: PublicState, now: number): PublicRing[] {
  return state.rings.filter(
    (ring) =>
      ring.current !== null ||
      ring.waiting.length > 0 ||
      (ring.lastResult !== null && now - ring.lastResult.finishedAt < RESULT_LINGER_MS),
  );
}

export interface GridLayout {
  columns: number;
  rows: number;
}

// The grid for a number of ring panels on one page: one to three in a single
// row, four as two by two, five or six as three by two, seven to nine as
// three by three.
export function chooseLayout(count: number): GridLayout {
  if (count <= 3) return { columns: Math.max(1, count), rows: 1 };
  if (count === 4) return { columns: 2, rows: 2 };
  if (count <= 6) return { columns: 3, rows: 2 };
  return { columns: 3, rows: 3 };
}

// Splits a list into pages of at most "size", as evenly as it can: ten rings
// make two pages of five, not a page of nine and a page of one.
export function intoPages<T>(items: readonly T[], size: number): T[][] {
  if (items.length === 0) return [];
  const pageCount = Math.ceil(items.length / size);
  const each = Math.ceil(items.length / pageCount);
  const pages: T[][] = [];
  for (let start = 0; start < items.length; start += each) pages.push(items.slice(start, start + each));
  return pages;
}

// ---------------------------------------------------------------------------
// The pages the screen rotates through
// ---------------------------------------------------------------------------

// The matches still to come on one ring, for the "Up next" page.
export interface UpNextRing {
  number: number;
  // The first few, in order. A ring between matches lists the one about to
  // start first.
  matches: (PublicWaiting | PublicCurrent)[];
  // How many more are waiting beyond the ones listed.
  more: number;
}

// One page of the rotation. Pool tables and brackets will be further kinds
// of page: add the kind here, a function that makes its pages to
// PAGE_MAKERS below, and a way to draw it on the overview screen.
export type OverviewPage =
  | { kind: "rings"; key: string; rings: PublicRing[]; layout: GridLayout }
  | { kind: "upNext"; key: string; rings: UpNextRing[] };

// How many matches the "Up next" page lists for each ring, and how many
// rings it shows at once. With more than three rings on the page the panels
// are short, so each lists one match fewer to keep the type large.
export const UP_NEXT_PER_RING = 4;
export const UP_NEXT_PER_RING_CROWDED = 3;
export const UP_NEXT_RINGS = 6;

type PageMaker = (state: PublicState, now: number) => OverviewPage[];

const ringPages: PageMaker = (state, now) =>
  intoPages(visibleRings(state, now), MAX_PANELS).map((rings) => ({
    kind: "rings",
    key: `rings-${rings.map((ring) => ring.number).join("-")}`,
    rings,
    layout: chooseLayout(rings.length),
  }));

export function upNextFor(ring: PublicRing, limit = UP_NEXT_PER_RING): UpNextRing {
  const toCome: (PublicWaiting | PublicCurrent)[] = [];
  if (ring.current && !ring.current.started) toCome.push(ring.current);
  toCome.push(...ring.waiting);
  return { number: ring.number, matches: toCome.slice(0, limit), more: Math.max(0, toCome.length - limit) };
}

const upNextPages: PageMaker = (state) => {
  const rings = state.rings.filter((ring) => upNextFor(ring).matches.length > 0);
  return intoPages(rings, UP_NEXT_RINGS).map((group) => ({
    kind: "upNext",
    key: `next-${group.map((ring) => ring.number).join("-")}`,
    rings: group.map((ring) => upNextFor(ring, group.length > 3 ? UP_NEXT_PER_RING_CROWDED : UP_NEXT_PER_RING)),
  }));
};

// The rotation, in order: the live grid, then what is up next.
const PAGE_MAKERS: PageMaker[] = [ringPages, upNextPages];

export function buildPages(state: PublicState, now: number): OverviewPage[] {
  return PAGE_MAKERS.flatMap((make) => make(state, now));
}

// Which page is up at a given moment. It goes by the server's clock, so every
// overview screen in the hall turns the page together, and a screen that is
// reloaded comes back on the same page as the rest.
export function pageIndexAt(pageCount: number, now: number, pageSeconds: number): number {
  if (pageCount <= 1) return 0;
  const each = Math.max(1, pageSeconds) * 1000;
  return Math.floor(now / each) % pageCount;
}

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

// How long a winner is announced after the result is confirmed.
export const WINNER_ANNOUNCE_MS = 15_000;
// A final call is announced until it is settled, but never for longer than
// this after it has run out, in case it is forgotten at the ring.
export const CALL_LINGER_MS = 2 * 60 * 1000;
// A final call with no set length is announced for this long at most.
export const OPEN_CALL_MS = 5 * 60 * 1000;
// With more than one thing to announce, each is shown for this long in turn.
export const ANNOUNCE_EACH_MS = 5_000;

export type Announcement =
  | { kind: "finalCall"; key: string; ringNumber: number; name: string; side: "red" | "blue"; endsAt: number | null }
  | { kind: "winner"; key: string; ringNumber: number; result: PublicResult };

// True while a final call should still be shown to the hall.
export function callShowing(call: { startedAt: number; endsAt: number | null }, now: number): boolean {
  const until = call.endsAt === null ? call.startedAt + OPEN_CALL_MS : call.endsAt + CALL_LINGER_MS;
  return now < until;
}

// Everything to announce right now: final calls first, then winners, each in
// ring order.
export function announcementsAt(state: PublicState, now: number): Announcement[] {
  const calls: Announcement[] = [];
  const winners: Announcement[] = [];
  for (const ring of state.rings) {
    const call = ring.current?.call;
    if (call && callShowing(call, now)) {
      calls.push({
        kind: "finalCall",
        key: `call-${ring.number}-${call.startedAt}`,
        ringNumber: ring.number,
        name: call.name,
        side: call.side,
        endsAt: call.endsAt,
      });
    }
    const last = ring.lastResult;
    // The winner goes away early if the ring's next match has already started.
    if (last && now - last.finishedAt < WINNER_ANNOUNCE_MS && now >= last.finishedAt && !ring.current?.started) {
      winners.push({ kind: "winner", key: `winner-${last.id}-${last.finishedAt}`, ringNumber: ring.number, result: last });
    }
  }
  return [...calls, ...winners];
}

// The one announcement to show at this moment, taking turns when there are
// several. Null when there is nothing to announce.
export function announcementAt(list: readonly Announcement[], now: number): Announcement | null {
  if (list.length === 0) return null;
  return list[Math.floor(now / ANNOUNCE_EACH_MS) % list.length];
}

// "Final call: Rowan Pike to ring 2".
export function finalCallText(name: string, ringNumber: number): string {
  return `Final call: ${name} to ring ${ringNumber}`;
}

// A short line for a result, as in "Rowan Pike wins 7 to 3" or "Draw, 4 to 4".
export function resultLine(result: PublicResult): string {
  const score = `${result.score.red} to ${result.score.blue}`;
  if (result.reason === "forfeit" && (result.winner === "red" || result.winner === "blue")) {
    return `${result[result.winner].name} won by forfeit`;
  }
  if (result.winner === "draw") return `Draw, ${score}`;
  if (result.winner === "doubleLoss") return "Both fighters lose";
  const own = result.winner === "red" ? result.score.red : result.score.blue;
  const other = result.winner === "red" ? result.score.blue : result.score.red;
  return `${result[result.winner].name} wins ${own} to ${other}`;
}

// ---------------------------------------------------------------------------
// The clock
// ---------------------------------------------------------------------------

// What a match clock shows at a moment on the server's clock: the time left
// when the match has a limit, the time gone when it does not.
export function clockShown(match: Pick<PublicCurrent, "clock" | "timeLimitMs">, serverNow: number): { ms: number; timeUp: boolean } {
  let reading = match.clock.elapsedMs;
  if (match.clock.running && match.clock.anchorAt !== null) reading += Math.max(0, serverNow - match.clock.anchorAt);
  if (match.timeLimitMs === null) return { ms: Math.max(0, reading), timeUp: false };
  reading = Math.min(reading, match.timeLimitMs);
  return { ms: Math.max(0, match.timeLimitMs - reading), timeUp: reading >= match.timeLimitMs };
}

// The words under a clock: whether it is running, stopped, or the match is
// paused for a medical hold.
export function clockLabel(match: Pick<PublicCurrent, "clock" | "onHold" | "phase" | "finishText">, timeUp: boolean): string {
  if (match.onHold) return "Medical hold";
  if (match.finishText) return "Result to be confirmed";
  if (match.phase === "overtime") return "Overtime";
  if (match.phase === "suddenDeath") return "Sudden death";
  if (timeUp) return "Time is up";
  return match.clock.running ? "Clock running" : "Clock stopped";
}
