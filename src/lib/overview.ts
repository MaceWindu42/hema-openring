// What the overview screen shows, worked out from the public picture of the
// event. Everything here is a plain function of that picture and the time,
// so the screen itself only has to draw the answer, and all of it can be
// tested without a browser.
//
// No server-only imports: this runs in the browser.
import { EVERYTHING, type OverviewView } from "./overview-view";
import type { FinishReason } from "./scoring/score";
import { sectionsOfFirstRound } from "./tournament/bracket-rings";
import type {
  PublicBracket,
  PublicBracketMatch,
  PublicBracketRound,
  PublicCurrent,
  PublicDivision,
  PublicPlacing,
  PublicPool,
  PublicResult,
  PublicRing,
  PublicState,
  PublicWaiting,
} from "./public-types";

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

// One page of the rotation. To add a kind of page: add the kind here, a
// function that makes its pages to PAGE_MAKERS below, and a way to draw it
// on the overview screen.
export type OverviewPage =
  | { kind: "rings"; key: string; rings: PublicRing[]; layout: GridLayout }
  | { kind: "upNext"; key: string; rings: UpNextRing[] }
  // Some of a division's pool tables.
  | { kind: "pools"; key: string; division: string; divisionId: string; part: string | null; columns: PublicDivision["columns"]; pools: PublicPool[] }
  // A division's bracket, or one section of a big one.
  | {
      kind: "bracket";
      key: string;
      division: string;
      divisionId: string;
      // Which section of the bracket this is (see bracketSections), and the
      // ring that runs it, or null when it is the whole bracket over
      // several rings.
      section: string;
      ringNumber: number | null;
      part: string | null;
      rounds: PublicBracketRound[];
      bronze: PublicBracketMatch | null;
      // The first three places, once they are known, and whether they are final.
      podium: PublicPlacing[] | null;
      final: boolean;
    };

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

// ---------------------------------------------------------------------------
// Pool tables and brackets
// ---------------------------------------------------------------------------

// A division that has been marked final stays in the rotation this long, so
// people can read the result.
export const FINAL_LINGER_MS = 10 * 60 * 1000;

// The most pool tables on one page, and the most when a pool is big.
export const POOLS_PER_PAGE = 4;
export const BIG_POOL = 6;
export const BIG_POOLS_PER_PAGE = 2;

// The most first-round matches on one bracket page. Four (eight people)
// leaves the names about 40 pixels high on a 1080p TV, readable across a
// hall. A bigger bracket is shown in sections: see bracketSections.
export const SECTION_FIRST_ROUND = 4;

// What a division shows on the overview just now: its bracket once that is
// made, its pool tables before, and nothing once it has been final a while.
export function divisionShowing(division: PublicDivision, now: number): "pools" | "bracket" | null {
  if (division.final && division.finalAt !== null && now - division.finalAt >= FINAL_LINGER_MS) return null;
  if (division.bracket) return "bracket";
  return division.pools.length > 0 ? "pools" : null;
}

const poolPages: PageMaker = (state, now) =>
  state.divisions
    .filter((division) => divisionShowing(division, now) === "pools")
    .flatMap((division) => {
      const biggest = Math.max(...division.pools.map((pool) => pool.rows.length));
      const pages = intoPages(division.pools, biggest > BIG_POOL ? BIG_POOLS_PER_PAGE : POOLS_PER_PAGE);
      return pages.map(
        (pools, index): OverviewPage => ({
          kind: "pools",
          key: `pools-${division.id}-${index}`,
          division: division.name,
          divisionId: division.id,
          part: pages.length > 1 ? `${pools[0].name} to ${pools[pools.length - 1].name}` : null,
          columns: division.columns,
          pools,
        }),
      );
    });

