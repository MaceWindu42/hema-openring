// A division's results as one spreadsheet file: the placings, the pool
// tables, and every match with its score and how it ended.
//
// The file has three parts, each with its own heading row, with a blank
// line between them. The "Matches" part has one row per match and carries
// everything a later export would need (who fought, in which stage, the
// score, the winner, how it ended, and each fighter's HEMA Ratings id and
// whether they agreed to their results being sent), so other layouts can be
// made from it.
//
// A match's private note is never written here.
//
// Pure: no database or framework imports.
import { ordinal } from "./standings";

export interface ResultsPoolRow {
  rank: number;
  tied: boolean;
  name: string;
  club: string;
  fought: number;
  wins: number;
  losses: number;
  draws: number;
  pointsFor: number;
  pointsAgainst: number;
  doubles: number;
  clean: number;
  dirty: number;
  // The numbers the rule set ranks by, in the order of "columns".
  values: string[];
  // "Placed by drawing lots", when the last resort placed this person.
  placedBy: string | null;
}

export interface ResultsMatch {
  // "Pool A", "Quarter-final", "Bronze match".
  stage: string;
  // The round of the pool's running order, when it is a pool match.
  round: number | null;
  ringNumber: number;
  red: string;
  redClub: string;
  blue: string;
  blueClub: string;
  // "finished", "on now" or "waiting".
  status: string;
  redScore: number | null;
  blueScore: number | null;
  // "red", "blue", "draw" or "doubleLoss". Empty until confirmed.
  result: string;
  winner: string;
  // "lead", "cap", "time", "forfeit", "couldNotContinue" and so on.
  reason: string;
  // The same in plain words.
  ending: string;
  doubles: number | null;
  startedAt: string;
  finishedAt: string;
  ruleSet: string;
  matchId: string;
  redId: string;
  blueId: string;
  redRatingsId: string;
  blueRatingsId: string;
  // "yes", "no" or blank when nobody has said.
  redRatingsConsent: string;
  blueRatingsConsent: string;
  // The part of a double elimination bracket: "winners", "losers", "grand
  // final" or "grand final, second match". Blank for every other match.
  bracketPart?: string;
  // The day the match is fought on: "Day 2, Sunday 22 November 2026".
  day?: string;
}

export interface ResultsFile {
  tournament: string;
  division: string;
  // The day the division is fought on, as "Day 1, Saturday 21 November
  // 2026", and its bracket's day when that is a later one.
  day?: string;
  bracketDay?: string;
  // What the division's two corners are called. The headings name them,
  // so a division that fights in gold and silver gets "gold score". The
  // data file itself always says red for the first and blue for the second.
  corners?: { red: string; blue: string };
  format: string;
  ruleSet: string;
  // How pools are ranked, as a sentence.
  ranking: string;
  final: boolean;
  // A person who withdrew keeps the place their results earned, marked
  // "withdrawn". Someone whose pool results were set aside has no place and
  // is listed after the placings ("unplaced"). The reason is never here.
  placings: { place: number; shared: boolean; name: string; club: string; withdrawn?: boolean }[] | null;
  unplaced?: { name: string; club: string }[];
  // Headings for the numbers in each pool row's "values".
  columns: string[];
  pools: { name: string; rows: ResultsPoolRow[] }[];
  // How ties at the cut were broken and what was moved in the bracket.
  notes: string[];
  matches: ResultsMatch[];
}

// A name or a club that starts like a spreadsheet formula is given a
// leading apostrophe, so a spreadsheet shows it as text and never runs it.
export function csvText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

