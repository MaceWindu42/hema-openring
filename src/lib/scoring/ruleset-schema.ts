// The rule set file format.
//
// A rule set is saved settings, not code. This file is the one place that
// says what every setting is: its key, the values it may take, and a label
// and one-line description in plain words. The same definitions are used to
// check an imported file and to fill the settings catalogue (see
// listRuleSetSettings), so that a settings form or a printed rule sheet can
// be generated from the catalogue without repeating any of it.
//
// The scoring function in score.ts reads these settings and nothing else, so
// a new style of scoring is a new file, not a change to the program.
//
// This module has no server-only imports. It runs in the browser too.
import { z } from "zod";
import { LAST_RESORTS, RANKING_CRITERIA, type RankingRules } from "../tournament/ranking";
import { RECORDING_WORDS } from "./recording-words";

export const RULESET_FORMAT = "hema-scoring-ruleset";
// Version 2 added "ranking": how pools are ranked. A version 1 file has no
// ranking of its own and is given the usual one (DEFAULT_RANKING below).
// Version 3 added "suddenDeath": what happens when a match that needs a
// winner is level when time runs out. An older file has none.
// Version 4 added "source" and "sourceUrl": where the rules come from, or
// what they are modelled on. An older file has neither.
export const RULESET_FORMAT_VERSION = 4;

// ---------------------------------------------------------------------------
// The settings catalogue
// ---------------------------------------------------------------------------

export interface SettingOption {
  value: string;
  label: string;
  description: string;
}

export interface SettingInfo {
  // Stable path of the setting inside the file. "[]" marks a list, as in
  // "targets[].points".
  key: string;
  label: string;
  description: string;
  // "group" is a set of settings that can be switched off as a whole.
  kind: "choice" | "number" | "text" | "yesNo" | "list" | "group";
  options?: SettingOption[];
  min?: number;
  max?: number;
  maxLength?: number;
  // Set when the setting can be switched off (stored as null). The text is
  // what to call the switched-off choice.
  offLabel?: string;
}

const catalogue: SettingInfo[] = [];

function choice<const V extends string>(
  key: string,
  label: string,
  description: string,
  options: readonly { value: V; label: string; description: string }[],
) {
  catalogue.push({ key, label, description, kind: "choice", options: options.map((o) => ({ ...o })) });
  return z.enum(options.map((o) => o.value) as [V, ...V[]]);
}

function whole(key: string, label: string, description: string, min: number, max: number) {
  catalogue.push({ key, label, description, kind: "number", min, max });
  return z.number().int().min(min).max(max);
}

function wholeOrOff(key: string, label: string, description: string, min: number, max: number, offLabel: string) {
  catalogue.push({ key, label, description, kind: "number", min, max, offLabel });
  return z.number().int().min(min).max(max).nullable();
}

function text(key: string, label: string, description: string, maxLength: number, required: boolean) {
  catalogue.push({ key, label, description, kind: "text", maxLength });
  const base = z.string().trim().max(maxLength);
  return required ? base.min(1) : base;
}

function idText(key: string, label: string, description: string, maxLength = 40) {
  catalogue.push({ key, label, description, kind: "text", maxLength });
  return z
    .string()
    .min(1)
    .max(maxLength)
    .regex(/^[a-z0-9_-]+$/, "Use lower case letters, numbers, dashes and underscores only");
}

// A web address, or nothing.
function webAddress(key: string, label: string, description: string) {
  catalogue.push({ key, label, description, kind: "text", maxLength: 300 });
  return z
    .string()
    .trim()
    .max(300)
    .refine((value) => value === "" || /^https?:\/\/[^\s]+$/i.test(value), "Give a whole web address starting with http:// or https://, or leave it empty");
}

function yesNo(key: string, label: string, description: string) {
  catalogue.push({ key, label, description, kind: "yesNo" });
  return z.boolean();
}

function list(key: string, label: string, description: string) {
  catalogue.push({ key, label, description, kind: "list" });
}

// ---------------------------------------------------------------------------
// The settings themselves
// ---------------------------------------------------------------------------

