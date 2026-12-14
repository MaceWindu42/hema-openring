// Where a person fights in a division, for the check-in page, so the door
// can tell them: their pool (or the bracket), its ring, and about when,
// once the draw is done. "Longsword: Pool A, ring 2, about 10:30".
//
// The ring and the time come from the public picture (the same one the
// live page shows), so the door and the phones never disagree. Before the
// matches are on the rings, the pool and its ring come from the draw.
//
// No server-only imports: used by pages in the browser as well.
import { fighterMatches, whenText } from "./live-view";
import type { PublicState } from "./public-types";
import { slotLabel } from "./schedule";

export interface CheckInPlace {
  // "Pool A", "Bracket", "Final pool", or null for a match that is in no
  // pool or bracket (a practice match).
  label: string | null;
  ringNumber: number;
  // "on now", "final call", "next", "about 10:30", "soon", or null when
  // not known.
  when: string | null;
}

// Where the person fights next in the division, from the public picture,
// or from their pool when nothing of theirs is on a ring. Null before the
// draw, and once they have nothing left to fight there.
export function checkInPlace(
  state: PublicState | null,
  personId: string,
  divisionId: string,
  pool: { label: string; ringNumber: number; matchesMade: boolean } | null,
): CheckInPlace | null {
  if (state) {
    const matches = fighterMatches(state, personId);
    const on = matches.onNow.find((item) => item.match.divisionId === divisionId);
    if (on) return { label: labelOf(on.match.stage), ringNumber: on.ringNumber, when: "on now" };
    const next = matches.waiting.find((item) => item.match.divisionId === divisionId);
    if (next) {
      const when = next.finalCall ? "final call" : next.ahead <= 0 ? "next" : (whenText(next.match) ?? null);
      return { label: labelOf(next.match.stage), ringNumber: next.ringNumber, when };
    }
  }
  // Drawn into a pool whose matches are not on the rings yet.
  if (pool && !pool.matchesMade) return { label: pool.label, ringNumber: pool.ringNumber, when: null };
  return null;
}

const labelOf = (stage: string | null) => (stage ? slotLabel(stage) : null);

// "Pool A, ring 2, about 10:30", "Bracket, ring 1, on now", "Ring 3,
// next".
export function checkInPlaceText(place: CheckInPlace): string {
  const text = [place.label, `ring ${place.ringNumber}`, place.when].filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
