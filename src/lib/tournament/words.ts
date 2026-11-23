// Sentences that explain a division's ranking and seeding to an organiser:
// how a tie at the cut was broken, which ties are still open, and what was
// moved in the bracket. Kept apart from the sums so the wording can change
// without touching them.
//
// Pure: no database or framework imports.
import type { CutNote, OpenTie } from "./advancement";
import { roundName, type BracketNote } from "./bracket";
import { poolName } from "./pools";
import { criterionInfo, separationLabel, type RankingRules, type Separation } from "./ranking";
import { formatValue, type StandingRow } from "./standings";

type NameOf = (id: string) => string;

// "Ann, Ben and Cat".
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// Under a pool table row: set only when the last resort placed the person.
export function placedBy(by: Separation | null): string | null {
  if (by === "lots") return "Placed by drawing lots";
  if (by === "tieBreakMatch") return "Placed by a tie-break match";
  return null;
}

// "Pool A: Rowan Pike goes through ahead of Kaveh Darzi on clean exchanges
// minus dirty ones (3 against 1)."
export function cutSentence(note: CutNote, rows: readonly StandingRow[], ranking: RankingRules, nameOf: NameOf): string {
  const where = note.poolNumber === null ? "Overall" : poolName(note.poolNumber);
  const lead = `${where}: ${nameOf(note.lastIn)} goes through ahead of ${nameOf(note.firstOut)}`;
  const by = note.separatedBy;
  if (by === "lots") return `${lead} by drawing lots. They were level on everything else.`;
  if (by === "tieBreakMatch") return `${lead} after a tie-break match. They were level on everything else.`;
  if (by === "headToHead") return `${lead} on head to head: the result of the matches between the people who were level.`;
  const index = ranking.criteria.indexOf(by);
  const above = rows.find((row) => row.id === note.lastIn)?.values[index];
  const below = rows.find((row) => row.id === note.firstOut)?.values[index];
  const numbers = above !== undefined && below !== undefined && above !== null && below !== null ? ` (${formatValue(above)} against ${formatValue(below)})` : "";
  const levelOn = ranking.criteria.slice(0, Math.max(0, index)).filter((id) => id !== "headToHead");
  const before = levelOn.length > 0 ? ` They were level on ${listNames(levelOn.map((id) => criterionInfo(id).label.toLowerCase()))}.` : "";
  return `${lead} on ${separationLabel(by)}${numbers}.${before}`;
}

// "Pool B: Ann and Ben are level on everything, and only one of them can go
// through."
export function tieSentence(tie: OpenTie, nameOf: NameOf): string {
  const where = tie.poolNumber === null ? "Overall" : poolName(tie.poolNumber);
  const who = listNames(tie.ids.map(nameOf));
  if (tie.where === "cut") return `${where}: ${who} are level on everything, and not all of them can go through.`;
  return `${where}: ${who} are level on everything. They all go through, but their order in the bracket is not settled.`;
}

export function bracketNoteSentence(note: BracketNote, nameOf: NameOf): string {
  if (note.kind === "swapped") {
    return `${nameOf(note.a)} and ${nameOf(note.b)} swapped places in the first round, so that two people from ${poolName(note.poolNumber)} do not meet straight away.`;
  }
  return `${nameOf(note.a)} and ${nameOf(note.b)} are both from ${poolName(note.poolNumber)} and meet in the first round. No swap could avoid it without changing who gets a bye.`;
}

// "Winner of quarter-final 2".
export function fromText(round: number, slot: number, what: "Winner" | "Loser" = "Winner"): string {
  if (round === 2) return `${what} of the final`;
  // The round of 16 and earlier are long names: the column says which round.
  if (round > 8) return `${what} of match ${slot + 1}`;
  return `${what} of ${roundName(round).toLowerCase()} ${slot + 1}`;
}

// Where a fighter in a double elimination bracket's losers bracket comes
// from, while that is not known yet. Short, because a bracket column is
// narrow, and the losers bracket has no quarter-finals of its own, so the
// round names the winners bracket: "Loser of quarter-final 2", "Loser of the
// winners final", "Loser of round of 16, match 3".
export function dropText(roundOf: number, slot: number): string {
  if (roundOf === 2) return "Loser of the winners final";
  if (roundOf > 8) return `Loser of round of ${roundOf}, match ${slot + 1}`;
  return `Loser of ${roundName(roundOf).toLowerCase()} ${slot + 1}`;
}

// "Winner of losers round 3", or with several matches in the round,
// "Winner of round 3, match 2" (the column is in the losers bracket). The
// last round is the losers final.
export function losersFromText(round: number, slot: number, matches: number, lastRound: number): string {
  if (round === lastRound) return "Winner of the losers final";
  return matches <= 1 ? `Winner of losers round ${round}` : `Winner of round ${round}, match ${slot + 1}`;
}

// A place in a double elimination bracket that nobody will ever reach,
// because both of its feeders were byes.
export const NO_MATCH_TEXT = "No match here";