// One page of a bracket.
export interface BracketSection {
  // Stable for the same bracket and rings, so a screen can be told to show
  // this section all the time: "whole", "ring-2", "half-1", "closing".
  key: string;
  // What the page title says after the division: "ring 2", "top half",
  // "closing rounds". Null for the whole bracket.
  label: string | null;
  // The ring that runs this section, or null for a whole bracket that is
  // spread over several rings.
  ringNumber: number | null;
  rounds: PublicBracketRound[];
  bronze: PublicBracketMatch | null;
}

function chunkLabels(count: number): { key: string; label: string }[] {
  if (count === 2) return [{ key: "half-1", label: "top half" }, { key: "half-2", label: "bottom half" }];
  if (count === 4) {
    return ["top quarter", "second quarter", "third quarter", "bottom quarter"].map((label, index) => ({ key: `quarter-${index + 1}`, label }));
  }
  return Array.from({ length: count }, (_, index) => ({ key: `part-${index + 1}`, label: `part ${index + 1} of ${count}` }));
}

// Splits a bracket into pages a hall can read from across the room.
//
// A bracket with four first-round matches or fewer is one page. A bigger
// one is shown in sections. When it is spread over several rings each
// ring's part is a section (cut again if it has more than four first-round
// matches), so a screen beside a ring can show that ring's part. On one ring
// it is cut into halves, quarters and so on. Each section follows its
// matches for as long as they stay inside it. Then a last section shows the
// closing rounds: the round where the sections first meet (and the round
// before, when it fits), through to the final and the bronze match.
//
// A double elimination bracket is cut the same way, one bracket at a time:
// the winners bracket's sections (keys "winners-..."), then the losers
// bracket's ("losers-..."), then the grand final with its second match
// ("grand-final"). The losers bracket's first round is losers round 1.
export function bracketSections(bracket: PublicBracket): BracketSection[] {
  const plan = bracket.ringPlan ?? { rings: [1], closingRing: 1 };
  if (bracket.kind !== "double") return treeSections(bracket.rounds, bracket.bronze, plan, null);
  const sections = [
    ...treeSections(bracket.rounds, null, plan, { key: "winners", label: "winners bracket" }),
    ...(bracket.losers.length > 0 ? treeSections(bracket.losers, null, plan, { key: "losers", label: "losers bracket" }) : []),
  ];
  if (bracket.grandFinal) {
    const rounds: PublicBracketRound[] = [{ round: 1, name: "Grand final", matches: [bracket.grandFinal] }];
    if (bracket.reset) rounds.push({ round: 0, name: "Grand final, second match", matches: [bracket.reset] });
    sections.push({ key: "grand-final", label: "grand final", ringNumber: plan.closingRing, rounds, bronze: null });
  }
  return sections;
}

