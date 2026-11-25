// Bracket matches still to come on a ring.
//
// A bracket match is only made once both of its fighters are known, so a
// ring fighting a semi-final has nothing else in its list, though the final
// and the bronze match will be made there as soon as the semi-finals are
// confirmed. The screens used to say "No more matches on this ring" then.
// This works out which bracket matches are still to be made on each ring
// (the ring the bracket puts them on, as the day planner does) and words
// them, so a screen can say "Still to come: the final and the bronze match"
// instead.
//
// No server-only imports: the words run in the browser too.
import type { PublicBracketMatch, PublicDivision } from "./public-types";
import { ringForMatch } from "./tournament/bracket-rings";
import type { BracketPart } from "./tournament/double-elimination";
import { stageLabel } from "./tournament/stage";

export interface ToComeMatch {
  ringNumber: number;
  divisionId: string;
  // "Final", "Bronze match", "Losers final".
  stage: string;
}

// Every bracket match not made yet, on the ring it will be made on. The
// second grand final is left out: it is only fought if needed. "onDay" can
// leave out a division whose bracket is fought on another day.
export function bracketMatchesToCome(
  divisions: readonly Pick<PublicDivision, "id" | "bracket">[],
  ringCount: number,
  onDay: (divisionId: string) => boolean = () => true,
): ToComeMatch[] {
  const out: ToComeMatch[] = [];
  for (const division of divisions) {
    const bracket = division.bracket;
    if (!bracket || !onDay(division.id)) continue;
    const add = (match: PublicBracketMatch, stage: "bracket" | "bronze") => {
      if (match.matchId !== null || match.status === "bye" || match.status === "finished" || match.part === "reset") return;
      const part = (bracket.kind === "double" ? match.part : "winners") as BracketPart;
      const ringNumber = Math.min(ringForMatch(bracket.ringPlan, bracket.size, { part, stage, roundOf: match.round, index: match.slot }), ringCount);
      const name = stageLabel({ stage, round: match.round, poolNumber: null, part: bracket.kind === "double" ? match.part : null, bracketSize: bracket.size });
      out.push({ ringNumber, divisionId: division.id, stage: name ?? "Bracket match" });
    };
    for (const round of bracket.rounds) for (const match of round.matches) add(match, "bracket");
    for (const round of bracket.losers) for (const match of round.matches) add(match, "bracket");
    if (bracket.grandFinal) add(bracket.grandFinal, "bracket");
    if (bracket.bronze) add(bracket.bronze, "bronze");
  }
  return out;
}

// The stage names still to come on one ring, each once, in bracket order.
export function toComeOnRing(all: readonly ToComeMatch[], ringNumber: number): string[] {
  return [...new Set(all.filter((match) => match.ringNumber === ringNumber).map((match) => match.stage))];
}

// "the final and the bronze match", "the semi-final, the final and 2 more".
export function toComeText(stages: readonly string[]): string | null {
  if (stages.length === 0) return null;
  const named = stages.map((stage) => `the ${stage.charAt(0).toLowerCase()}${stage.slice(1)}`);
  if (named.length > 3) return `${named.slice(0, 2).join(", ")} and ${named.length - 2} more`;
  if (named.length === 1) return named[0];
  return `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
}

// "Still to come: the final and the bronze match". Null when nothing is.
export function stillToComeLine(stages: readonly string[] | undefined): string | null {
  const text = toComeText(stages ?? []);
  return text ? `Still to come: ${text}` : null;
}
