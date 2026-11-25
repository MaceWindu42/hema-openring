// One colour for each state a match or a ring can be in, so a medical hold
// looks the same on the TV, the overview, the live page, the ring table and
// the desk. The roles are the ones in docs/DESIGN.md: info is a state to know
// about, accent is a state that wants someone to act now, warning is a
// connection to look at.

export type StateTone = "info" | "accent" | "warn" | "good" | "neutral";

export type MatchStateKey =
  | "medicalHold"
  | "gearCheck"
  | "suddenDeath"
  | "overtime"
  | "timeUp"
  | "toConfirm"
  | "finalCall"
  | "notConnected";

export const MATCH_STATE_TONE: Record<MatchStateKey, StateTone> = {
  medicalHold: "info",
  gearCheck: "info",
  suddenDeath: "accent",
  overtime: "accent",
  timeUp: "accent",
  toConfirm: "accent",
  finalCall: "accent",
  notConnected: "warn",
};

// The words for each state, sentence case, as a short label.
export const MATCH_STATE_WORDS: Record<MatchStateKey, string> = {
  medicalHold: "Medical hold",
  gearCheck: "Gear check",
  suddenDeath: "Sudden death",
  overtime: "Overtime",
  timeUp: "Time is up",
  toConfirm: "Result to be confirmed",
  finalCall: "Final call",
  notConnected: "Not connected",
};

// The state worth pointing out for a match under way, most important first,
// or null when it is simply being fought.
export function matchStateOf(match: {
  onHold?: boolean;
  phase?: "regular" | "overtime" | "suddenDeath";
  finishText?: string | null;
  timeUp?: boolean;
}): MatchStateKey | null {
  if (match.onHold) return "medicalHold";
  if (match.finishText) return "toConfirm";
  if (match.phase === "suddenDeath") return "suddenDeath";
  if (match.phase === "overtime") return "overtime";
  if (match.timeUp) return "timeUp";
  return null;
}

// Tailwind classes for each tone, written out in full so Tailwind finds them.
// "text" colours words on the page background, "chip" is a rounded label
// with a soft wash and white words, "band" is a solid strip.
export const STATE_TONE_CLASSES: Record<StateTone, { text: string; border: string; chip: string; band: string }> = {
  info: { text: "text-info", border: "border-info", chip: "border-info bg-info-soft text-white", band: "bg-info text-ink" },
  accent: { text: "text-accent", border: "border-accent", chip: "border-accent bg-accent-soft text-white", band: "bg-accent text-on-accent" },
  warn: { text: "text-warn", border: "border-warn", chip: "border-warn bg-warn-soft text-white", band: "bg-warn text-ink" },
  good: { text: "text-good", border: "border-good", chip: "border-good bg-good-soft text-white", band: "bg-good text-ink" },
  neutral: { text: "text-soft", border: "border-line", chip: "border-line text-soft", band: "bg-raised text-white" },
};

export function stateTone(key: MatchStateKey): StateTone {
  return MATCH_STATE_TONE[key];
}
