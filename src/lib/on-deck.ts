// The words for who is on deck: on a ring's scoreboard while a match is on,
// and on the scorekeeper's screen so the table can call fighters up.
//
// Which pair is on deck is decided by pickOnDeck in queue.ts. This file only
// words the answer, so both screens say the same thing and it can be tested
// without a browser.
//
// No server-only imports: this runs in the browser.
import { waitingForText, type Busy, type Rest } from "./queue";
import { divisionAndStage } from "./tournament/stage";

interface Pair {
  division: string;
  stage?: string | null;
  red: { name: string };
  blue: { name: string };
}

export const NO_MORE_MATCHES = "No more matches on this ring";

// "Rowan Pike against Kaveh Darzi (Pool B)". The division is added when it
// is not the one being fought now.
export function pairText(pair: Pair, currentDivision: string | null = null): string {
  const where = pair.division === currentDivision ? (pair.stage ?? null) : divisionAndStage(pair.division, pair.stage);
  return `${pair.red.name} against ${pair.blue.name}${where ? ` (${where})` : ""}`;
}

// The strip on a ring's scoreboard while a match is on.
//   "queued" is how many matches on the ring have not started, apart from
//   the current one.
export function scoreboardOnDeck(board: { onDeck: Pair | null; queued: number }, currentDivision: string | null): string {
  if (board.onDeck) return `On deck: ${pairText(board.onDeck, currentDivision)}`;
  if (board.queued > 0) return "On deck: the next match here is waiting for a fighter who is on another ring";
  return NO_MORE_MATCHES;
}

// The lines on the scorekeeper's screen: who is on deck, and who is after
// that. "upcoming" is every other undecided match on the ring, in order.
export function callUpLines(
  view: { onDeck: Pair | null; afterThat: Pair | null; upcoming: readonly { busy?: Busy | null }[]; resting?: readonly { rest: Rest }[] },
  currentDivision: string | null,
): string[] {
  if (view.upcoming.length === 0) return [NO_MORE_MATCHES];
  // A pair that is being passed over, and why, in the words used elsewhere.
  const held = view.upcoming.find((match) => match.busy)?.busy ?? null;
  const resting = view.resting?.[0]?.rest ?? null;
  const reason = held
    ? `${waitingForText(held)}. That match keeps its place.`
    : resting
      ? `Waiting for ${resting.name}, resting between fights. That match keeps its place.`
      : null;
  if (!view.onDeck) return [`On deck: nobody yet. ${reason ?? "The matches listed here cannot start yet."}`];
  const first = `On deck: ${pairText(view.onDeck, currentDivision)}`;
  if (view.afterThat) return [first, `After that: ${pairText(view.afterThat, currentDivision)}`];
  return [first, `After that: ${reason ? `nobody yet. ${reason}` : NO_MORE_MATCHES.charAt(0).toLowerCase() + NO_MORE_MATCHES.slice(1)}`];
}