// One tree of rounds (a whole single elimination bracket, or the winners or
// the losers bracket of a double elimination one) cut into sections. Each
// round's matches are fed by an even block of the first round's matches:
// with half as many matches as the round before, two each; with as many,
// one each. "prefix" names the bracket in each section's key and label.
function treeSections(
  rounds: PublicBracketRound[],
  bronze: PublicBracketMatch | null,
  plan: PublicBracket["ringPlan"],
  prefix: { key: string; label: string } | null,
): BracketSection[] {
  const keyOf = (key: string) => (prefix ? `${prefix.key}-${key}` : key);
  const labelOf = (label: string | null) => (prefix ? (label ? `${prefix.label}, ${label}` : prefix.label) : label);
  const firstRound = rounds[0]?.matches.length ?? 0;
  const spread = plan.rings.length > 1;
  if (firstRound <= SECTION_FIRST_ROUND) {
    const one = !spread && plan.rings[0] === plan.closingRing;
    return [{ key: keyOf("whole"), label: labelOf(null), ringNumber: one ? plan.closingRing : null, rounds, bronze }];
  }
  const size = firstRound * 2;

  // Groups of first-round matches, top to bottom, each with its ring.
  const ringOfMatch = sectionsOfFirstRound(size, plan.rings.length);
  const groups: { key: string; label: string; ringNumber: number; first: number[] }[] = [];
  const sectionsUsed = [...new Set(ringOfMatch)];
  for (const section of sectionsUsed) {
    const indices = ringOfMatch.flatMap((value, index) => (value === section ? [index] : []));
    const chunks = intoPages(indices, SECTION_FIRST_ROUND);
    const ringNumber = plan.rings[section] ?? plan.closingRing;
    const labels = chunkLabels(chunks.length);
    chunks.forEach((chunk, index) => {
      if (spread) {
        groups.push({
          key: chunks.length > 1 ? `ring-${ringNumber}-${index + 1}` : `ring-${ringNumber}`,
          label: chunks.length > 1 ? `ring ${ringNumber}, ${index + 1} of ${chunks.length}` : `ring ${ringNumber}`,
          ringNumber,
          first: chunk,
        });
      } else {
        groups.push({ ...labels[index], ringNumber, first: chunk });
      }
    });
  }
  const groupOfFirst = new Map<number, number>();
  groups.forEach((group, index) => group.first.forEach((first) => groupOfFirst.set(first, index)));
  // The group a match belongs to: the one all its first-round matches are
  // in, or null when it joins two.
  const groupOf = (match: PublicBracketMatch, round: PublicBracketRound): number | null => {
    const span = Math.max(1, Math.round(firstRound / Math.max(1, round.matches.length)));
    let found: number | null | undefined;
    for (let first = match.slot * span; first < (match.slot + 1) * span; first++) {
      const group = groupOfFirst.get(first) ?? null;
      if (found === undefined) found = group;
      else if (found !== group) return null;
    }
    return found ?? null;
  };

  const sections: BracketSection[] = groups.map((group, index) => ({
    key: keyOf(group.key),
    label: labelOf(group.label),
    ringNumber: group.ringNumber,
    rounds: rounds
      .map((round) => ({ ...round, matches: round.matches.filter((match) => groupOf(match, round) === index) }))
      .filter((round) => round.matches.length > 0),
    bronze: null,
  }));

  // The closing rounds: every match that joins two sections, and once a
  // round is small enough to fit, the whole of it, so the page reads as the
  // last rounds of the bracket. The round before the first that joins is
  // shown too, when it fits, so it is clear where everyone came from.
  let start = rounds.findIndex((round) => round.matches.some((match) => groupOf(match, round) === null));
  if (start < 0) start = rounds.length - 1;
  if (start > 0 && rounds[start - 1].matches.length <= SECTION_FIRST_ROUND) start -= 1;
  // In a big bracket over several rings, parts can meet while a round is
  // still too big for one page. Those meetings get pages of their own,
  // four at a time, before the closing rounds.
  const closing: PublicBracketRound[] = [];
  for (const round of rounds.slice(start)) {
    if (round.matches.length <= SECTION_FIRST_ROUND) {
      closing.push(round);
      continue;
    }
    const joins = intoPages(round.matches.filter((match) => groupOf(match, round) === null), SECTION_FIRST_ROUND);
    joins.forEach((matches, index) =>
      sections.push({
        key: keyOf(`joins-${round.round}-${index + 1}`),
        label: labelOf(`where the parts meet, ${round.name.toLowerCase()}${joins.length > 1 ? `, ${index + 1} of ${joins.length}` : ""}`),
        ringNumber: plan.closingRing,
        rounds: [{ ...round, matches }],
        bronze: null,
      }),
    );
  }
  sections.push({ key: keyOf("closing"), label: labelOf("closing rounds"), ringNumber: plan.closingRing, rounds: closing, bronze });
  return sections;
}

