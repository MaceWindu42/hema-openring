// Setting a division up, in plain words: the choices the "Add a division"
// wizard offers, their usual values, how the gear choice maps onto the
// division's stored settings, and the whole set-up said back in sentences
// (the wizard's summary, and the first step on the division's page).
//
// No server-only imports: used by pages in the browser as well.
import type { GearAtRing } from "./gear-at-ring";
import type { RecordingLevel } from "./scoring/ruleset-schema";
import type { BracketType } from "./tournament/division";
import { DEFAULT_FORMAT, type AdvanceMode, type FormatId } from "./tournament/formats";
import { POOL_SIZE, ROUND_ROBIN, matchesInPool } from "./tournament/pools";

// How gear is checked, as the wizard asks it. Each is a pair of the
// division's stored settings (see gearSettings).
export type GearChoice = "table" | "sticker" | "full" | "none";

export interface DivisionSetup {
  name: string;
  // The day, on an event of several days. Null for the first day.
  dayId: string | null;
  ruleSetId: string;
  // What the scorekeeper taps for a hit. Null keeps the rule set's own.
  recordingLevel: RecordingLevel | null;
  format: FormatId;
  bracketType: BracketType;
  bronzeMatch: boolean;
  bracketReset: boolean;
  advanceMode: AdvanceMode;
  advanceCount: number;
  // About how many people in each pool. The draw starts from it.
  poolSize: number;
  gear: GearChoice;
}

// The usual division: pressing Next on every step of the wizard gives this.
// The same as the old "Add a division" form gave for the same name, rule
// set and format.
export const SETUP_DEFAULTS: Omit<DivisionSetup, "name" | "dayId" | "ruleSetId" | "recordingLevel"> = {
  format: DEFAULT_FORMAT,
  bracketType: "single",
  bronzeMatch: true,
  bracketReset: true,
  advanceMode: "overall",
  advanceCount: 8,
  poolSize: POOL_SIZE.usual,
  gear: "table",
};

export const GEAR_CHOICES: { id: GearChoice; label: string; usual: boolean; explain: string; volunteers: string }[] = [
  {
    id: "table",
    label: "At the check-in table",
    usual: true,
    explain: "Gear is checked once, at a table by the door, against this division's checklist.",
    volunteers:
      "The door volunteer checks each person in, then goes through the checklist with them and presses Passed (or Needs fixing, with what to fix). Only people checked in with their gear passed go into the draw.",
  },
  {
    id: "sticker",
    label: "At the ring: check the sticker",
    usual: false,
    explain: "The gear table puts a sticker on gear that passes. Before a person's first match, the ring's scorekeeper looks for the sticker.",
    volunteers:
      "The door volunteer checks people in and stickers their gear. The scorekeeper taps once per fighter to confirm the sticker before their first match. No sticker sends them back to the gear table.",
  },
  {
    id: "full",
    label: "At the ring: full check",
    usual: false,
    explain: "The whole checklist is done at the ring, before each person's first match in this division.",
    volunteers:
      "The door volunteer only checks people in. The scorekeeper goes through the checklist with each fighter before their first match. A failed check sends them to the gear table.",
  },
  {
    id: "none",
    label: "No gear check in OpenRing",
    usual: false,
    explain: "Nothing about gear is recorded here, for example when gear is checked some other way.",
    volunteers:
      "Nobody records gear in OpenRing. The draw takes everyone entered in the division, checked in or not, so look at the list before you draw.",
  },
];

// The division's stored settings for a gear choice.
export function gearSettings(gear: GearChoice): { gearAtRing: GearAtRing; drawNeedsCheckIn: boolean } {
  if (gear === "sticker") return { gearAtRing: "sticker", drawNeedsCheckIn: true };
  if (gear === "full") return { gearAtRing: "full", drawNeedsCheckIn: true };
  if (gear === "none") return { gearAtRing: "none", drawNeedsCheckIn: false };
  return { gearAtRing: "none", drawNeedsCheckIn: true };
}

// The gear choice that matches a division's stored settings. A division
// that checks gear at the ring and draws everyone entered is still "at the
// ring": the switch for the draw is shown on its own on the division page.
export function gearChoiceOf(gearAtRing: GearAtRing, drawNeedsCheckIn: boolean): GearChoice {
  if (gearAtRing === "sticker") return "sticker";
  if (gearAtRing === "full") return "full";
  return drawNeedsCheckIn ? "table" : "none";
}

// How many usually go on to a final pool: 4 make 6 matches, 6 make 15.
export const FINAL_POOL_USUAL = 4;

