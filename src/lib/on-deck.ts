// The words for who is on deck: on a ring's scoreboard while a match is on,
// and on the scorekeeper's screen so the table can call fighters up.
//
// Which pair is on deck is decided by pickOnDeck in queue.ts. This file only
// words the answer, so both screens say the same thing and it can be tested
// without a browser.
//
// No server-only imports: this runs in the browser.
import { waitingForText, type Busy, type Rest } from "./queue";
import { stillToComeLine, toComeText } from "./to-come";
import { divisionAndStage } from "./tournament/stage";

interface Pair {
  division: string;
  stage?: string | null;
  red: { name: string };
  blue: { name: string };
}

export const NO_MORE_MATCHES = "No more matches on this ring";

// What a ring with nothing in its list says: "No more matches on this
// ring", unless bracket matches are still to be made here (see
// src/lib/to-come.ts). "toCome" is their stage names.
export function idleRingWords(toCome: readonly string[] | undefined): { title: string; detail: string | null } {
  const text = toComeText(toCome ?? []);
  if (!text) return { title: NO_MORE_MATCHES, detail: null };
  return { title: "More matches to come", detail: `Still to come here: ${text}. Each appears once its fighters are known.` };
}

// Where a pair fights: the pool or bracket round ("Pool B"), with the
// division in front when it is not the one being fought now. Null for a
// match added by hand in the division being fought.
export function pairWhere(pair: Pick<Pair, "division" | "stage">, currentDivision: string | null = null): string | null {
  return pair.division === currentDivision ? (pair.stage ?? null) : divisionAndStage(pair.division, pair.stage);
}

// "Rowan Pike against Kaveh Darzi (Pool B)". The division is added when it
// is not the one being fought now.
export function pairText(pair: Pair, currentDivision: string | null = null): string {
  const where = pairWhere(pair, currentDivision);
  return `${pair.red.name} against ${pair.blue.name}${where ? ` (${where})` : ""}`;
}

// The strip on a ring's scoreboard while a match is on.
//   "queued" is how many matches on the ring have not started, apart from
//   the current one. "toCome" is the bracket matches still to be made on
//   the ring, by stage name.
export function scoreboardOnDeck(board: { onDeck: Pair | null; queued: number; toCome?: readonly string[] }, currentDivision: string | null): string {
  if (board.onDeck) return `On deck: ${pairText(board.onDeck, currentDivision)}`;
  if (board.queued > 0) return "On deck: the next match here is waiting for a fighter who is on another ring";
  return stillToComeLine(board.toCome) ?? NO_MORE_MATCHES;
}

// What the scorekeeper's screen knows about the ring's next matches (see
// RingView in src/lib/ring-view.ts).
type CallUpView = { onDeck: Pair | null; afterThat: Pair | null; upcoming: readonly { busy?: Busy | null }[]; resting?: readonly { rest: Rest }[]; toCome?: readonly string[] };

// Why nobody can be called up yet, in the words used elsewhere: a match
// being passed over because a fighter is busy on another ring or resting.
// Null when nothing is being passed over.

function heldReason(view: CallUpView): string | null {
  const held = view.upcoming.find((match) => match.busy)?.busy ?? null;
  if (held) return waitingForText(held);
  const resting = view.resting?.[0]?.rest ?? null;
  return resting ? `Waiting for ${resting.name}, resting between fights` : null;
}

// The lines on the scorekeeper's screen: who is on deck, and who is after
// that. "upcoming" is every other undecided match on the ring, in order.
export function callUpLines(view: CallUpView, currentDivision: string | null): string[] {
  const toCome = toComeText(view.toCome ?? []);
  if (view.upcoming.length === 0) return [toCome ? `On deck: to be decided. Still to come here: ${toCome}.` : NO_MORE_MATCHES];
  // A pair that is being passed over, and why, in the words used elsewhere.
  const held = heldReason(view);
  const reason = held ? `${held}. That match keeps its place.` : null;
  if (!view.onDeck) return [`On deck: nobody yet. ${reason ?? "The matches listed here cannot start yet."}`];
  const first = `On deck: ${pairText(view.onDeck, currentDivision)}`;
  if (view.afterThat) return [first, `After that: ${pairText(view.afterThat, currentDivision)}`];
  const rest = reason ? `nobody yet. ${reason}` : toCome ? `${toCome}, once the fighters are known` : NO_MORE_MATCHES.charAt(0).toLowerCase() + NO_MORE_MATCHES.slice(1);
  return [first, `After that: ${rest}`];
}

// The fighter in one corner of the pair on deck: shown under that corner on
// the scoreboard and in that corner's card on the scorekeeper's screen, so
// the people at each end of the ring see who comes to their end next.
// "Red" and "blue" are the sides of the scoring record: the corner names
// and colours come from the on-deck match's own look.
export function nextInCorner(pair: { red: { name: string; club?: string }; blue: { name: string; club?: string } } | null, side: "red" | "blue"): { name: string; club: string } | null {
  if (!pair) return null;
  return { name: pair[side].name, club: pair[side].club?.trim() ?? "" };
}

// For the scorekeeper's corner cards when nobody is on deck, in place of
// the two "Next" names: a few words for each card, read left to right,
// "Next: nobody yet" then why, in the short words the overview's ring tiles
// use. The full lines (callUpLines) are one tap away. Null when a pair is
// on deck.
export function nextUpShort(view: CallUpView): [string, string] | null {
  if (view.onDeck) return null;
  if (view.upcoming.length === 0) {
    const toCome = stillToComeLine(view.toCome);
    return toCome ? ["Next: to be decided", toCome] : ["Next: nobody", "No more matches here"];
  }
  const held = view.upcoming.find((match) => match.busy)?.busy ?? null;
  if (held) return ["Next: nobody yet", `${held.name} is on ring ${held.ringNumber}`];
  const resting = view.resting?.[0]?.rest ?? null;
  if (resting) return ["Next: nobody yet", `${resting.name} is resting`];
  return ["Next: nobody yet", "The others cannot start yet"];
}