list(
  "categories",
  "Scoring categories",
  'The kinds of hit the rules tell apart, and what each scores. Every target belongs to one. A referee who calls only "high" or "low" is calling the category.',
);
const category = z.strictObject({
  id: idText("categories[].id", "Category id", "A short name the file uses for this category. It never changes once matches have used it."),
  label: text("categories[].label", "Button text", "What the scorekeeper's button says.", 60, true),
  phrase: text("categories[].phrase", "Scoreboard wording", 'How the scoreboard words it, as in "high priority".', 60, true),
  points: whole("categories[].points", "Points", "What a clean hit in this category scores.", 0, 99),
  priority: whole(
    "categories[].priority",
    "Priority",
    "Used when both fighters are hit: the category with the higher number wins the comparison.",
    0,
    9,
  ).default(1),
  afterblow: yesNo(
    "categories[].afterblow",
    "Can be answered by an afterblow",
    "Say no for things that leave nothing to strike back with, such as a clean disarm.",
  ).default(true),
});

list("targets", "Targets", "The detail of a hit: where it landed and how. Each target belongs to a category, which gives its points.");
const target = z.strictObject({
  id: idText("targets[].id", "Target id", "A short name the file uses for this target. It never changes once matches have used it."),
  label: text("targets[].label", "Button text", "What the scorekeeper's button says.", 60, true),
  phrase: text("targets[].phrase", "Scoreboard wording", 'How the scoreboard words it, as in "hit to the head".', 60, true),
  category: idText("targets[].category", "Category", "The id of the category this target belongs to."),
});

list("modifiers", "Extras on a hit", "Points added to or taken off a hit, such as a bonus for a controlled finish.");
const modifier = z.strictObject({
  id: idText("modifiers[].id", "Extra id", "A short name the file uses for this extra."),
  label: text("modifiers[].label", "Button text", "What the scorekeeper's button says.", 60, true),
  phrase: text("modifiers[].phrase", "Scoreboard wording", 'How the scoreboard words it, as in "with control".', 60, true),
  points: whole("modifiers[].points", "Points", "Added to the hit. Use a minus number to take points off.", -99, 99),
});

const afterblow = z.strictObject({
  mode: choice("afterblow.mode", "Afterblow", "What happens when the fighter who was hit strikes back straight away.", [
    { value: "none", label: "Not scored", description: "The first hit counts in full." },
    {
      value: "priority",
      label: "Compared by priority",
      description: "The fighter who hit the higher priority target scores. Equal priority uses the equal priority points.",
    },
    { value: "deduct", label: "Taken off the first hit", description: "The first hit scores, less a fixed number of points." },
    { value: "full", label: "Both score", description: "Each fighter scores their own hit." },
  ]),
  higherPriorityPoints: whole(
    "afterblow.higherPriorityPoints",
    "Points for the higher priority hit",
    "Used when afterblows are compared by priority.",
    0,
    99,
  ).default(1),
  equalPriorityPoints: whole(
    "afterblow.equalPriorityPoints",
    "Points each when priority is equal",
    "Used when afterblows are compared by priority.",
    0,
    99,
  ).default(0),
  deductPoints: whole(
    "afterblow.deductPoints",
    "Points taken off the first hit",
    "Used when an afterblow is taken off the first hit.",
    0,
    99,
  ).default(1),
});

const doubles = z.strictObject({
  mode: choice("doubles.mode", "Doubles", "What happens when both fighters hit at once.", [
    { value: "none", label: "No points", description: "A double scores nothing. It is still counted." },
    {
      value: "priority",
      label: "Compared by priority",
      description: "The fighter who hit the higher priority target scores. Equal priority uses the equal priority points.",
    },
  ]),
  higherPriorityPoints: whole(
    "doubles.higherPriorityPoints",
    "Points for the higher priority hit",
    "Used when doubles are compared by priority.",
    0,
    99,
  ).default(1),
  equalPriorityPoints: whole(
    "doubles.equalPriorityPoints",
    "Points each when priority is equal",
    "Used when doubles are compared by priority.",
    0,
    99,
  ).default(0),
  limit: wholeOrOff(
    "doubles.limit",
    "Doubles limit",
    "When this many doubles have been called, both fighters lose the match.",
    1,
    99,
    "No limit",
  ).default(null),
});

