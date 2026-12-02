// Where a match belongs in its division, in words: "Pool B",
// "Quarter-final", "Bronze match". Shown on the scorekeeper, the scoreboard,
// the overview and the live page.
//
// Pure: no database or framework imports.
import { BRONZE_NAME, roundName } from "./bracket";
import { isBracketPart, losersRoundCount, partMatchName } from "./double-elimination";
import { poolName } from "./pools";

// "finalPool" is a match of the final pool (the format "Pools, then a final
// pool"), and "finalTiebreak" a tie-break match between people level in its
// table.
export const MATCH_STAGES = ["pool", "tiebreak", "bracket", "bronze", "finalPool", "finalTiebreak"] as const;

export const FINAL_POOL_NAME = "Final pool";
export type MatchStage = (typeof MATCH_STAGES)[number];

export function isStage(value: string | null | undefined): value is MatchStage {
  return (MATCH_STAGES as readonly string[]).includes(value ?? "");
}

// Null for a match that was added by hand and belongs to no pool or bracket.
// "part" is the part of a double elimination bracket ("winners", "losers",
// "grandFinal", "reset"), empty or left out for a single elimination one.
// "bracketSize" is the bracket's first round, which says which losers round
// is the losers final.
export function stageLabel(match: {
  stage: string | null;
  round: number | null;
  poolNumber: number | null;
  part?: string | null;
  bracketSize?: number | null;
}): string | null {
  if (match.stage === "bracket" && isBracketPart(match.part)) {
    const losersRounds = match.bracketSize ? losersRoundCount(match.bracketSize) : null;
    return partMatchName(match.part, match.round ?? 1, losersRounds);
  }
  switch (match.stage) {
    case "pool":
      return match.poolNumber === null ? "Pool match" : poolName(match.poolNumber);
    case "tiebreak":
      return match.poolNumber === null ? "Tie-break match" : `${poolName(match.poolNumber)} tie-break`;
    case "bracket":
      return match.round === null ? "Bracket" : roundName(match.round);
    case "bronze":
      return BRONZE_NAME;
    case "finalPool":
      return FINAL_POOL_NAME;
    case "finalTiebreak":
      return `${FINAL_POOL_NAME} tie-break`;
    default:
      return null;
  }
}

// A match that cannot end level: somebody has to go through to the next
// round, or the tie it was made to break would stay. These go to sudden
// death when the rule set says so. Every match of a double elimination
// bracket is one, whatever its part: the winners and losers brackets, the
// grand final and its second match all send somebody on or out.
export function needsWinner(stage: string | null | undefined, part?: string | null): boolean {
  if (stage === "bracket" && isBracketPart(part)) return true;
  return stage === "bracket" || stage === "bronze" || stage === "tiebreak" || stage === "finalTiebreak";
}

// "Open longsword, Pool B", or just the division when there is no stage.
export function divisionAndStage(division: string, stage: string | null | undefined): string {
  return stage ? `${division}, ${stage}` : division;
}
