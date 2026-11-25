// Check-in at the door, the gear check for each division, and the words for
// a withdrawal. Plain functions and fixed lists, so the desk, the check-in
// page and the tests all say the same thing.
//
// A person is checked in once, at the door. Their gear is checked for each
// division (each weapon) they are entered in, against that division's
// checklist. The checklist is a division setting, edited on the division's
// page. Until it is changed, it is the standard list below.
//
// No server-only imports: used by pages in the browser as well.

export const GEAR_STATUSES = ["notYet", "passed", "needsFixing"] as const;
export type GearStatus = (typeof GEAR_STATUSES)[number];

export function gearStatusOf(value: string | null | undefined): GearStatus {
  return (GEAR_STATUSES as readonly string[]).includes(value ?? "") ? (value as GearStatus) : "notYet";
}

export const GEAR_LABELS: Record<GearStatus, string> = {
  notYet: "Not checked yet",
  passed: "Gear passed",
  needsFixing: "Gear needs fixing",
};

// The standard checklist for a longsword-style division. Short lines, read
// out at the table.
export const STANDARD_GEAR_CHECKLIST: readonly string[] = [
  "Mask, with a back of head cover",
  "Jacket",
  "Gloves",
  "Gorget (throat protection)",
  "Knee protection",
  "Elbow protection",
  "Groin protection",
  "Weapon checked: tip, edge and flex",
];

export const GEAR_LINE_MAX = 80;
export const GEAR_LINES_MAX = 20;
export const GEAR_NOTE_MAX = 200;

// A division's checklist from what is stored: a JSON list of short lines,
// or empty for the standard list.
export function readGearChecklist(stored: string | null | undefined): string[] {
  if (!stored) return [...STANDARD_GEAR_CHECKLIST];
  try {
    const value: unknown = JSON.parse(stored);
    if (Array.isArray(value)) {
      const lines = value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean);
      if (lines.length > 0) return lines.slice(0, GEAR_LINES_MAX);
    }
  } catch {
    // Fall back to the standard list.
  }
  return [...STANDARD_GEAR_CHECKLIST];
}

// What to store for a checklist the organiser typed, one line each. The
// standard list (or nothing at all) is stored as empty, so a later version's
// better standard list reaches divisions that never changed it.
export function writeGearChecklist(lines: readonly string[]): string {
  const tidy = lines.map((line) => line.replace(/\s+/g, " ").trim().slice(0, GEAR_LINE_MAX)).filter(Boolean).slice(0, GEAR_LINES_MAX);
  if (tidy.length === 0) return "";
  if (tidy.length === STANDARD_GEAR_CHECKLIST.length && tidy.every((line, index) => line === STANDARD_GEAR_CHECKLIST[index])) return "";
  return JSON.stringify(tidy);
}

// Why a person entered in a division is left out of its draw, or null when
// they go in. Only asked when the division wants people checked in. When
// the division checks gear again at the ring, the draw does not wait for
// the gear: every match checks it before it can start, so being checked in
// is enough.
export function leftOutReason(
  person: { checkedIn: boolean },
  entry: { gearStatus: string; gearNote: string },
  options: { gearAtRing?: boolean } = {},
): string | null {
  if (!person.checkedIn) return "Not checked in";
  if (options.gearAtRing) return null;
  const gear = gearStatusOf(entry.gearStatus);
  if (gear === "needsFixing") return entry.gearNote ? `Gear needs fixing: ${entry.gearNote}` : "Gear needs fixing";
  if (gear === "notYet") return "Gear not checked yet";
  return null;
}

// ---------------------------------------------------------------------------
// Withdrawals
// ---------------------------------------------------------------------------

export const WITHDRAW_REASONS = [
  { id: "injury", label: "Injury" },
  { id: "left", label: "Left the event" },
  { id: "disqualified", label: "Disqualified" },
  { id: "other", label: "Other" },
] as const;
export type WithdrawReason = (typeof WITHDRAW_REASONS)[number]["id"];

export function isWithdrawReason(value: string | null | undefined): value is WithdrawReason {
  return WITHDRAW_REASONS.some((item) => item.id === value);
}

// "Injury", or a plain line for a withdrawal made before reasons existed.
export function withdrawReasonLabel(value: string | null | undefined): string {
  return WITHDRAW_REASONS.find((item) => item.id === value)?.label ?? "No reason recorded";
}

// What happens to the pool matches of a person who withdraws after the draw
// and before the pools finish.
export const POOL_CHOICES = [
  {
    id: "forfeit",
    label: "Forfeit their remaining pool matches",
    description: "Each opponent is given the win, as the rule set counts a forfeit. Results already fought stay in the tables.",
  },
  {
    id: "setAside",
    label: "Set aside all their pool results",
    description: "Their matches are left out of every table, as if they had never been in the pool. Matches they have not fought are taken off the rings.",
  },
] as const;
export type PoolChoice = (typeof POOL_CHOICES)[number]["id"];

export function isPoolChoice(value: string | null | undefined): value is PoolChoice {
  return POOL_CHOICES.some((item) => item.id === value);
}
