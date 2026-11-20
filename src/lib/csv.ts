// Reads the fighter spreadsheet layout.
//
// The layout is one header row, then one fighter per row:
//
//   name,club,division
//   Marit Solberg,Harbour Lane Historical Fencing,Open longsword
//
// "name" is needed. "club" and "division" may be left out or left empty.
// Columns can be in any order, and extra columns are ignored. Files saved by
// spreadsheet programs that use semicolons or tabs between columns are read
// as well.

export interface FighterRow {
  // Line in the file, counting the header as line 1.
  line: number;
  name: string;
  club: string;
  division: string;
}

export interface FighterCsvResult {
  rows: FighterRow[];
  problems: string[];
}

export const MAX_CSV_ROWS = 2000;

// Splits text into rows of cells. Handles quoted cells, doubled quotes inside
// them, and line breaks inside quotes.
export function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^﻿/, "");

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function detectDelimiter(text: string): string {
  const firstLine = text.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((mark) => ({ mark, count: firstLine.split(mark).length - 1 }));
  counts.sort((a, b) => b.count - a.count);
  return counts[0].count > 0 ? counts[0].mark : ",";
}

const HEADERS: Record<"name" | "club" | "division", string[]> = {
  name: ["name", "fighter", "fighter name", "full name"],
  club: ["club", "school", "team"],
  division: ["division", "event", "category", "tournament"],
};

export function parseFighterCsv(text: string): FighterCsvResult {
  const problems: string[] = [];
  const table = parseCsv(text, detectDelimiter(text));
  if (table.length === 0) {
    return { rows: [], problems: ["The file is empty."] };
  }
  const header = table[0].map((cell) => cell.trim().toLowerCase());
  const column = (names: string[]) => header.findIndex((cell) => names.includes(cell));
  const nameAt = column(HEADERS.name);
  const clubAt = column(HEADERS.club);
  const divisionAt = column(HEADERS.division);
  if (nameAt === -1) {
    return {
      rows: [],
      problems: ['The first row must name the columns, and one of them must be "name". See the example file.'],
    };
  }

  const rows: FighterRow[] = [];
  for (let index = 1; index < table.length; index++) {
    const cells = table[index];
    const line = index + 1;
    if (cells.every((cell) => cell.trim() === "")) continue;
    if (rows.length >= MAX_CSV_ROWS) {
      problems.push(`Only the first ${MAX_CSV_ROWS} fighters were read. Split the file and import the rest.`);
      break;
    }
    const tidy = (at: number) => (at === -1 ? "" : (cells[at] ?? "").replace(/\s+/g, " ").trim());
    const name = tidy(nameAt);
    if (!name) {
      problems.push(`Line ${line} has no name and was skipped.`);
      continue;
    }
    if (name.length > 120) {
      problems.push(`Line ${line}: the name is too long and was skipped.`);
      continue;
    }
    rows.push({ line, name, club: tidy(clubAt).slice(0, 120), division: tidy(divisionAt).slice(0, 80) });
  }
  return { rows, problems };
}