const bracketPages: PageMaker = (state, now) =>
  state.divisions
    .filter((division) => divisionShowing(division, now) === "bracket" && division.bracket)
    .flatMap((division) =>
      bracketSections(division.bracket as PublicBracket).map(
        (section): OverviewPage => ({
          kind: "bracket",
          key: `bracket-${division.id}-${section.key}`,
          division: division.name,
          divisionId: division.id,
          section: section.key,
          ringNumber: section.ringNumber,
          part: section.label,
          rounds: section.rounds,
          bronze: section.bronze,
          podium: division.placings ? division.placings.filter((placing) => placing.place <= 3) : null,
          final: division.final,
        }),
      ),
    );

// The rotation, in order: the live grid, what is up next, then the pool
// tables and brackets of the divisions that are running.
const PAGE_MAKERS: PageMaker[] = [ringPages, upNextPages, poolPages, bracketPages];

// The pages for one screen. "view" is what the organiser set for it on the
// desk (see overview-view.ts). Left out, everything.
export function buildPages(state: PublicState, now: number, view: OverviewView = EVERYTHING): OverviewPage[] {
  switch (view.show) {
    case "everything":
      return PAGE_MAKERS.flatMap((make) => make(state, now));
    case "rings": {
      const chosen = new Set(view.rings);
      // Only the chosen rings, and only the pools fought on them.
      const narrowed: PublicState = {
        ...state,
        rings: state.rings.filter((ring) => chosen.has(ring.number)),
        divisions: state.divisions.map((division) => ({ ...division, pools: division.pools.filter((pool) => chosen.has(pool.ringNumber)) })),
      };
      return PAGE_MAKERS.flatMap((make) => make(narrowed, now)).filter((page) => {
        if (page.kind !== "bracket") return true;
        if (page.ringNumber !== null) return chosen.has(page.ringNumber);
        // A whole bracket spread over several rings: shown if any of them is chosen.
        const bracket = state.divisions.find((division) => division.id === page.divisionId)?.bracket;
        return Boolean(bracket && [...bracket.ringPlan.rings, bracket.ringPlan.closingRing].some((number) => chosen.has(number)));
      });
    }
    case "divisions": {
      const chosen = new Set(view.divisionIds);
      const narrowed: PublicState = { ...state, divisions: state.divisions.filter((division) => chosen.has(division.id)) };
      return [...poolPages(narrowed, now), ...bracketPages(narrowed, now)];
    }
    case "section": {
      const narrowed: PublicState = { ...state, divisions: state.divisions.filter((division) => division.id === view.divisionId) };
      const all = [...poolPages(narrowed, now), ...bracketPages(narrowed, now)];
      const fixed = all.filter((page) => page.kind === "bracket" && page.section === view.section);
      // Until that section exists (the bracket is not made yet, or it is
      // smaller than expected), the division's own pages.
      return fixed.length > 0 ? fixed : all;
    }
  }
}

