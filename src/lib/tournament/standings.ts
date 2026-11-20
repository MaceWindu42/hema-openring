// Pool tables.
//
// rankFighters takes the people in a pool (or in every pool, for the overall
// standings), the confirmed results of their matches, and the ranking recipe
// from the rule set, and returns them in order with the numbers behind the
// order. The recipe is settings: which things are compared, and in what
// order (see ranking.ts).
//
// How a result counts:
//   a win            a win for one, a loss for the other, with the points scored
//   a draw           a draw for both
//   a forfeit        a win and a loss, and no points for either
//   could not go on  whatever winner was recorded, with the points as they stood
//   disqualified     a win and a loss, with the points as they stood
//   both lose        a loss for both
//
// How people who are level are separated:
//   1. Each thing in the recipe is tried in order. The first that differs
//      decides, and the people it leaves level carry on to the next.
//   2. Head to head looks only at the matches between the people who are
//      level at that point.
//   3. Last comes the last resort: tie-break matches between the people
//      still level, and then lots that the organiser has drawn.
//   4. People still level after all that share a place, and the table says
//      so. Nothing here ever picks between them quietly.
//
// Pure: no database or framework imports.
import { criterionInfo, type CriterionId, type RankingRules, type Separation } from "./ranking";
import { compareText } from "./random";

// The confirmed result of one match, with what the ranking needs from it.
export interface MatchFacts {
  id: string;
  // Person ids.
  red: string;
  blue: string;
  winner: "red" | "blue" | "draw" | "doubleLoss";
  // True when a fighter did not appear. No points count for either.
  forfeit: boolean;
  score: { red: number; blue: number };
  // Double hits called in the match.
  doubles: number;
  // Hits each fighter landed with no afterblow.
  clean: { red: number; blue: number };
  // Exchanges in which both were hit: afterblows and doubles.
  dirty: number;
  // True for a tie-break match. It only counts for the last resort.
  tieBreak: boolean;
}

export interface FighterStats {
  fought: number;
  wins: number;
  losses: number;
  draws: number;
  pointsFor: number;
  pointsAgainst: number;
  doubles: number;
  clean: number;
  dirty: number;
}

export interface StandingRow {
  id: string;
  // 1 for first place. People who are still level share a place.
  rank: number;
  // True when nothing separates this person from a neighbour in the table.
  tied: boolean;
  stats: FighterStats;
  // The number behind each thing in the recipe, in the recipe's order. Null
  // for head to head, which is not a total.
  values: (number | null)[];
  // What put this person below the one above. Null for the first row, and
  // for someone who is level with the person above.
  separatedBy: Separation | null;
}

const emptyStats = (): FighterStats => ({ fought: 0, wins: 0, losses: 0, draws: 0, pointsFor: 0, pointsAgainst: 0, doubles: 0, clean: 0, dirty: 0 });

// Adds up each person's pool matches. Tie-break matches are left out.
export function tallyStats(ids: readonly string[], matches: readonly MatchFacts[]): Map<string, FighterStats> {
  const stats = new Map<string, FighterStats>(ids.map((id) => [id, emptyStats()]));
  for (const match of matches) {
    if (match.tieBreak) continue;
    for (const side of ["red", "blue"] as const) {
      const mine = stats.get(match[side]);
      if (!mine) continue;
      const other = side === "red" ? "blue" : "red";
      mine.fought += 1;
      if (match.winner === side) mine.wins += 1;
      else if (match.winner === "draw") mine.draws += 1;
      else mine.losses += 1;
      if (!match.forfeit) {
        mine.pointsFor += match.score[side];
        mine.pointsAgainst += match.score[other];
        mine.doubles += match.doubles;
        mine.clean += match.clean[side];
        mine.dirty += match.dirty;
      }
    }
  }
  return stats;
}

// The number a person has for one thing in the recipe. Null for head to head.
export function criterionValue(id: CriterionId, stats: FighterStats, rules: Pick<RankingRules, "matchPoints" | "average">): number | null {
  let total: number;
  switch (id) {
    case "wins":
      total = stats.wins;
      break;
    case "winsMinusLosses":
      total = stats.wins - stats.losses;
      break;
    case "matchPoints":
      total = stats.wins * rules.matchPoints.win + stats.draws * rules.matchPoints.draw + stats.losses * rules.matchPoints.loss;
      break;
    case "pointsScored":
      total = stats.pointsFor;
      break;
    case "pointsAgainst":
      total = stats.pointsAgainst;
      break;
    case "pointsDifference":
      total = stats.pointsFor - stats.pointsAgainst;
      break;
    case "fewestDoubles":
      total = stats.doubles;
      break;
    case "cleanMinusDirty":
      total = stats.clean - stats.dirty;
      break;
    case "headToHead":
      return null;
  }
  if (!rules.average) return total;
  return stats.fought === 0 ? 0 : total / stats.fought;
}

// Two averages are the same when they differ by less than this. Totals are
// whole numbers, so this only matters once they have been divided.
const SAME = 1e-9;