const ringOut = z.strictObject({
  mode: choice("ringOut.mode", "Ring-out", "What happens when a fighter steps out of the ring.", [
    { value: "none", label: "No cost", description: "Stepping out costs nothing." },
    { value: "opponentScores", label: "Opponent scores", description: "The points are given to the opponent." },
    { value: "offenderLoses", label: "Fighter loses points", description: "The points are taken from the fighter who stepped out." },
  ]),
  points: whole("ringOut.points", "Ring-out points", "How many points a ring-out moves.", 0, 99).default(1),
});

const penaltyStep = z.strictObject({
  label: text("penalties.types[].steps[].label", "Step name", 'What this step is called, such as "Warning".', 60, true),
  points: whole("penalties.types[].steps[].points", "Points", "What this step costs. A warning costs 0.", 0, 99),
  effect: choice("penalties.types[].steps[].effect", "Effect", "Whether this step ends the match.", [
    { value: "none", label: "Points only", description: "The match carries on." },
    { value: "loseMatch", label: "Loses the match", description: "The fighter penalised loses the match at once." },
  ]).default("none"),
});

list(
  "penalties.types",
  "Penalties",
  "Each kind of penalty and what it costs. A kind that escalates has several steps. A card that always costs the same has one.",
);
list(
  "penalties.types[].steps",
  "Steps",
  "The first call uses the first step, the second call the second, and so on. Further calls repeat the last step.",
);
const penaltyType = z.strictObject({
  id: idText("penalties.types[].id", "Penalty id", "A short name the file uses for this kind of penalty."),
  label: text("penalties.types[].label", "Button text", "What the scorekeeper's button says.", 60, true),
  steps: z.array(penaltyStep).min(1).max(10),
});

const penalties = z.strictObject({
  pointsGoTo: choice("penalties.pointsGoTo", "Penalty points", "Where the points from a penalty go.", [
    { value: "opponent", label: "To the opponent", description: "The other fighter is given the points." },
    { value: "offenderLoses", label: "Off the fighter penalised", description: "The points are taken from the fighter penalised." },
  ]),
  types: z.array(penaltyType).max(10),
});

catalogue.push({
  key: "end.overtime",
  label: "Overtime",
  description: "A late stage of the match with its own way to win.",
  kind: "group",
  offLabel: "No overtime",
});
const overtime = z.strictObject({
  afterSeconds: whole(
    "end.overtime.afterSeconds",
    "Overtime starts at (seconds)",
    "Overtime begins when the clock reaches this many seconds.",
    1,
    3600,
  ),
  mode: choice("end.overtime.mode", "Overtime rule", "How a match is won in overtime.", [
    { value: "leaderNextPointWins", label: "Leader's next point wins", description: "The fighter in the lead wins on their next point." },
  ]),
});

const end = z.strictObject({
  timeLimitSeconds: wholeOrOff(
    "end.timeLimitSeconds",
    "Time limit (seconds)",
    "The match ends when the clock reaches this.",
    1,
    3600,
    "No time limit",
  ),
  pointsCap: wholeOrOff("end.pointsCap", "Points cap", "The match ends when a fighter reaches this score.", 1, 999, "No cap"),
  leadToWin: wholeOrOff(
    "end.leadToWin",
    "Winning lead",
    "The match ends when one fighter is this many points ahead.",
    1,
    999,
    "No winning lead",
  ),
  overtime: overtime.nullable().default(null),
});

// Sudden death for a match that needs a winner. An older file has none, so
// it keeps the old behaviour.
export const NO_SUDDEN_DEATH = { mode: "none", doublesLimit: null, timeLimitSeconds: null } as const;
const suddenDeath = z.strictObject({
  mode: choice(
    "suddenDeath.mode",
    "A match that needs a winner is level when time runs out",
    "Bracket matches, the bronze match and tie-break matches need a winner. Pool matches are not affected: they may end level as the setting above says.",
    [
      {
        value: "suddenDeath",
        label: "Sudden death",
        description:
          "The scorekeeper sends the match to sudden death and the first clean exchange wins: a hit with no afterblow. A double or an afterblow exchange scores nothing and the match goes on. A ring-out or a penalty point decides it too.",
      },
      {
        value: "none",
        label: "No sudden death",
        description: "The match cannot be confirmed level. The referee puts time back and the match carries on until one fighter is ahead.",
      },
    ],
  ),
  doublesLimit: wholeOrOff(
    "suddenDeath.doublesLimit",
    "Doubles allowed in sudden death",
    "When this many doubles have been called in sudden death, it stops and the referee decides the winner. The scorekeeper enters the decision.",
    1,
    99,
    "No limit",
  ).default(null),
  timeLimitSeconds: wholeOrOff(
    "suddenDeath.timeLimitSeconds",
    "Sudden death time limit (seconds)",
    "How long sudden death may run. If its time runs out with nobody winning, the referee decides the winner. With no limit the clock simply counts up.",
    1,
    3600,
    "No time limit",
  ).default(null),
});