// Whether a screen with this setting is about this result: its ring, or
// its division.
export function viewShowsResult(view: OverviewView, result: Pick<PublicResult, "ringNumber" | "divisionId">): boolean {
  switch (view.show) {
    case "everything":
      return true;
    case "rings":
      return view.rings.includes(result.ringNumber);
    case "divisions":
      return view.divisionIds.includes(result.divisionId);
    case "section":
      return result.divisionId === view.divisionId;
  }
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
// ring order. A screen set to show only some rings or divisions only
// announces theirs.
export function announcementsAt(state: PublicState, now: number, view: OverviewView = EVERYTHING): Announcement[] {
  const calls: Announcement[] = [];
  const winners: Announcement[] = [];
  for (const ring of state.rings) {
    const call = ring.current?.call;
    if (call && callShowing(call, now) && ring.current && viewShowsResult(view, { ringNumber: ring.number, divisionId: ring.current.divisionId })) {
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
    if (last && now - last.finishedAt < WINNER_ANNOUNCE_MS && now >= last.finishedAt && !ring.current?.started && viewShowsResult(view, last)) {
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
// when the match has a limit, the time gone when it does not. In sudden
// death with no limit of its own, the time gone since sudden death began.
// A picture from an older version has no "suddenDeathFromMs".
export function clockShown(
  match: Pick<PublicCurrent, "clock" | "timeLimitMs"> & { suddenDeathFromMs?: number | null },
  serverNow: number,
): { ms: number; timeUp: boolean } {
  let reading = match.clock.elapsedMs;
  if (match.clock.running && match.clock.anchorAt !== null) reading += Math.max(0, serverNow - match.clock.anchorAt);
  if (match.timeLimitMs === null) return { ms: Math.max(0, reading - (match.suddenDeathFromMs ?? 0)), timeUp: false };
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

// ---------------------------------------------------------------------------
// Scorecards
// ---------------------------------------------------------------------------

// A result only pops up if it was confirmed this recently: a screen that is
// switched on, or reconnects, does not replay old results.
export const SCORECARD_FRESH_MS = 60_000;
// A card still waiting its turn after this long is dropped.
export const SCORECARD_STALE_MS = 3 * 60_000;

// How a match ended, in a word or two, for a scorecard.
export function howItEnded(reason: FinishReason): string {
  switch (reason) {
    case "lead":
      return "Winning lead";
    case "cap":
      return "Reached the points cap";
    case "time":
      return "Time";
    case "overtime":
      return "Overtime";
    case "suddenDeath":
      return "Sudden death";
    case "refereeDecision":
      return "Referee's decision after sudden death";
    case "doubleLimit":
      return "Doubles limit";
    case "disqualified":
      return "Disqualification";
    case "forfeit":
      return "Forfeit";
    case "couldNotContinue":
      return "A fighter could not continue";
    case "endedEarly":
      return "Ended by the referee";
  }
}

// The scorecards one overview screen has to show. Results are queued as
// they are confirmed and shown one after another, each for the card time.
// While the screen is showing a match under way, a card never covers it
// for longer than the card time: after each card the screen stays clear
// for the same time before the next.
export interface ScorecardQueue {
  // Results this screen already knows about, so each pops up once.
  seen: string[];
  waiting: PublicResult[];
  showing: { result: PublicResult; until: number } | null;
  // No card before this time.
  clearUntil: number;
}

// A screen starts knowing every result there is, so nothing old pops up.
export function startScorecards(state: PublicState | null): ScorecardQueue {
  return { seen: state ? state.finished.map((result) => result.id) : [], waiting: [], showing: null, clearUntil: 0 };
}

const SEEN_KEPT = 1000;

// One step of the queue at time "now". "covering" is true while the page
// behind the card shows a match under way.
export function stepScorecards(
  queue: ScorecardQueue,
  state: PublicState,
  view: OverviewView,
  now: number,
  covering: boolean,
): ScorecardQueue {
  const cardMs = Math.max(0, state.scorecardSeconds ?? 0) * 1000;
  const seen = new Set(queue.seen);
  const fresh = state.finished
    .filter((result) => !seen.has(result.id))
    .filter((result) => now - result.finishedAt < SCORECARD_FRESH_MS && viewShowsResult(view, result))
    .sort((a, b) => a.finishedAt - b.finishedAt);
  for (const result of state.finished) seen.add(result.id);
  let waiting = cardMs > 0 ? [...queue.waiting, ...fresh] : [];
  let showing = queue.showing;
  let clearUntil = queue.clearUntil;
  if (showing && (now >= showing.until || cardMs === 0)) {
    showing = null;
    clearUntil = covering ? now + cardMs : now;
  }
  if (!showing && cardMs > 0 && now >= clearUntil) {
    waiting = waiting.filter((result) => now - result.finishedAt < SCORECARD_STALE_MS);
    const [next, ...rest] = waiting;
    if (next) {
      showing = { result: next, until: now + cardMs };
      waiting = rest;
    }
  }
  return { seen: [...seen].slice(-SEEN_KEPT), waiting, showing, clearUntil };
}
