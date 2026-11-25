// The desk's "Next step" guide: the event from start to finish as a list of
// steps, worked out from the desk's data, with the one next thing to do.
//
//   Before the day     event, divisions, fighters, rings, the website link
//                      (optional), a rehearsal on every ring
//   At the door        ring screens, overview screens (optional), check-in,
//                      gear at the door
//   Running the        per division: pools drawn, pool matches on the rings,
//   divisions          the gear check round at the ring, pools finished, who
//                      advances, the bracket finished, marked final
//   The end            results downloaded, a backup downloaded
//
// Everything that can be known from the data is worked out from it. The
// organiser ticks only what cannot be known (that the divisions' settings
// and the number of rings are right, a rehearsal held some other way), and
// can skip the optional steps. Ticks and skips are kept on the event (see
// GuideState), so every desk sees the same guide.
//
// No server-only imports: used by pages in the browser as well.
import type { DeskData } from "./server/desk";

export interface GuideState {
  // Steps the organiser ticked as done, or skipped, by step id.
  ticked: string[];
  skipped: string[];
  // When each division's results were last downloaded, and a backup, on
  // the server's clock.
  results: Record<string, number>;
  backupAt: number | null;
}

export const EMPTY_GUIDE: GuideState = { ticked: [], skipped: [], results: {}, backupAt: null };

// Reads the stored text. Anything it cannot read is an empty guide.
export function readGuideState(text: string | null | undefined): GuideState {
  if (!text) return { ...EMPTY_GUIDE, ticked: [], skipped: [], results: {} };
  try {
    const value = JSON.parse(text) as Partial<GuideState>;
    const strings = (list: unknown) => (Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []);
    const results: Record<string, number> = {};
    if (value.results && typeof value.results === "object") {
      for (const [key, at] of Object.entries(value.results)) if (typeof at === "number") results[key] = at;
    }
    return { ticked: strings(value.ticked), skipped: strings(value.skipped), results, backupAt: typeof value.backupAt === "number" ? value.backupAt : null };
  } catch {
    return { ...EMPTY_GUIDE, ticked: [], skipped: [], results: {} };
  }
}

export type GuideChange = "tick" | "skip" | "undo";

// The state after the organiser ticks, skips or takes back one step.
export function changeGuide(state: GuideState, stepId: string, change: GuideChange): GuideState {
  const without = (list: string[]) => list.filter((item) => item !== stepId);
  if (change === "undo") return { ...state, ticked: without(state.ticked), skipped: without(state.skipped) };
  if (change === "tick") return { ...state, ticked: [...without(state.ticked), stepId], skipped: without(state.skipped) };
  return { ...state, skipped: [...without(state.skipped), stepId], ticked: without(state.ticked) };
}

export type GuideStage = "before" | "door" | "divisions" | "end";

export const GUIDE_STAGES: { id: GuideStage; label: string }[] = [
  { id: "before", label: "Before the day" },
  { id: "door", label: "At the door" },
  { id: "divisions", label: "Running the divisions" },
  { id: "end", label: "The end" },
];

export interface GuideStep {
  id: string;
  stage: GuideStage;
  // The division a step of "Running the divisions" belongs to.
  division?: { id: string; name: string };
  label: string;
  // What to do, in one line, while it is still to do.
  todo: string;
  // How far it has got, in a few words.
  detail: string;
  state: "done" | "todo" | "skipped";
  // How the state was known: worked out from the data, or ticked by the
  // organiser.
  ticked: boolean;
  // Optional steps can be skipped.
  optional: boolean;
  // When the guide cannot know, the words on the button that ticks it.
  tick: string | null;
  // The page that deals with it, and the words on its button.
  href: string;
  action: string;
}

const count = (value: number, one: string, many = `${one}s`) => `${value} ${value === 1 ? one : many}`;

