// Which bracket match is really next on its ring.
//
// A bracket match whose two fighters are known is "ready", but a ring
// fights one match at a time: only the one pickCurrent (src/lib/queue.ts)
// offers on that ring now is next. The server works the rings' picks out
// (loadRingPicks in src/lib/server/ring-state.ts) and this marks them in a
// bracket, so the chip says "Next" on one match per ring, and "Final call"
// on the match whose fighter is being called.
//
// No server-only imports: this runs in tests without a database.
import type { PublicBracket, PublicBracketMatch, PublicDivision } from "./public-types";

// What each ring is offering now, by match id: a match that has not
// started, and whether a final call is out for it.
export type RingPicks = ReadonlyMap<string, { called: boolean }>;

function mark(match: PublicBracketMatch, picks: RingPicks): PublicBracketMatch {
  const pick = match.matchId !== null && match.status === "ready" ? picks.get(match.matchId) : undefined;
  return { ...match, upNext: pick !== undefined, called: pick?.called ?? false };
}

export function markBracketNext(bracket: PublicBracket | null, picks: RingPicks): PublicBracket | null {
  if (!bracket) return null;
  const rounds = (list: PublicBracket["rounds"]) => list.map((round) => ({ ...round, matches: round.matches.map((match) => mark(match, picks)) }));
  return {
    ...bracket,
    rounds: rounds(bracket.rounds),
    losers: rounds(bracket.losers),
    bronze: bracket.bronze && mark(bracket.bronze, picks),
    grandFinal: bracket.grandFinal && mark(bracket.grandFinal, picks),
    reset: bracket.reset && mark(bracket.reset, picks),
  };
}

export function markDivisionsNext<T extends Pick<PublicDivision, "bracket">>(divisions: readonly T[], picks: RingPicks): T[] {
  return divisions.map((division) => (division.bracket ? { ...division, bracket: markBracketNext(division.bracket, picks) } : division));
}
