// Running one bracket on several rings.
//
// The organiser picks one or more rings for the bracket, and a ring for its
// closing matches. The first round is cut into contiguous sections, top to
// bottom, one per chosen ring, as evenly as the number of first-round
// matches allows. Each ring then runs its own part of the bracket:
//   - a first-round match is on its section's ring;
//   - a later match whose two feeders came from the same section stays on
//     that section's ring;
//   - a match that joins two sections goes to the closing ring;
//   - the final and the bronze match always go to the closing ring.
//
// With 3 rings and 16 people the round of 16 is split 3, 3 and 2 matches
// over rings 1, 2 and 3. Three of the quarter-finals stay on a ring, the one
// that joins rings 1 and 2 goes to the closing ring, and so do the
// semi-finals, the bronze match and the final.
//
// A bracket "part" names which bracket a match belongs to. Single
// elimination has only the winners bracket. Double elimination will add a
// losers bracket and a grand final: until it says otherwise, a match from
// any part other than "winners" goes to the closing ring.
//
// Pure: no database or framework imports.

export type BracketPart = "winners" | "losers" | "grandFinal";

export interface BracketRingPlan {
  // The rings the early rounds are spread over, top section first.
  rings: number[];
  // The ring for matches that join two sections, the final and the bronze.
  closingRing: number;
}

// How many sections a bracket of this size is cut into: one per ring, but
// never more than the first round has matches.
export function sectionCount(size: number, rings: number): number {
  return Math.max(1, Math.min(Math.max(1, Math.floor(rings)), Math.max(1, size / 2)));
}

// The section of each first-round match, top to bottom: 0 for the first
// ring's section. Contiguous, and the sizes differ by at most one, with the
// bigger sections first.
export function sectionsOfFirstRound(size: number, sections: number): number[] {
  const matches = Math.max(1, size / 2);
  const count = sectionCount(size, sections);
  return Array.from({ length: matches }, (_, index) => Math.floor((index * count) / matches));
}

// The section of each first-round slot (two slots to a match).
export function sectionPerSlot(size: number, sections: number): number[] {
  return sectionsOfFirstRound(size, sections).flatMap((section) => [section, section]);
}

// The section a match belongs to, or null when it joins two sections.
// "roundOf" is how many people can still be in the round (16, 8, 4, 2) and
// "index" its place in the round from the top.
export function sectionOfMatch(size: number, sections: number, roundOf: number, index: number): number | null {
  const firstRound = sectionsOfFirstRound(size, sections);
  // The first-round matches that feed this match: a block of size / roundOf.
  const span = size / roundOf;
  const fed = firstRound.slice(index * span, (index + 1) * span);
  if (fed.length === 0) return null;
  return fed.every((section) => section === fed[0]) ? fed[0] : null;
}

export interface MatchPlace {
  part: BracketPart;
  // "bronze" for the match for third place.
  stage: "bracket" | "bronze";
  roundOf: number;
  index: number;
}

// The ring a bracket match goes on.
export function ringForMatch(plan: BracketRingPlan, size: number, match: MatchPlace): number {
  if (match.part !== "winners" || match.stage === "bronze" || match.roundOf <= 2) return plan.closingRing;
  const rings = plan.rings.length > 0 ? plan.rings : [plan.closingRing];
  const section = sectionOfMatch(size, rings.length, match.roundOf, match.index);
  return section === null ? plan.closingRing : rings[section];
}

// The plan as a short sentence for the organiser: "Rings 1, 2 and 3 share
// the early rounds, top to bottom. The closing matches are on ring 1."
export function describeRingPlan(plan: BracketRingPlan): string {
  if (plan.rings.length <= 1) {
    const only = plan.rings[0] ?? plan.closingRing;
    return only === plan.closingRing ? `The whole bracket is on ring ${only}.` : `The early rounds are on ring ${only}. The final and the bronze match are on ring ${plan.closingRing}.`;
  }
  const list = plan.rings.slice(0, -1).join(", ") + ` and ${plan.rings[plan.rings.length - 1]}`;
  return `Rings ${list} share the early rounds, top to bottom. The matches that join their parts, the final and the bronze match are on ring ${plan.closingRing}.`;
}

// Reads the stored plan: "1,2,3" and the closing ring. An empty list (a
// data file from before this existed) means the whole bracket on one ring.
// Rings the event no longer has are dropped, and ring 1 is used if nothing
// usable is left.
export function readRingPlan(stored: string, closingRing: number | null, ringCount: number): BracketRingPlan {
  const valid = (number: number) => Number.isInteger(number) && number >= 1 && number <= ringCount;
  const rings = [...new Set(stored.split(",").map((part) => Number(part.trim())).filter(valid))];
  const closing = closingRing !== null && valid(closingRing) ? closingRing : null;
  if (rings.length === 0) {
    const only = closing ?? 1;
    return { rings: [only], closingRing: only };
  }
  return { rings, closingRing: closing ?? rings[0] };
}

export function writeRingPlan(rings: readonly number[]): string {
  return rings.join(",");
}