// Reads such a cell back: the apostrophe csvText added before a formula
// character is taken off, so a list that went out and comes back in keeps
// its names as they were.
export function fromCsvText(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const line = (cells: (string | number | null)[]) => cells.map(csvCell).join(",");

export function buildResultsCsv(file: ResultsFile): string {
  const lines: string[] = [];
  const red = (file.corners?.red ?? "Red").toLowerCase();
  const blue = (file.corners?.blue ?? "Blue").toLowerCase();
  const standard = red === "red" && blue === "blue";
  lines.push(line(["Event", csvText(file.tournament)]));
  lines.push(line(["Division", csvText(file.division)]));
  if (file.day) lines.push(line(["Day", csvText(file.day)]));
  if (file.bracketDay) lines.push(line(["Bracket day", csvText(file.bracketDay)]));
  if (!standard) lines.push(line(["Corners", csvText(`${file.corners?.red} is the first corner (red in the data file), ${file.corners?.blue} the second (blue)`)]));
  lines.push(line(["Format", file.format]));
  lines.push(line(["Rule set", csvText(file.ruleSet)]));
  lines.push(line(["Pool ranking", file.ranking]));
  lines.push(line(["Placings", file.placings === null ? "Not decided yet" : file.final ? "Final" : "Provisional: the organiser has not marked this division final"]));
  for (const note of file.notes) lines.push(line(["Note", csvText(note)]));

  lines.push("");
  lines.push(line(["Placings"]));
  lines.push(line(["place", "shared", "name", "club", "withdrawn"]));
  for (const row of file.placings ?? []) {
    lines.push(line([ordinal(row.place), row.shared ? "yes" : "", csvText(row.name), csvText(row.club), row.withdrawn ? "yes" : ""]));
  }
  for (const row of file.unplaced ?? []) lines.push(line(["", "", csvText(row.name), csvText(row.club), "yes"]));

  lines.push("");
  lines.push(line(["Pool tables"]));
  lines.push(
    line(["pool", "place", "level with another", "name", "club", "fought", "wins", "losses", "draws", "points for", "points against", "doubles", "clean exchanges", "dirty exchanges", ...file.columns, "placed by"]),
  );
  for (const pool of file.pools) {
    for (const row of pool.rows) {
      lines.push(
        line([
          pool.name,
          row.rank,
          row.tied ? "yes" : "",
          csvText(row.name),
          csvText(row.club),
          row.fought,
          row.wins,
          row.losses,
          row.draws,
          row.pointsFor,
          row.pointsAgainst,
          row.doubles,
          row.clean,
          row.dirty,
          ...row.values,
          row.placedBy ?? "",
        ]),
      );
    }
  }

  lines.push("");
  lines.push(line(["Matches"]));
  lines.push(
    line([
      "stage",
      "round",
      "ring",
      csvText(red),
      csvText(`${red} club`),
      csvText(blue),
      csvText(`${blue} club`),
      "status",
      csvText(`${red} score`),
      csvText(`${blue} score`),
      "result",
      "winner",
      "ended by",
      "how it ended",
      "doubles",
      "started",
      "finished",
      "rule set",
      "match id",
      csvText(`${red} id`),
      csvText(`${blue} id`),
      csvText(`${red} hema ratings id`),
      csvText(`${blue} hema ratings id`),
      csvText(`${red} ratings consent`),
      csvText(`${blue} ratings consent`),
      "bracket part",
      "day",
    ]),
  );
  for (const match of file.matches) {
    lines.push(
      line([
        match.stage,
        match.round,
        match.ringNumber,
        csvText(match.red),
        csvText(match.redClub),
        csvText(match.blue),
        csvText(match.blueClub),
        match.status,
        match.redScore,
        match.blueScore,
        match.result,
        csvText(match.winner),
        match.reason,
        csvText(match.ending),
        match.doubles,
        match.startedAt,
        match.finishedAt,
        csvText(match.ruleSet),
        match.matchId,
        match.redId,
        match.blueId,
        csvText(match.redRatingsId),
        csvText(match.blueRatingsId),
        match.redRatingsConsent,
        match.blueRatingsConsent,
        match.bracketPart ?? "",
        csvText(match.day ?? ""),
      ]),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

// A safe file name from a division's name: "open-longsword-results.csv".
export function resultsFileName(division: string): string {
  const slug = division
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "division"}-results.csv`;
}