export const FORMAT_CHOICES: { id: FormatId; label: string; usual: boolean; explain: string }[] = [
  {
    id: "poolsThenElimination",
    label: "Pools, then a bracket",
    usual: true,
    explain:
      "Everyone is put into small groups called pools, and fights everyone else in their pool. The best from the pools then go on to a bracket: a knockout tree where the winner of each match moves on and the loser is out.",
  },
  {
    id: "poolsOnly",
    label: "Pools only",
    usual: false,
    explain: "Everyone fights everyone else in their pool, and the pool tables decide the placings. Good for a small division or a friendly.",
  },
  {
    id: "roundRobin",
    label: "Round robin: everyone fights everyone",
    usual: false,
    explain: `The whole division is one pool. Everyone fights everyone else once, and the table decides the placings. Fair, but long, and all on one ring: 6 people mean ${matchesInPool(6)} matches, 8 people ${matchesInPool(8)}, 12 people ${matchesInPool(12)}. For up to ${ROUND_ROBIN.max} people.`,
  },
  {
    id: "poolsThenFinalPool",
    label: "Pools, then a final pool",
    usual: false,
    explain:
      "Everyone fights in a pool first. The best few, usually 4 to 6, then go on to a final pool, where they all fight each other once more. The final pool's table decides 1st, 2nd, 3rd and onwards, and everyone else is placed after them by the pool tables.",
  },
  {
    id: "eliminationOnly",
    label: "Bracket only",
    usual: false,
    explain: "A knockout bracket from the start. Quick, but half the people fight only once. Give the strongest a seed number (1 is the strongest) to keep them apart early.",
  },
];

export const BRACKET_CHOICES: { id: BracketType; label: string; usual: boolean; explain: string }[] = [
  { id: "single", label: "Single elimination", usual: true, explain: "Lose once and you are out." },
  {
    id: "double",
    label: "Double elimination",
    usual: false,
    explain: "A first loss sends a person to a second bracket, the losers bracket. A second loss puts them out. The two bracket winners meet in a grand final. About twice as many matches.",
  },
];

// A few words that are used everywhere, said once where they first appear.
export const WORDS = {
  pool: "A pool is a small group, usually 5 to 7 people, where everyone fights everyone else once.",
  bracket: "A bracket is a knockout tree: the winner of each match moves on, the loser is out.",
  seed: "A seed number puts the strongest apart: seed 1 is the strongest. Seeds are optional.",
  bye: "A bye is a free pass to the next round, given to the top seeds when the number of people is not 4, 8, 16 and so on.",
  bronze: "A bronze match is a match for third place between the two people who lose the semi-finals.",
} as const;

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

function bracketWords(setup: Pick<DivisionSetup, "bracketType" | "bronzeMatch" | "bracketReset">): string {
  if (setup.bracketType === "double") {
    return `a double elimination bracket (a losers bracket and a grand final${setup.bracketReset ? ", with a second grand final if the losers bracket winner wins the first" : ""})`;
  }
  return `a single elimination bracket ${setup.bronzeMatch ? "with a bronze match for third place" : "with no bronze match (both beaten semi-finalists are third)"}`;
}

// The format in one or two sentences: "Pools of about 5, then the best 8
// go to a single elimination bracket with a bronze match."
export function formatSentence(setup: Pick<DivisionSetup, "format" | "bracketType" | "bronzeMatch" | "bracketReset" | "advanceMode" | "advanceCount" | "poolSize">): string {
  const who = setup.advanceMode === "perPool" ? `the best ${setup.advanceCount} from each pool` : `the best ${setup.advanceCount} overall`;
  if (setup.format === "poolsOnly") return `Pools of about ${setup.poolSize}, where everyone fights everyone else in their pool. The pool tables decide the placings.`;
  if (setup.format === "roundRobin") return "A round robin: one pool of everyone, where everyone fights everyone else once. Its table decides the placings.";
  if (setup.format === "poolsThenFinalPool") {
    return `Pools of about ${setup.poolSize}, then ${who} go to a final pool, where they all fight each other. The final pool's table decides 1st, 2nd and 3rd, and everyone else is placed after them by the pool tables.`;
  }
  if (setup.format === "eliminationOnly") return `${capital(bracketWords(setup))} from the start, with no pools.`;
  return `Pools of about ${setup.poolSize}, then ${who} go to ${bracketWords(setup)}.`;
}

export function gearSentence(gear: GearChoice): string {
  if (gear === "sticker") return "Gear is checked at the door and stickered, and the scorekeeper looks for the sticker before each person's first match.";
  if (gear === "full") return "Gear is checked in full at the ring, before each person's first match.";
  if (gear === "none") return "No gear check is recorded, and the draw takes everyone entered, checked in or not.";
  return "Gear is checked at the check-in table, and only people checked in with their gear passed go into the draw.";
}

// The whole set-up in plain sentences, for the wizard's summary.
export function setupSentences(
  setup: DivisionSetup,
  names: { ruleSet: string; recording: string; day?: string | null; people?: number },
): string[] {
  const lines = [
    `${setup.name.trim() || "This division"}${names.day ? `, on ${names.day}` : ""}.`,
    `Scored with ${names.ruleSet}. The scorekeeper taps ${names.recording.charAt(0).toLowerCase()}${names.recording.slice(1)}.`,
    formatSentence(setup),
    gearSentence(setup.gear),
  ];
  if (names.people !== undefined) lines.push(names.people === 0 ? "Nobody entered yet: you can add people on its page." : `${capital(people(names.people))} will be entered.`);
  return lines;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