const clock = z.strictObject({
  mode: choice("clock.mode", "Clock", "Whether the clock stops for each call.", [
    { value: "running", label: "Running", description: "The clock runs until the scorekeeper stops it." },
    {
      value: "stopped",
      label: "Stops at each halt",
      description: "The clock also stops by itself when the scorekeeper starts to enter a call.",
    },
  ]),
});

const recording = z.strictObject({
  level: choice(
    "recording.level",
    "How much the scorekeeper records",
    "How much of each hit is entered. The points awarded are the same at every level. A division can choose its own level.",
    RECORDING_WORDS.map((words) => ({ value: words.level, label: words.label, description: words.explain })),
  ),
});

const injury = z.strictObject({
  winner: choice(
    "injury.winner",
    "A fighter cannot continue",
    "Who wins when a match is stopped because a fighter cannot carry on, for example after an injury.",
    [
      { value: "refereeChooses", label: "The referee decides", description: "The scorekeeper enters the result the referee gives." },
      { value: "fighterWhoCanContinue", label: "The fighter who can continue", description: "The other fighter wins, whatever the score." },
      { value: "scoreAsItStood", label: "The score as it stood", description: "Whoever was ahead wins. Level scores are a draw." },
    ],
  ),
});

const noShow = z.strictObject({
  callSeconds: wholeOrOff(
    "noShow.callSeconds",
    "Time to appear after being called (seconds)",
    "How long the final call lasts. Tapping Not here beside a fighter starts the call, and the match can be given as a forfeit when it runs out. With no set time, the call still goes out and the scorekeeper confirms the forfeit when the referee says so.",
    10,
    3600,
    "No set time",
  ),
});

// How pools are ranked when a rule set does not say: wins, then points
// difference, then points scored, then the match between the people who are
// level, and lots if nothing separates them.
export const DEFAULT_RANKING: RankingRules = {
  criteria: ["wins", "pointsDifference", "pointsScored", "headToHead"],
  matchPoints: { win: 3, draw: 1, loss: 0 },
  average: false,
  lastResort: "lots",
};

list(
  "ranking.criteria",
  "How pools are ranked",
  "What is compared to rank a pool, in order. The first thing that differs between two fighters decides which is placed higher. The next is only used for fighters the earlier ones leave level.",
);
const ranking = z.strictObject({
  criteria: z
    .array(
      choice(
        "ranking.criteria[]",
        "Ranked by",
        "One thing to compare. Results count like this: a forfeit is a win and a loss with no points, and a match stopped by injury counts as its recorded winner decides.",
        RANKING_CRITERIA.map((item) => ({ value: item.value, label: item.label, description: item.description })),
      ),
    )
    .min(1)
    .max(RANKING_CRITERIA.length),
  matchPoints: z
    .strictObject({
      win: whole("ranking.matchPoints.win", "Match points for a win", "Used when pools are ranked by match points.", 0, 99),
      draw: whole("ranking.matchPoints.draw", "Match points for a draw", "Used when pools are ranked by match points.", 0, 99),
      loss: whole("ranking.matchPoints.loss", "Match points for a loss", "Used when pools are ranked by match points.", 0, 99),
    })
    .default(DEFAULT_RANKING.matchPoints),
  average: yesNo(
    "ranking.average",
    "Average by matches fought",
    "Divide every total by the number of matches the fighter has a result for, forfeits included. Use it when pools are not all the same size, so people in a bigger pool do not rank higher just for fighting more.",
  ).default(false),
  lastResort: choice(
    "ranking.lastResort",
    "If fighters are still level",
    "The last resort, used only when everything above leaves fighters level and their order matters. Whichever is used is written on the pool table.",
    LAST_RESORTS,
  ).default("lots"),
});

