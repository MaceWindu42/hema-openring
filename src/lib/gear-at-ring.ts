// Gear checked again at the ring, before a match can start.
//
// Some events check gear at a table by the door and put a sticker on it;
// the ring then only confirms the sticker is there. Others run the whole
// gear checklist at the ring. A division chooses:
//   "none"     gear is only checked at the door, as before
//   "sticker"  before every match, the scorekeeper confirms each fighter's
//              gear shows the check sticker
//   "full"     the scorekeeper runs the division's checklist for each
//              fighter before their first match in the division, or before
//              every match if the division says so
//
// A fighter with no sticker, or whose gear fails at the ring, is sent to
// the gear table. Their matches in that division wait (like a fighter who
// is busy on another ring) until their gear is passed again, at the door
// or on the desk. The desk is told.
//
// The checks are entries in the match record ("gear" entries, see
// src/lib/scoring/score.ts), so they go through the scorekeeper's offline
// queue like everything else entered at the ring.
//
// No server-only imports: used by pages in the browser as well.
import type { LogEntry, Side } from "./scoring/score";

export const GEAR_AT_RING = ["none", "sticker", "full"] as const;
export type GearAtRing = (typeof GEAR_AT_RING)[number];

export function gearAtRingOf(value: string | null | undefined): GearAtRing {
  return (GEAR_AT_RING as readonly string[]).includes(value ?? "") ? (value as GearAtRing) : "none";
}

export const GEAR_AT_RING_CHOICES: { id: GearAtRing; label: string; description: string }[] = [
  { id: "none", label: "None", description: "Gear is checked at the door only. The ring does nothing about gear." },
  {
    id: "sticker",
    label: "Check the sticker",
    description: "Before each match the scorekeeper confirms each fighter's gear shows the gear table's sticker. One tap per fighter.",
  },
  {
    id: "full",
    label: "Full check at the ring",
    description: "The scorekeeper runs this division's gear checklist for each fighter at the ring, and records the result.",
  },
];

export function gearAtRingLabel(mode: GearAtRing): string {
  return GEAR_AT_RING_CHOICES.find((choice) => choice.id === mode)?.label ?? "None";
}

// Whether a side still needs a gear check in this match, before anything
// recorded in the match itself. The person's entry in the division says
// whether they are held at the gear table and when a full check last
// passed at a ring.
export function sideNeedsCheck(
  mode: GearAtRing,
  everyMatch: boolean,
  entry: { gearHeld: boolean; gearRingPassedAt: Date | number | null } | null | undefined,
): boolean {
  if (mode === "none") return false;
  if (mode === "sticker" || everyMatch) return true;
  return !entry || entry.gearHeld || entry.gearRingPassedAt === null;
}

// What a scorekeeper is told about gear for one match. Missing from a
// picture saved by an older version, and null in a division that does not
// check gear at the ring.
export interface SnapshotGear {
  mode: "sticker" | "full";
  // The division's checklist, for a full check.
  checklist: string[];
  // "needed": a check is wanted in this match. "held": the server holds the
  // fighter at the gear table (their gear has not been passed since).
  red: { needed: boolean; held: boolean };
  blue: { needed: boolean; held: boolean };
}

// Where one side stands at the ring:
//   "none"     nothing to do
//   "confirm"  check it now
//   "done"     checked and passed in this match
//   "held"     sent to the gear table, so the match waits
export type GearSideState = "none" | "confirm" | "done" | "held";

export function lastGearEntry(entries: readonly LogEntry[], side: Side): Extract<LogEntry, { kind: "gear" }> | null {
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index];
    if (entry.kind === "gear" && entry.side === side) return entry;
  }
  return null;
}

// "serverIds" are the entries the server already has. A failed check the
// server has not heard of yet holds the fighter here straight away. Once
// the server has it, the server says whether the fighter is still held: a
// fighter whose gear was passed again since is checked again.
export function gearSideState(
  gear: SnapshotGear | null | undefined,
  entries: readonly LogEntry[],
  serverIds: ReadonlySet<string>,
  side: Side,
): GearSideState {
  if (!gear) return "none";
  const last = lastGearEntry(entries, side);
  if (last && !serverIds.has(last.id)) return last.passed ? "done" : "held";
  if (gear[side].held) return "held";
  if (last?.passed) return "done";
  return gear[side].needed ? "confirm" : "none";
}

// True when gear does not stop the match starting.
export function gearReady(states: { red: GearSideState; blue: GearSideState }): boolean {
  return (states.red === "none" || states.red === "done") && (states.blue === "none" || states.blue === "done");
}

// A fighter held at the gear table, which keeps a match waiting.
export interface GearHold {
  side: Side;
  name: string;
}

// "Waiting for Rowan Pike, sent to the gear table".
export function gearWaitText(hold: Pick<GearHold, "name">): string {
  return `Waiting for ${hold.name}, sent to the gear table`;
}

// The same wait on a public screen (a scoreboard, the overview, the live
// page): who is awaited, never why, because a gear problem is the
// organiser's business.
export function gearWaitPublicText(hold: Pick<GearHold, "name">): string {
  return `Waiting for ${hold.name}`;
}

// What the person's gear note says after a ring sent them back.
export function ringFailNote(ringNumber: number, check: "sticker" | "full", note: string): string {
  const what = check === "sticker" ? `No sticker at ring ${ringNumber}` : `Failed the gear check at ring ${ringNumber}`;
  const tidy = note.replace(/\s+/g, " ").trim();
  return tidy ? `${what}: ${tidy}` : what;
}

// The words for one recorded gear check.
export const GEAR_CHECK_RESULTS: Record<string, string> = {
  passed: "Gear passed",
  needsFixing: "Gear needs fixing",
  notYet: "Set to not checked yet",
  sticker: "Sticker seen",
  noSticker: "No sticker",
  ringPassed: "Gear passed",
  ringFailed: "Gear failed",
};

export function gearCheckText(check: { result: string; note: string; place: string; by: string }): string {
  const what = GEAR_CHECK_RESULTS[check.result] ?? "Gear checked";
  const where = check.place ? ` at ${check.place.charAt(0).toLowerCase()}${check.place.slice(1)}` : "";
  const by = check.by ? `, by ${check.by}` : "";
  const note = check.note ? `: ${check.note}` : "";
  return `${what}${where}${by}${note}`;
}