// Wins less losses in the given matches between the people in a group.
// Null when none of them have met in those matches.
function miniLeague(group: readonly string[], matches: readonly MatchFacts[]): Map<string, number> | null {
  const inGroup = new Set(group);
  const net = new Map<string, number>(group.map((id) => [id, 0]));
  let any = false;
  for (const match of matches) {
    if (!inGroup.has(match.red) || !inGroup.has(match.blue) || match.red === match.blue) continue;
    any = true;
    if (match.winner === "red" || match.winner === "blue") {
      const winner = match[match.winner];
      const loser = match[match.winner === "red" ? "blue" : "red"];
      net.set(winner, (net.get(winner) ?? 0) + 1);
      net.set(loser, (net.get(loser) ?? 0) - 1);
    } else if (match.winner === "doubleLoss") {
      net.set(match.red, (net.get(match.red) ?? 0) - 1);
      net.set(match.blue, (net.get(match.blue) ?? 0) - 1);
    }
  }
  return any ? net : null;
}

// Splits a group into smaller groups, best first, by a number each person
// has. People with the same number stay together.
function splitBy(group: readonly string[], valueOf: (id: string) => number, lowerIsBetter: boolean): string[][] {
  const sorted = [...group].sort((a, b) => (lowerIsBetter ? valueOf(a) - valueOf(b) : valueOf(b) - valueOf(a)));
  const buckets: string[][] = [];
  for (const id of sorted) {
    const last = buckets[buckets.length - 1];
    if (last && Math.abs(valueOf(last[0]) - valueOf(id)) < SAME) last.push(id);
    else buckets.push([id]);
  }
  return buckets;
}

// "lots" maps a person to the number they drew. A lower number is placed
// higher. Lots only settle a group when every person in it has drawn.
export function rankFighters(
  ids: readonly string[],
  matches: readonly MatchFacts[],
  rules: RankingRules,
  lots: ReadonlyMap<string, number> = new Map(),
): StandingRow[] {
  const everyone = [...new Set(ids)];
  const stats = tallyStats(everyone, matches);
  const statsOf = (id: string) => stats.get(id) as FighterStats;
  const pool = matches.filter((match) => !match.tieBreak);
  const tieBreaks = matches.filter((match) => match.tieBreak);
  const stages: Separation[] = [...rules.criteria, "tieBreakMatch", "lots"];

  const split = (group: readonly string[], stage: Separation): string[][] => {
    if (stage === "headToHead" || stage === "tieBreakMatch") {
      const net = miniLeague(group, stage === "headToHead" ? pool : tieBreaks);
      return net ? splitBy(group, (id) => net.get(id) ?? 0, false) : [[...group]];
    }
    if (stage === "lots") {
      if (!group.every((id) => lots.has(id))) return [[...group]];
      return splitBy(group, (id) => lots.get(id) as number, true);
    }
    return splitBy(group, (id) => criterionValue(stage, statsOf(id), rules) as number, criterionInfo(stage).lowerIsBetter);
  };

  // Returns the group in order. "by" on a person says what put them below
  // the person before. It is null for the first person of the group (the
  // caller fills that in) and for anyone still level with the one before.
  const arrange = (group: readonly string[], from: number): { id: string; by: Separation | null }[] => {
    if (group.length <= 1) return group.map((id) => ({ id, by: null }));
    if (from >= stages.length) {
      // Still level. The order shown is by id only so that it never
      // changes from one reading to the next. It decides nothing.
      return [...group].sort(compareText).map((id) => ({ id, by: null }));
    }
    const buckets = split(group, stages[from]);
    if (buckets.length === 1) return arrange(group, from + 1);
    const out: { id: string; by: Separation | null }[] = [];
    buckets.forEach((bucket, index) => {
      const inner = arrange(bucket, from + 1);
      if (index > 0) inner[0].by = stages[from];
      out.push(...inner);
    });
    return out;
  };

  const ordered = arrange(everyone, 0);
  const rows: StandingRow[] = [];
  ordered.forEach((item, index) => {
    const levelWithAbove = index > 0 && item.by === null;
    const levelWithBelow = index + 1 < ordered.length && ordered[index + 1].by === null;
    rows.push({
      id: item.id,
      rank: levelWithAbove ? rows[index - 1].rank : index + 1,
      tied: levelWithAbove || levelWithBelow,
      stats: statsOf(item.id),
      values: rules.criteria.map((criterion) => criterionValue(criterion, statsOf(item.id), rules)),
      separatedBy: index === 0 ? null : item.by,
    });
  });
  return rows;
}

// The groups of people who are still level, each with two or more people.
export function tiedGroups(rows: readonly StandingRow[]): string[][] {
  const groups: string[][] = [];
  let current: string[] = [];
  rows.forEach((row, index) => {
    if (index > 0 && row.separatedBy === null) {
      current.push(row.id);
    } else {
      if (current.length > 1) groups.push(current);
      current = [row.id];
    }
  });
  if (current.length > 1) groups.push(current);
  return groups;
}

// A number from a pool table as it is shown: whole numbers as they are,
// averages to two places.
export function formatValue(value: number | null): string {
  if (value === null) return "";
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2);
}

// "2nd" from 2.
export function ordinal(place: number): string {
  const tens = place % 100;
  if (tens >= 11 && tens <= 13) return `${place}th`;
  const last = place % 10;
  return `${place}${last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th"}`;
}
