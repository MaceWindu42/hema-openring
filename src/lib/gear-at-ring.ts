// Gear checked again at the ring, in a gear check round before the ring's
// matches begin.
//
// Some events check gear at a table by the door and put a sticker on it;
// the ring then only confirms the sticker is there. Others run the whole
// gear checklist at the ring. A division chooses:
//   "none"     gear is only checked at the door, as before
//   "sticker"  the scorekeeper confirms each fighter's gear shows the check
//              sticker, once per fighter per division
//   "full"     the scorekeeper runs the division's checklist with each
//              fighter, once per fighter per division
//
// When a division's matches are put on a ring, the scorekeeper's screen
// opens a "Gear check before the first match" list of everyone due to
// fight in that division there. It can be worked in any order. A match can
// start as soon as both of its fighters have been checked: the ring passes
// over a match whose fighter has not been checked yet, the same way it
// passes over a fighter who is busy on another ring.
//
// A fighter with no sticker, or whose gear fails at the ring, is sent to
// the gear table. Their matches in that division wait until their gear is
// passed again, at the door or on the desk. The desk is told. The ring then
// looks at them again.
//
// The checks are entries in the match record ("gear" entries, see
// src/lib/scoring/score.ts), each in that fighter's first waiting match on
// the ring, so they go through the scorekeeper's offline queue like
// everything else entered at the ring. What counts is kept on the person's
// entry in the division (gearRingPassedAt, gearHeld).
//
// No server-only imports: used by pages in the browser as well.
import type { Side } from "./scoring/score";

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
    description: "Before the ring's first match, the scorekeeper checks each fighter's sticker once, in a gear check round. One tap per fighter.",
  },
  {
    id: "full",
    label: "Full check at the ring",
    description: "Before the ring's first match, the scorekeeper goes through this division's checklist with each fighter once, in a gear check round.",
  },
];

export function gearAtRingLabel(mode: GearAtRing): string {
  return GEAR_AT_RING_CHOICES.find((choice) => choice.id === mode)?.label ?? "None";
}

// Whether a fighter still needs their gear checked at the ring in this
// division: once per fighter per division, and again after being sent to
// the gear table. An older division set to check "every match" is treated
// as checking once.
export function sideNeedsCheck(mode: GearAtRing, entry: { gearHeld: boolean; gearRingPassedAt: Date | number | null } | null | undefined): boolean {
  if (mode === "none") return false;
  return !entry || entry.gearHeld || entry.gearRingPassedAt === null;
}

// What a scorekeeper is told about gear for one match. Missing from a
// picture saved by an older version, and null in a division that does not
// check gear at the ring.
export interface SnapshotGear {
  mode: "sticker" | "full";
  // The division's checklist, for a full check.
  checklist: string[];
  // The division, so a check made in one match counts for the fighter's
  // other matches in it. Missing from a picture saved by an older version.
  divisionId?: string;
  // "needed": the fighter has not been checked at the ring yet. "held": the
  // server holds the fighter at the gear table (their gear has not been
  // passed since). "personId" ties the fighter to the gear check round.
  red: { needed: boolean; held: boolean; personId?: string };
  blue: { needed: boolean; held: boolean; personId?: string };
}

// Where one fighter stands at the ring:
//   "none"     nothing to do
//   "confirm"  not checked yet
//   "done"     checked and passed
//   "held"     sent to the gear table, so their matches wait
export type GearSideState = "none" | "confirm" | "done" | "held";

// The key for one fighter in one division.
export function gearKey(divisionId: string, personId: string): string {
  return `${divisionId}:${personId}`;
}

// What the server says, with nothing recorded on this device since.
export function serverGearState(side: { needed: boolean; held: boolean }): GearSideState {
  return side.held ? "held" : side.needed ? "confirm" : "done";
}

// Where a fighter stands, from the server's word and any check made on this
// device that the server has not heard of yet ("local", by gearKey: true
// for passed, false for sent to the gear table).
export function gearSideState(gear: SnapshotGear | null | undefined, side: Side, local: ReadonlyMap<string, boolean> = new Map()): GearSideState {
  if (!gear) return "none";
  const person = gear[side].personId;
  if (gear.divisionId && person) {
    const here = local.get(gearKey(gear.divisionId, person));
    if (here !== undefined) return here ? "done" : "held";
  }
  return serverGearState(gear[side]);
}

// True when gear does not stop the match starting.
export function gearReady(states: { red: GearSideState; blue: GearSideState }): boolean {
  return (states.red === "none" || states.red === "done") && (states.blue === "none" || states.blue === "done");
}

// The gear check round on one ring: everyone due to fight there in a
// division that checks gear at the ring, in the order of their first match.
// "matchId" and "side" are where a check for them is recorded: their first
// match on the ring that has not started.
export interface GearRoundPerson {
  personId: string;
  name: string;
  club: string;
  needed: boolean;
  held: boolean;
  matchId: string;
  side: Side;
}

export interface GearRoundDivision {
  divisionId: string;
  division: string;
  mode: "sticker" | "full";
  checklist: string[];
  people: GearRoundPerson[];
}

// A fighter whose gear keeps a match waiting: sent to the gear table
// ("table", the meaning when it is missing), or not checked at the ring yet
// ("check").
export interface GearHold {
  side: Side;
  name: string;
  waiting?: "table" | "check";
}

// "Waiting for Rowan Pike, sent to the gear table", or "Waiting for gear
// check: Rowan Pike".
export function gearWaitText(hold: Pick<GearHold, "name" | "waiting">): string {
  if (hold.waiting === "check") return `Waiting for gear check: ${hold.name}`;
  return `Waiting for ${hold.name}, sent to the gear table`;
}

// The same wait on a public screen (a scoreboard, the overview, the live
// page): who is awaited, never why, because a gear problem is the
// organiser's business.
export function gearWaitPublicText(hold: Pick<GearHold, "name">): string {
  return `Waiting for ${hold.name}`;
}

// The wait in the public picture (the overview and the live page). The
// usual gear check at the ring is said, so a fighter does not think they
// are late: "Waiting for Rowan Pike, who needs the gear check at the
// ring". Someone sent to the gear table is only awaited, as above: that is
// a gear problem, and the organiser's business.
export function gearWaitLiveText(hold: Pick<GearHold, "name" | "waiting">): string {
  if (hold.waiting === "check") return `Waiting for ${hold.name}, who needs the gear check at the ring`;
  return gearWaitPublicText(hold);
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
