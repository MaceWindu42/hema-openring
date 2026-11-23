// The shapes a division can take, in plain words. The format is stored on
// the division as one of the ids below.
//
// A format with a bracket can have a single or a double elimination
// bracket: that is a separate choice on the division (BRACKET_TYPES), so the
// list of formats stays short. Swiss is not built. The stored value is
// plain text so it can be added here later as a further id without changing
// the data file's layout.
//
// Pure data: no imports.

export const FORMATS = [
  {
    id: "poolsOnly",
    label: "Pools only",
    description: "Everyone in a pool fights everyone else in it. The pool tables decide the placings.",
  },
  {
    id: "poolsThenElimination",
    label: "Pools, then elimination",
    description: "Everyone fights in a pool first. The best go on to a knockout bracket.",
  },
  {
    id: "eliminationOnly",
    label: "Elimination only",
    description: "A knockout bracket from the start: lose once and you are out.",
  },
] as const;

export type FormatId = (typeof FORMATS)[number]["id"];

export const DEFAULT_FORMAT: FormatId = "poolsThenElimination";

export function isFormat(value: string): value is FormatId {
  return FORMATS.some((format) => format.id === value);
}

// A stored format this version does not know is treated as the usual one,
// so a data file touched by a newer version still opens.
export function formatOf(value: string): FormatId {
  return isFormat(value) ? value : DEFAULT_FORMAT;
}

// "Pools, then elimination". With a double elimination bracket: "Pools,
// then double elimination" and "Double elimination only".
export function formatLabel(value: string, bracketType: string = "single"): string {
  const format = formatOf(value);
  if (bracketType === "double" && format === "poolsThenElimination") return "Pools, then double elimination";
  if (bracketType === "double" && format === "eliminationOnly") return "Double elimination only";
  return FORMATS.find((item) => item.id === format)?.label ?? "";
}

// The kinds of bracket a format with a bracket can have.
export const BRACKET_TYPES = [
  { id: "single", label: "Single elimination", description: "Lose once and you are out." },
  {
    id: "double",
    label: "Double elimination",
    description: "A first loss sends a fighter to the losers bracket, a second puts them out. The two bracket champions meet in a grand final.",
  },
] as const;

export const hasPools = (format: FormatId) => format !== "eliminationOnly";
export const hasBracket = (format: FormatId) => format !== "poolsOnly";

// How many go from the pools to the bracket: a number overall, or a number
// from each pool.
export const ADVANCE_MODES = [
  { id: "overall", label: "A number overall", description: "The best across every pool, however many come from each." },
  { id: "perPool", label: "A number from each pool", description: "The same number from every pool." },
] as const;

export type AdvanceMode = (typeof ADVANCE_MODES)[number]["id"];

export function advanceModeOf(value: string): AdvanceMode {
  return value === "perPool" ? "perPool" : "overall";
}

// "The best 8 overall go on" or "The best 2 from each pool go on".
export function describeAdvance(mode: AdvanceMode, count: number): string {
  return mode === "perPool" ? `The best ${count} from each pool go on to the bracket` : `The best ${count} overall go on to the bracket`;
}