function listNumbers(numbers: number[]): string {
  if (numbers.length <= 1) return numbers.join("");
  return `${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

// Every step of the event, in order.
export function guideSteps(data: DeskData): GuideStep[] {
  const state = data.guide;
  const steps: GuideStep[] = [];
  const add = (step: Omit<GuideStep, "state" | "ticked" | "optional" | "tick"> & { done: boolean; optional?: boolean; tick?: string | null }) => {
    const { done, optional = false, tick = null, ...rest } = step;
    const ticked = !done && tick !== null && state.ticked.includes(step.id);
    const skipped = !done && !ticked && optional && state.skipped.includes(step.id);
    steps.push({ ...rest, optional, tick, ticked, state: done || ticked ? "done" : skipped ? "skipped" : "todo" });
  };

  const divisions = data.divisions;
  const anyStarted = divisions.some((division) => division.run.started);
  const withPeople = divisions.filter((division) => division.checkIn.entered > 0);
  const allStarted = withPeople.length > 0 && withPeople.every((division) => division.run.started);
  const ringCount = data.tournament.ringCount;
  const screenRings = data.rings.filter((ring) => ring.status.screens > 0).map((ring) => ring.number);

  // Before the day.
  add({
    id: "event",
    stage: "before",
    label: "Event set up",
    todo: "",
    detail: data.tournament.name,
    done: true,
    href: "/desk/settings",
    action: "Open Settings",
  });
  add({
    id: "divisions",
    stage: "before",
    label: "Divisions set up",
    todo: "Add each division and choose its rule set, its format and how gear is checked, on the division's own page. Then tick it here.",
    detail: divisions.length === 0 ? "No divisions yet" : `${count(divisions.length, "division")}: ${divisions.map((division) => division.name).join(", ")}`,
    done: divisions.length > 0 && anyStarted,
    tick: divisions.length > 0 ? "Their settings are right" : null,
    href: "/desk/divisions",
    action: "Open Divisions",
  });
  const thin = divisions.filter((division) => division.checkIn.entered < 2);
  add({
    id: "fighters",
    stage: "before",
    label: "Fighters added",
    todo: "Add the people in each division, one by one or from a spreadsheet.",
    detail:
      divisions.length === 0
        ? "No divisions yet"
        : thin.length === 0
          ? `${count(data.fighters.filter((fighter) => fighter.divisions.length > 0).length, "person", "people")} entered`
          : `${thin.map((division) => division.name).join(", ")} ${thin.length === 1 ? "has" : "have"} fewer than two people`,
    done: divisions.length > 0 && thin.length === 0,
    href: "/desk/fighters",
    action: "Open Fighters",
  });
  add({
    id: "rings",
    stage: "before",
    label: "Rings set",
    todo: "Set how many rings the event has. Then tick it here.",
    detail: count(ringCount, "ring"),
    done: screenRings.length > 0 || anyStarted,
    tick: "That is the right number",
    href: "/desk/rings",
    action: "Open Rings and screens",
  });
  add({
    id: "website",
    stage: "before",
    label: "Website link",
    todo: "If a club website sends entrants and shows results, set up the link and test it. Skip this if not.",
    detail: data.websiteLinked ? "Set up" : "Not set up",
    done: data.websiteLinked,
    optional: true,
    href: "/desk/settings?tab=website",
    action: "Open the website link",
  });
  const rehearsed = data.rehearsal.ringsWithResult.filter((number) => number <= ringCount);
  const notRehearsed = Array.from({ length: ringCount }, (_, index) => index + 1).filter((number) => !rehearsed.includes(number));
  add({
    id: "rehearsal",
    stage: "before",
    label: "Rehearsal",
    todo: `Score a test match on every ring, with its scorekeeper and scoreboard where they will be on the day.${notRehearsed.length > 0 ? ` Still to do: ${notRehearsed.length === 1 ? "ring" : "rings"} ${listNumbers(notRehearsed)}.` : ""}`,
    detail: notRehearsed.length > 0 && anyStarted ? "The divisions have started" : `A match scored on ${rehearsed.length} of ${count(ringCount, "ring")}`,
    done: notRehearsed.length === 0 || anyStarted,
    tick: "We rehearsed",
    href: "/desk/rings",
    action: "Open Rings and screens",
  });

  // At the door.
  const missingScreens = Array.from({ length: ringCount }, (_, index) => index + 1).filter((number) => !screenRings.includes(number));
  add({
    id: "ringScreens",
    stage: "door",
    label: "Ring screens joined",
    todo: `Open the start-up address on each ring's scorekeeper screen and enter the event code.${missingScreens.length > 0 ? ` Still to join: ${missingScreens.length === 1 ? "ring" : "rings"} ${listNumbers(missingScreens)}.` : ""}`,
    detail: `${screenRings.length} of ${ringCount}`,
    done: missingScreens.length === 0,
    href: "/desk/rings",
    action: "Open Rings and screens",
  });
  const overviews = data.devices.filter((device) => device.role === "overview").length;
  add({
    id: "overviewScreens",
    stage: "door",
    label: "Overview screens joined",
    todo: "Open the overview screen on a TV away from the rings. Skip this if there is none.",
    detail: overviews === 0 ? "None yet" : count(overviews, "overview screen"),
    done: overviews > 0,
    optional: true,
    href: "/desk/rings",
    action: "Open Rings and screens",
  });
  const entered = data.fighters.filter((fighter) => fighter.divisions.length > 0);
  const arrived = entered.filter((fighter) => fighter.checkedIn).length;
  add({
    id: "checkIn",
    stage: "door",
    label: "People checked in",
    todo: "Check people in at the door as they arrive.",
    detail: `${arrived} of ${entered.length}`,
    done: (entered.length > 0 && arrived >= entered.length) || allStarted,
    href: "/desk/check-in?show=notCheckedIn",
    action: "Open Check-in",
  });
  const atTheDoor = divisions.filter((division) => division.gearAtRing === "none");
  const gearLeft = atTheDoor.reduce((sum, division) => sum + Math.max(0, division.checkIn.checkedIn - division.checkIn.gearPassed), 0);
  add({
    id: "gear",
    stage: "door",
    label: "Gear checked",
    todo: "Check each person's gear for each division they are in, at the gear table.",
    detail: atTheDoor.length === 0 ? "Every division checks gear at the ring" : gearLeft === 0 ? "All checked so far" : `${count(gearLeft, "check")} to do`,
    done: atTheDoor.length === 0 || (arrived > 0 && gearLeft === 0) || allStarted,
    href: "/desk/check-in?show=gearToCheck",
    action: "Open Check-in",
  });

  // Running the divisions.
  for (const division of withPeople) {
    const run = division.run;
    const page = `/desk/division/${division.id}`;
    const own = { stage: "divisions" as const, division: { id: division.id, name: division.name } };
    if (run.pooled) {
      add({ ...own, id: `${division.id}:draw`, label: "Pools drawn", todo: "Draw the pools, look at the draw, and accept it.", detail: run.poolsDrawn ? "Drawn" : "Not drawn yet", done: run.poolsDrawn, href: `${page}#pools`, action: "Open the division" });
      add({ ...own, id: `${division.id}:poolMatches`, label: "Pool matches on the rings", todo: "Check each pool's ring, then put the pool matches on the rings.", detail: run.poolMatchesMade ? "On the rings" : "Not yet", done: run.poolMatchesMade, href: `${page}#pools`, action: "Open the division" });
    } else {
      add({ ...own, id: `${division.id}:draw`, label: "Seeding confirmed and bracket made", todo: "Check the seeding, choose the bracket's rings, and confirm it.", detail: run.advanced ? "Made" : "Not yet", done: run.advanced, href: `${page}#bracket`, action: "Open the division" });
    }
    if (division.gearAtRing !== "none") {
      const onRings = run.pooled ? run.poolMatchesMade : run.advanced;
      add({
        ...own,
        id: `${division.id}:gearRound`,
        label: "Gear check round at the ring",
        todo: "Each ring's scorekeeper checks everyone's gear in the gear check list before their first match. A match starts as soon as both fighters are checked.",
        detail: !onRings ? "Starts when the matches are on the rings" : run.gearToCheck === 0 ? "Everyone due to fight is checked" : `${count(run.gearToCheck, "person", "people")} still to check`,
        done: onRings && run.gearToCheck === 0,
        href: "/desk/matches",
        action: "Open Matches",
      });
    }
    if (run.pooled) {
      add({ ...own, id: `${division.id}:poolsDone`, label: "Pools finished", todo: "The pool matches are fought at the rings. The tables follow as results are confirmed.", detail: run.poolsComplete ? "Every pool match has a result" : run.poolMatchesMade ? `${division.stageFinished} of ${count(division.stageMatches, "match", "matches")} finished` : "Not started", done: run.poolsComplete, href: `/desk/brackets?division=${division.id}`, action: "Open Pools and brackets" });
      if (run.bracketed) {
        add({ ...own, id: `${division.id}:advance`, label: "Who advances confirmed", todo: "Check who advances and how the cut was made, settle any ties, then confirm to make the bracket.", detail: run.advanced ? "Bracket made" : "Not yet", done: run.advanced, href: `${page}#advance`, action: "Open the division" });
      }
    }
    add({
      ...own,
      id: `${division.id}:finished`,
      label: run.bracketed ? "Bracket finished" : "Placings ready",
      todo: run.bracketed ? "The bracket is fought at the rings. Winners move on by themselves." : "The last pool results are confirmed at the rings.",
      detail: run.complete ? "Placings ready" : "Still being fought",
      done: run.complete,
      href: `/desk/brackets?division=${division.id}`,
      action: "Open Pools and brackets",
    });
    add({ ...own, id: `${division.id}:final`, label: "Marked final", todo: "Check the placings, then mark the division final.", detail: run.final ? "Final" : "Provisional", done: run.final, href: `${page}#results`, action: "Open the division" });
  }

  // The end.
  const finals = withPeople.filter((division) => division.run.final);
  const notDownloaded = finals.filter((division) => (state.results[division.id] ?? 0) < (division.run.finalAt ?? 0));
  const allFinal = withPeople.length > 0 && finals.length === withPeople.length;
  add({
    id: "results",
    stage: "end",
    label: "Results downloaded",
    todo: "Download each division's results file once it is marked final, to keep and to share.",
    detail: finals.length === 0 ? "No division is final yet" : `${finals.length - notDownloaded.length} of ${count(finals.length, "final division")}`,
    done: allFinal && notDownloaded.length === 0,
    href: notDownloaded[0] ? `/desk/division/${notDownloaded[0].id}#results` : "/desk/divisions",
    action: notDownloaded[0] ? `Open ${notDownloaded[0].name}` : "Open Divisions",
  });
  const lastFinal = Math.max(0, ...finals.map((division) => division.run.finalAt ?? 0));
  add({
    id: "backup",
    stage: "end",
    label: "Backup downloaded",
    todo: "Download a backup copy of the data file to a USB stick.",
    detail: state.backupAt === null ? "None yet" : "Downloaded",
    done: allFinal && state.backupAt !== null && state.backupAt >= lastFinal,
    href: "/desk/settings?tab=backup",
    action: "Open Backup",
  });
  return steps;
}

// The one next thing to do: the first step still to do. Null when every
// step is done or skipped.
export function nextGuideStep(steps: readonly GuideStep[]): GuideStep | null {
  return steps.find((step) => step.state === "todo") ?? null;
}
