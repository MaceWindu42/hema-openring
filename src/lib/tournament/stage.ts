// Where a match belongs in its division, in words: "Pool B",
// "Quarter-final", "Bronze match". Shown on the scorekeeper, the scoreboard,
// the overview and the live page.
//
// Pure: no database or framework imports.
import { BRONZE_NAME, roundName } from "./bracket";
import { poolName } from "./pools";

export const MATCH_STAGES = ["pool", "tiebreak", "bracket", "bronze"] as const;
export type MatchStage = (typeof MATCH_STAGES)[number];

export function isStage(value: string | null | undefined): value is MatchStage {
  return (MATCH_STAGES as readonly string[]).includes(value ?? "");
}

// Null for a match that was added by hand and belongs to no pool or bracket.
export function stageLabel(match: { stage: string | null; round: number | null; poolNumber: number | null }): string | null {
  switch (match.stage) {
    case "pool":
      return match.poolNumber === null ? "Pool match" : poolName(match.poolNumber);
    case "tiebreak":
      return match.poolNumber === null ? "Tie-break match" : `${poolName(match.poolNumber)} tie-break`;
    case "bracket":
      return match.round === null ? "Bracket" : roundName(match.round);
    case "bronze":
      return BRONZE_NAME;
    default:
      return null;
  }
}

// A match that cannot end level: somebody has to go through to the next
// round, or the tie it was made to break would stay. These go to sudden
// death when the rule set says so.
export function needsWinner(stage: string | null | undefined): boolean {
  return stage === "bracket" || stage === "bronze" || stage === "tiebreak";
}

// "Open longsword, Pool B", or just the division when there is no stage.
export function divisionAndStage(division: string, stage: string | null | undefined): string {
  return stage ? `${division}, ${stage}` : division;
}