export const ruleSetSchema = z
  .strictObject({
    format: z.literal(RULESET_FORMAT),
    formatVersion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(RULESET_FORMAT_VERSION)]),
    // What kind of event the rule set is for. Only "match" (two fighters)
    // exists today. The field leaves room for judged solo events later.
    kind: z.literal("match").default("match"),
    id: idText(
      "id",
      "Rule set id",
      "A short name that stays the same across versions of this rule set, so the app can tell a new version from a new rule set.",
      60,
    ),
    version: whole("version", "Version", "Goes up by one each time the rule set is changed. Matches remember which version they were fought under.", 1, 9999),
    name: text("name", "Name", "What organisers and scorekeepers see.", 80, true),
    description: text("description", "Description", "A sentence or two about where the rules come from.", 600, false).default(""),
    notes: text("notes", "Weapon and equipment notes", "Shown on the scorekeeper page.", 600, false).default(""),
    source: text(
      "source",
      "Where it comes from",
      "Where these rules come from, or what they are modelled on, in a sentence or two. Shown on the rule set's page.",
      600,
      false,
    ).default(""),
    sourceUrl: webAddress("sourceUrl", "Link to the rules", "A web address where the original rules can be read, if there is one. Shown as a link.").default(""),
    categories: z.array(category).min(1).max(12),
    targets: z.array(target).max(40).default([]),
    modifiers: z.array(modifier).max(8).default([]),
    recording: recording.default({ level: "priority" }),
    afterblow,
    doubles,
    ringOut,
    penalties,
    end,
    tie: choice(
      "tie",
      "Level scores when time runs out",
      "What happens if the scores are level when time runs out. A match that needs a winner follows the sudden death setting below instead, when it has one.",
      [
        { value: "draw", label: "Draw", description: "The match is a draw." },
        { value: "suddenDeath", label: "Play on", description: "The match goes on until the scores differ: the next point wins." },
      ],
    ),
    suddenDeath: suddenDeath.default(NO_SUDDEN_DEATH),
    clock,
    injury: injury.default({ winner: "refereeChooses" }),
    noShow: noShow.default({ callSeconds: null }),
    ranking: ranking.default(DEFAULT_RANKING),
    minimumScore: wholeOrOff(
      "minimumScore",
      "Lowest score",
      "The lowest a score can go when points are taken away.",
      -999,
      0,
      "Scores can go below zero",
    ).default(0),
  })
  .superRefine((rules, ctx) => {
    const problem = (message: string) => ctx.addIssue({ code: "custom", message });

    const categoryIds = new Set(rules.categories.map((item) => item.id));
    for (const item of rules.targets) {
      if (!categoryIds.has(item.category)) {
        problem(`The target "${item.label}" belongs to the category "${item.category}", which this rule set does not have.`);
      }
    }
    for (const group of [rules.categories, rules.targets, rules.modifiers, rules.penalties.types]) {
      const ids = new Set<string>();
      for (const item of group) {
        if (ids.has(item.id)) problem(`The id "${item.id}" is used twice.`);
        ids.add(item.id);
      }
    }

    const { timeLimitSeconds, pointsCap, leadToWin, overtime: extraTime } = rules.end;
    if (timeLimitSeconds === null && pointsCap === null && leadToWin === null) {
      problem("A match needs at least one way to end: set a time limit, a points cap or a winning lead.");
    }
    if (extraTime && timeLimitSeconds !== null && extraTime.afterSeconds >= timeLimitSeconds) {
      problem("Overtime starts at or after the time limit, so it would never be reached. Start it earlier or remove it.");
    }

    // The most a single exchange can score.
    const bonus = rules.modifiers.reduce((sum, m) => sum + Math.max(0, m.points), 0);
    const biggestHit = Math.max(...rules.categories.map((item) => item.points + bonus));
    if (biggestHit === 0) {
      problem("No category is worth any points, so nobody could score.");
    }
    if (pointsCap !== null && pointsCap < biggestHit) {
      problem(
        `The points cap (${pointsCap}) is lower than the biggest single hit (${biggestHit}). Raise the cap or lower the hit.`,
      );
    }

    const priorities = new Set(rules.categories.filter((item) => item.afterblow).map((item) => item.priority));
    if (priorities.size === 1) {
      if (rules.afterblow.mode === "priority" && rules.afterblow.higherPriorityPoints > 0) {
        problem("Afterblows are compared by priority, but every category has the same priority. Give the categories different priorities or choose another afterblow rule.");
      }
      if (rules.doubles.mode === "priority" && rules.doubles.higherPriorityPoints > 0) {
        problem("Doubles are compared by priority, but every category has the same priority. Give the categories different priorities or choose another doubles rule.");
      }
    }
    if (rules.recording.level === "detail" && rules.targets.length === 0) {
      problem("The scorekeeper is set to record full detail, but the rule set lists no targets. Add targets or choose another level.");
    }
    const compared = new Set<string>();
    for (const criterion of rules.ranking.criteria) {
      if (compared.has(criterion)) {
        const label = RANKING_CRITERIA.find((item) => item.value === criterion)?.label ?? criterion;
        problem(`Pools are ranked by "${label}" twice. List each thing once.`);
      }
      compared.add(criterion);
    }
    if (compared.has("matchPoints")) {
      const { win, draw, loss } = rules.ranking.matchPoints;
      if (win <= loss || draw > win || draw < loss) {
        problem(`Match points must reward winning: a win (${win}) must be worth more than a loss (${loss}), with a draw (${draw}) in between.`);
      }
    }
    if (rules.tie === "suddenDeath" && timeLimitSeconds === null) {
      problem("Sudden death needs a time limit: it is what happens when time runs out with the scores level.");
    }
    if (rules.suddenDeath.mode === "suddenDeath" && timeLimitSeconds === null) {
      problem("Sudden death for a match that needs a winner starts when time runs out level, so it needs a time limit. Set one, or choose no sudden death.");
    }
  });

