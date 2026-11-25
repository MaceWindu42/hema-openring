// How a pool table is ranked: the list of things that can be compared, in
// plain words. A rule set picks some of these, in order (see "ranking" in
// src/lib/scoring/ruleset-schema.ts). The sums are done in standings.ts.
//
// Pure data: no imports, so it runs anywhere.

export const CRITERION_IDS = [
  "wins",
  "winsMinusLosses",
  "matchPoints",
  "pointsScored",
  "pointsAgainst",
  "pointsDifference",
  "fewestDoubles",
  "cleanMinusDirty",
  "headToHead",
] as const;

export type CriterionId = (typeof CRITERION_IDS)[number];

export interface CriterionInfo {
  value: CriterionId;
  // What an organiser reads in the list of choices.
  label: string;
  // One line saying what it means in a pool.
  description: string;
  // A short heading for a column of a pool table. Null when there is no
  // number to show (head to head compares two people, it is not a total).
  column: string | null;
  // True when a smaller number is better.
  lowerIsBetter: boolean;
}

export const RANKING_CRITERIA: readonly CriterionInfo[] = [
  { value: "wins", label: "Wins", description: "The fighter with more wins is placed higher.", column: "Wins", lowerIsBetter: false },
  {
    value: "winsMinusLosses",
    label: "Wins minus losses",
    description: "Wins less losses. A draw counts for neither.",
    column: "Win diff",
    lowerIsBetter: false,
  },
  {
    value: "matchPoints",
    label: "Match points",
    description: "A set number of points for each win, draw and loss, added up.",
    column: "Match pts",
    lowerIsBetter: false,
  },
  {
    value: "pointsScored",
    label: "Points scored",
    description: "The fighter who scored more points over their pool matches is placed higher.",
    column: "For",
    lowerIsBetter: false,
  },
  {
    value: "pointsAgainst",
    label: "Points against",
    description: "The fighter who had fewer points scored on them is placed higher.",
    column: "Against",
    lowerIsBetter: true,
  },
  {
    value: "pointsDifference",
    label: "Points difference",
    description: "Points scored less points against.",
    column: "Diff",
    lowerIsBetter: false,
  },
  {
    value: "fewestDoubles",
    label: "Fewest doubles",
    description: "The fighter whose matches had fewer double hits is placed higher.",
    column: "Doubles",
    lowerIsBetter: true,
  },
  {
    value: "cleanMinusDirty",
    label: "Clean exchanges minus dirty ones",
    description:
      "A hit with no afterblow is a clean exchange for the fighter who landed it. An afterblow or a double is a dirty exchange for both fighters. Clean less dirty.",
    column: "Clean diff",
    lowerIsBetter: false,
  },
  {
    value: "headToHead",
    label: "Head to head",
    description: "Looks only at the matches between the fighters who are level. Whoever did better in those is placed higher.",
    column: null,
    lowerIsBetter: false,
  },
];

export function criterionInfo(id: CriterionId): CriterionInfo {
  const info = RANKING_CRITERIA.find((item) => item.value === id);
  if (!info) throw new Error(`Unknown ranking criterion: ${id}`);
  return info;
}

export const LAST_RESORTS = [
  {
    value: "tieBreakMatch",
    label: "A tie-break match",
    description: "Fighters who are still level fight again. The organiser can draw lots instead if there is no time.",
  },
  { value: "lots", label: "Drawing lots", description: "Fighters who are still level are placed by drawing lots, and the table says so." },
] as const;

export type LastResort = (typeof LAST_RESORTS)[number]["value"];

// The part of a rule set that says how pools are ranked.
export interface RankingRules {
  // Compared in this order. The first one that differs decides.
  criteria: CriterionId[];
  matchPoints: { win: number; draw: number; loss: number };
  // Divide every total by the number of matches fought, so that pools of
  // different sizes can be compared.
  average: boolean;
  lastResort: LastResort;
}

// What separated a fighter from the one placed just above.
export type Separation = CriterionId | "tieBreakMatch" | "lots";

export function separationLabel(by: Separation): string {
  if (by === "tieBreakMatch") return "a tie-break match";
  if (by === "lots") return "drawing lots";
  return criterionInfo(by).label.toLowerCase();
}

// The ranking recipe as one sentence, for the desk and the results file:
// "Ranked by wins minus losses, then clean exchanges minus dirty ones. If
// still level: drawing lots."
export function describeRanking(rules: RankingRules): string {
  const steps = rules.criteria.map((id) => {
    const label = criterionInfo(id).label.toLowerCase();
    if (id === "matchPoints") {
      const { win, draw, loss } = rules.matchPoints;
      return `${label} (${win} for a win, ${draw} for a draw, ${loss} for a loss)`;
    }
    return label;
  });
  const by = steps.length > 0 ? `Ranked by ${steps.join(", then ")}.` : "No ranking order is set.";
  const average = rules.average ? " Every total is divided by the number of matches fought." : "";
  const last = rules.lastResort === "tieBreakMatch" ? "a tie-break match" : "drawing lots";
  return `${by}${average} If still level: ${last}.`;
}
