// "Find a fighter" for the public live page: who is in the event, and one
// person's matches across every ring. Plain functions of the public picture,
// so they can be tested without a browser.
//
// No times are promised anywhere here. A waiting match says how many matches
// are ahead of it on its ring, never when it will start.
//
// No server-only imports: this runs in the browser.
import type { PublicCurrent, PublicFighter, PublicResult, PublicState, PublicWaiting } from "./public-types";

// Lower case, without accents, with single spaces: "Zoë  Brontë" and
// "zoe bronte" compare equal.
export function plainText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Everyone with a match on, waiting or finished, once each, in name order.
export function listFighters(state: PublicState): PublicFighter[] {
  const seen = new Map<string, PublicFighter>();
  const note = (match: { red: PublicFighter; blue: PublicFighter }) => {
    seen.set(match.red.id, match.red);
    seen.set(match.blue.id, match.blue);
  };
  for (const ring of state.rings) {
    if (ring.current) note(ring.current);
    ring.waiting.forEach(note);
  }
  state.finished.forEach(note);
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.club.localeCompare(b.club));
}

// The people whose name or club contains every word typed, best matches
// first: names that start with what was typed come before the rest.
export function searchFighters(state: PublicState, query: string, limit = 12): PublicFighter[] {
  const words = plainText(query).split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const typed = words.join(" ");
  const found = listFighters(state).filter((fighter) => {
    const text = `${plainText(fighter.name)} ${plainText(fighter.club)}`;
    return words.every((word) => text.includes(word));
  });
  const rank = (fighter: PublicFighter) => {
    const name = plainText(fighter.name);
    if (name.startsWith(typed)) return 0;
    if (name.split(" ").some((part) => part.startsWith(words[0]))) return 1;
    return name.includes(typed) ? 2 : 3;
  };
  return found.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

export type Colour = "red" | "blue";

export interface FighterOnNow {
  ringNumber: number;
  match: PublicCurrent;
  colour: Colour;
}

export interface FighterWaiting {
  ringNumber: number;
  match: PublicCurrent | PublicWaiting;
  colour: Colour;
  // How many matches are listed before this one on its ring, counting the
  // one on now.
  ahead: number;
  // "Next on ring 1" or "3 matches before this one on ring 1".
  place: string;
  // Set while the match is being passed over because a fighter is busy.
  waitingFor: string | null;
  // Set while a final call is out for this person.
  finalCall: boolean;
}

export interface FighterFinished {
  match: PublicResult;
  colour: Colour;
  // "won", "lost", "draw" or "both lost", from this person's side.
  outcome: "won" | "lost" | "draw" | "both lost";
}

export interface FighterMatches {
  fighter: PublicFighter | null;
  onNow: FighterOnNow[];
  // In the order they are likely to come up: fewest matches ahead first.
  waiting: FighterWaiting[];
  // Newest first.
  finished: FighterFinished[];
}

// "Next on ring 1", "1 match before this one on ring 1", and so on.
export function placeText(ahead: number, ringNumber: number): string {
  if (ahead <= 0) return `Next on ring ${ringNumber}`;
  return `${ahead} ${ahead === 1 ? "match" : "matches"} before this one on ring ${ringNumber}`;
}

function colourOf(match: { red: PublicFighter; blue: PublicFighter }, fighterId: string): Colour | null {
  if (match.red.id === fighterId) return "red";
  if (match.blue.id === fighterId) return "blue";
  return null;
}

// One person's matches across every ring and division.
export function fighterMatches(state: PublicState, fighterId: string): FighterMatches {
  const onNow: FighterOnNow[] = [];
  const waiting: FighterWaiting[] = [];
  let fighter: PublicFighter | null = null;

  for (const ring of state.rings) {
    const current = ring.current;
    if (current) {
      const colour = colourOf(current, fighterId);
      if (colour) {
        fighter = current[colour];
        if (current.started) {
          onNow.push({ ringNumber: ring.number, match: current, colour });
        } else {
          waiting.push({
            ringNumber: ring.number,
            match: current,
            colour,
            ahead: 0,
            place: placeText(0, ring.number),
            waitingFor: null,
            finalCall: current.call !== null && current.call.side === colour,
          });
        }
      }
    }
    ring.waiting.forEach((match, index) => {
      const colour = colourOf(match, fighterId);
      if (!colour) return;
      fighter = match[colour];
      const ahead = index + (current ? 1 : 0);
      waiting.push({
        ringNumber: ring.number,
        match,
        colour,
        ahead,
        place: placeText(ahead, ring.number),
        waitingFor: match.waitingFor,
        finalCall: false,
      });
    });
  }

  const finished: FighterFinished[] = [];
  for (const match of state.finished) {
    const colour = colourOf(match, fighterId);
    if (!colour) continue;
    if (!fighter) fighter = match[colour];
    const outcome = match.winner === "draw" ? "draw" : match.winner === "doubleLoss" ? "both lost" : match.winner === colour ? "won" : "lost";
    finished.push({ match, colour, outcome });
  }

  waiting.sort((a, b) => a.ahead - b.ahead || a.ringNumber - b.ringNumber);
  return { fighter, onNow, waiting, finished };
}