export type RuleSet = z.infer<typeof ruleSetSchema>;
export type RuleSetTarget = RuleSet["targets"][number];
export type RuleSetCategory = RuleSet["categories"][number];
export type RecordingLevel = RuleSet["recording"]["level"];
export const RECORDING_LEVELS = ["points", "priority", "detail"] as const;
export type RuleSetPenaltyType = RuleSet["penalties"]["types"][number];

// Every setting a rule set has, with its label, description and allowed
// values. Meant for building a settings form or a printed rule sheet.
export function listRuleSetSettings(): SettingInfo[] {
  return catalogue.map((info) => ({ ...info, options: info.options?.map((o) => ({ ...o })) }));
}

export function settingLabel(key: string): string | null {
  return catalogue.find((info) => info.key === key)?.label ?? null;
}

export type RuleSetParseResult =
  | { ok: true; ruleSet: RuleSet }
  | { ok: false; problems: string[] };

// Checks anything (usually the contents of an uploaded file, or a rule set
// about to be saved) and returns either a usable rule set or a list of
// problems in plain words.
export function parseRuleSet(input: unknown): RuleSetParseResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, problems: ["This is not a rule set file."] };
  }
  const raw = input as Record<string, unknown>;
  if (raw.format !== RULESET_FORMAT) {
    return { ok: false, problems: ["This is not a rule set file made for this app."] };
  }
  if (typeof raw.formatVersion === "number" && raw.formatVersion > RULESET_FORMAT_VERSION) {
    return {
      ok: false,
      problems: [
        `This rule set was saved by a newer version of the app (file format ${raw.formatVersion}). Update the app, then import it again.`,
      ],
    };
  }
  const parsed = ruleSetSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.slice(0, 12).map((issue) => {
        if (issue.path.length === 0) return issue.message;
        const key = issue.path
          .map((part) => (typeof part === "number" ? "[]" : `.${String(part)}`))
          .join("")
          .replace(/^\./, "")
          .replace(/\.\[\]/g, "[]");
        const where = issue.path.map((part) => (typeof part === "number" ? `#${part + 1}` : String(part))).join(" > ");
        const name = settingLabel(key);
        return `${name ? `${name} (${where})` : where}: ${issue.message}`;
      }),
    };
  }
  return { ok: true, ruleSet: parsed.data };
}
