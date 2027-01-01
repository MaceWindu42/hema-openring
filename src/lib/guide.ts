// The desk's "Next step" guide: the event from start to finish as a list of
// steps, worked out from the desk's data, with the one next thing to do.
//
//   Before the day     event, the rules (optional), divisions, fighters, the
//                      number of rings, the rings set up, a rehearsal on
//                      every ring, the website link (optional)
//   At the door        overview screens (optional), check-in, gear at the
//                      door
//   Running the        per division: pools drawn, pool matches on the rings,
//   divisions          the gear check round at the ring, pools finished, who
//                      advances, the bracket finished, marked final
//   The end            results downloaded, a backup downloaded, and once
//                      every division is final, a report to the
//                      developers (optional)
//
// On an event of several days, "Before the day" and "The end" cover the
// whole event, while "At the door" and "Running the divisions" are for one
// day: the running day unless another is asked for. guideDayLines says in
// a line how far each other day has got.
//
// Everything that can be known from the data is worked out from it. The
// organiser ticks only what cannot be known (that the empty starter
// division is the one to use, that the number of rings is right, a
// rehearsal held some other way), and
// can skip the optional steps. Ticks and skips are kept on the event (see
// GuideState), so every desk sees the same guide.
//
// Each step checks what it needs first. A step that cannot be done yet
// says why and points at what fixes it ("Only 1 person is entered. A pool
// needs at least 2."), rather than sending the organiser to a page where
// the button cannot work. Once any division is under way, the running
// divisions come first: an optional setup step left undone never outranks
// them (see nextGuideStep and optionalLeft).
//
// No server-only imports: used by pages in the browser as well.
import { drawBlocked, type DivisionFacts } from "./division-steps";
import { isRoundRobin } from "./tournament/formats";
import type { DeskData } from "./server/desk";

export interface GuideState {
  // Steps the organiser ticked as done, or skipped, by step id.
  ticked: string[];
  skipped: string[];
  // When each division's results were last downloaded, and a backup, on
  // the server's clock.
  results: Record<string, number>;
  backupAt: number | null;
  // When the organiser last downloaded the event report for the
  // developers, or opened it on GitHub (Settings, Send a report).
  reportAt: number | null;
  // The rings that finished their rehearsal match before the rehearsal
  // division was removed, so the Rehearsal step stays done once its matches
  // are gone (see src/lib/server/rehearsal.ts).
  rehearsedRings: number[];
}

export const EMPTY_GUIDE: GuideState = { ticked: [], skipped: [], results: {}, backupAt: null, reportAt: null, rehearsedRings: [] };

// Reads the stored text. Anything it cannot read is an empty guide.
export function readGuideState(text: string | null | undefined): GuideState {
  if (!text) return { ...EMPTY_GUIDE, ticked: [], skipped: [], results: {}, rehearsedRings: [] };
  try {
    const value = JSON.parse(text) as Partial<GuideState>;
    const strings = (list: unknown) => (Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []);
    const results: Record<string, number> = {};
    if (value.results && typeof value.results === "object") {
      for (const [key, at] of Object.entries(value.results)) if (typeof at === "number") results[key] = at;
    }
    return {
      ticked: strings(value.ticked),
      skipped: strings(value.skipped),
      results,
      backupAt: typeof value.backupAt === "number" ? value.backupAt : null,
      reportAt: typeof value.reportAt === "number" ? value.reportAt : null,
      rehearsedRings: Array.isArray(value.rehearsedRings) ? value.rehearsedRings.filter((item): item is number => Number.isInteger(item)) : [],
    };
  } catch {
    return { ...EMPTY_GUIDE, ticked: [], skipped: [], results: {}, rehearsedRings: [] };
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
  // Set while it cannot be done yet: why, and the page that fixes it with
  // the words for its button.
  blocked: { reason: string; href: string; action: string } | null;
  // The Rehearsal step only: whether the rehearsal division can be made
  // from the card, and the one there is (to remove it), with the rings
  // whose rehearsal match is being fought now.
  rehearsal?: { canMake: boolean; division: { id: string; name: string } | null; onNow: number[] };
}

// What drawBlocked needs, from the desk's data for one division.
export function deskDivisionFacts(division: DeskData["divisions"][number]): DivisionFacts {
  const run = division.run;
  return {
    id: division.id,
    format: run.format,
    entered: division.checkIn.entered,
    drawNeedsCheckIn: run.drawNeedsCheckIn,
    gearAtDoor: division.gearAtRing === "none",
    ready: run.ready,
    notCheckedIn: run.notCheckedIn,
    gearToPass: run.gearToPass,
    poolsDrawn: run.poolsDrawn,
    poolMatchesMade: run.poolMatchesMade,
    poolsComplete: run.poolsComplete,
    tieBreaksOpen: 0,
    advanced: run.advanced,
    complete: run.complete,
    final: run.final,
    poolDone: division.stageFinished,
    poolTotal: division.stageMatches,
  };
}

const blockOf = (facts: DivisionFacts): GuideStep["blocked"] => {
  const blocked = drawBlocked(facts);
  return blocked ? { reason: blocked.reason, href: blocked.fix.href, action: blocked.fix.label } : null;
};

const count = (value: number, one: string, many = `${one}s`) => `${value} ${value === 1 ? one : many}`;

function listNumbers(numbers: number[]): string {
  if (numbers.length <= 1) return numbers.join("");
  return `${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

// Every step of the event, in order, with the day's own steps for "dayId"
// (the running day when left out).
export function guideSteps(data: DeskData, dayId: string = data.days.currentId): GuideStep[] {
  const state = data.guide;
  const multi = data.days.list.length > 1;
  const day = data.days.list.find((item) => item.id === dayId) ?? data.days.list[0];
  const steps: GuideStep[] = [];
  const add = (step: Omit<GuideStep, "state" | "ticked" | "optional" | "tick" | "blocked"> & { done: boolean; optional?: boolean; tick?: string | null; blocked?: GuideStep["blocked"] }) => {
    const { done, optional = false, tick = null, blocked = null, ...rest } = step;
    const ticked = !done && tick !== null && state.ticked.includes(step.id);
    const skipped = !done && !ticked && optional && state.skipped.includes(step.id);
    const shown = done || ticked ? "done" : skipped ? "skipped" : "todo";
    steps.push({ ...rest, optional, tick, ticked, state: shown, blocked: shown === "todo" ? blocked : null });
  };

  const divisions = data.divisions;
  const anyStarted = divisions.some((division) => division.run.started);
  const everyWithPeople = divisions.filter((division) => division.checkIn.entered > 0);
  // The day's own divisions: those with their pools (or their whole
  // bracket) or their bracket on it.
  const today = divisions.filter((division) => !multi || division.dayId === day.id || division.bracketDayId === day.id);
  const withPeople = today.filter((division) => division.checkIn.entered > 0);
  const poolsToday = (division: (typeof divisions)[number]) => !multi || division.dayId === day.id;
  const bracketToday = (division: (typeof divisions)[number]) => !multi || division.bracketDayId === day.id;
  // Started that day: the pools drawn on the pools' day, the bracket made
  // on the bracket's own day.
  const startedToday = (division: (typeof divisions)[number]) => (poolsToday(division) ? division.run.started : division.run.advanced);
  const allStarted = withPeople.length > 0 && withPeople.every(startedToday);
  const ringCount = data.tournament.ringCount;
  const dayRings = multi ? day.rings : Array.from({ length: ringCount }, (_, index) => index + 1);
  const screenRings = data.rings.filter((ring) => ring.status.screens > 0).map((ring) => ring.number);

  // Before the day.
  add({
    id: "event",
    stage: "before",
    label: "Set up the event",
    todo: "",
    detail: data.tournament.name,
    done: true,
    href: "/desk/settings",
    action: "Open Settings",
  });
  // The empty division a new event starts with is not yet a division of the
  // organiser's own: they add one, or say they will use it. An event that
  // ticked this step before keeps its tick.
  const real = divisions.filter((division) => !division.placeholder);
  const divisionsDone = real.length > 0 || anyStarted;
  const starter = real.length === 0 ? divisions.find((division) => division.placeholder) : undefined;
  const ownRules = data.ruleSets.some((ruleSet) => !ruleSet.builtIn);
  add({
    id: "rules",
    stage: "before",
    label: "Choose or make your rules",
    todo: "Rules say what each hit scores and when a match ends. The app comes with some ready made. Look at them, or make your own. Skip this to use them as they are.",
    detail: ownRules ? "You have a rule set of your own" : divisionsDone ? "Chosen with your divisions" : "The ready made rules so far",
    // Using the starter division settles the rules too: it has a rule set.
    done: ownRules || divisionsDone || state.ticked.includes("divisions"),
    optional: true,
    href: "/desk/settings?tab=rules",
    action: "Look at the rules",
  });
  add({
    id: "divisions",
    stage: "before",
    label: "Add your divisions",
    todo: starter
      ? `A division is one competition, such as "Women's longsword". Add yours. If you only need one, you can use the empty one called "${starter.name}".`
      : `A division is one competition, such as "Women's longsword". Add each one you are running.`,
    detail:
      divisions.length === 0
        ? "No divisions yet"
        : starter
          ? state.ticked.includes("divisions")
            ? `Using the starter division, "${starter.name}"`
            : `Only the empty starter division, "${starter.name}", so far`
          : `${count(real.length, "division")}: ${real.map((division) => division.name).join(", ")}`,
    done: divisionsDone,
    tick: starter ? "Use the starter division" : null,
    href: real.length === 0 ? "/desk/divisions/new" : "/desk/divisions",
    action: real.length === 0 ? "Add a division" : "Open Divisions",
  });
  // The empty "Open" division a new event starts with does not hold the
  // step up once there is another division: it is only a starting point.
  const others = divisions.filter((division) => !division.placeholder);
  const thin = divisions.filter((division) => division.checkIn.entered < 2 && !(division.placeholder && others.length > 0));
  add({
    id: "fighters",
    stage: "before",
    label: "Add the fighters",
    todo: "Enter who fights in each division, one by one or from a spreadsheet. Each division needs at least two.",
    detail:
      divisions.length === 0
        ? "No divisions yet"
        : thin.length === 0
          ? `${count(data.fighters.filter((fighter) => fighter.divisions.length > 0).length, "person", "people")} entered`
          : `${thin.map((division) => division.name).join(", ")} ${thin.length === 1 ? "has" : "have"} fewer than two people`,
    done: divisions.length > 0 && thin.length === 0,
    href: thin.length > 0 ? `/desk/division/${thin[0].id}#now` : "/desk/fighters",
    action: thin.length > 0 ? `Add people to ${thin[0].name}` : "Open Fighters",
    blocked: divisions.length === 0 ? { reason: "There is no division to enter people in yet.", href: "/desk/divisions/new", action: "Add a division" } : null,
  });
  if (multi) {
    const empty = data.days.list.filter((item) => item.divisions === 0);
    add({
      id: "days",
      stage: "before",
      label: "Put each division on its day",
      todo: "Put each division on its day, with its planned start, on Divisions. Then tick it here.",
      detail: empty.length === 0 ? data.days.list.map((item) => `${item.name}: ${count(item.divisions, "division")}`).join(", ") : `Nothing on ${empty.map((item) => item.name).join(" or ")} yet`,
      done: empty.length === 0 && anyStarted,
      tick: "Each division is on the right day",
      href: "/desk/divisions",
      action: "Open Divisions",
    });
  }
  add({
    id: "rings",
    stage: "before",
    label: "Set the number of rings",
    todo: "A ring is one fighting area. Say how many you have, then tick it here.",
    detail: count(ringCount, "ring"),
    done: screenRings.length > 0 || anyStarted,
    tick: "That is the right number",
    href: "/desk/rings/setup",
    action: "Set up the rings",
  });
  const missingScreens = dayRings.filter((number) => !screenRings.includes(number));
  add({
    id: "ringScreens",
    stage: "before",
    label: "Set up the rings",
    todo: `Each ring needs a screen for its scorekeeper. The ring set-up page talks you through it.${missingScreens.length > 0 ? ` Still to join: ${missingScreens.length === 1 ? "ring" : "rings"} ${listNumbers(missingScreens)}.` : ""}`,
    detail: `${dayRings.length - missingScreens.length} of ${count(dayRings.length, "ring")} with a screen`,
    done: missingScreens.length === 0,
    href: "/desk/rings/setup",
    action: "Set up the rings",
  });
  // A confirmed result on a ring counts, in the rehearsal division or (as
  // events did before it existed) in any other, and so do the rings that
  // finished their rehearsal match before the rehearsal was removed.
  const rehearsal = data.rehearsal;
  const rehearsed = [...new Set([...rehearsal.ringsWithResult, ...state.rehearsedRings])].filter((number) => number <= ringCount).sort((a, b) => a - b);
  const notRehearsed = Array.from({ length: ringCount }, (_, index) => index + 1).filter((number) => !rehearsed.includes(number));
  const stillToDo = notRehearsed.length > 0 ? ` Still to do: ${notRehearsed.length === 1 ? "ring" : "rings"} ${listNumbers(notRehearsed)}.` : "";
  add({
    id: "rehearsal",
    stage: "before",
    label: "Practise with a rehearsal",
    todo: rehearsal.division
      ? `Score the practice match waiting on each ring, with its scorekeeper and scoreboard where they will be on the day. Nobody else sees it.${stillToDo} Remove the rehearsal once every ring is done.`
      : `Score a practice match on every ring, with its scorekeeper and scoreboard where they will be on the day. Make a rehearsal division to put one on each ring, with made-up fighters and hidden from the public.${stillToDo}`,
    detail: notRehearsed.length > 0 && anyStarted ? "The divisions have started" : `A match scored on ${rehearsed.length} of ${count(ringCount, "ring")}${rehearsal.division ? ", rehearsal division ready" : ""}`,
    done: notRehearsed.length === 0 || anyStarted,
    tick: "We rehearsed",
    href: rehearsal.division ? `/desk/division/${rehearsal.division.id}` : "/desk/rings/setup",
    action: rehearsal.division ? "Open the rehearsal" : "Set up the rings",
    rehearsal: { canMake: !rehearsal.division && !anyStarted, division: rehearsal.division ? { id: rehearsal.division.id, name: rehearsal.division.name } : null, onNow: rehearsal.division?.onNow ?? [] },
  });

  add({
    id: "website",
    stage: "before",
    label: "Link your club website",
    todo: "If a club website sends entrants and shows results, set up the link and test it. Skip this if not.",
    detail: data.websiteLinked ? "Set up" : "Not set up",
    done: data.websiteLinked,
    optional: true,
    href: "/desk/settings?tab=website",
    action: "Open the website link",
  });

  // At the door.
  const overviews = data.devices.filter((device) => device.role === "overview").length;
  add({
    id: "overviewScreens",
    stage: "door",
    label: "Put up an overview screen",
    todo: "Open the overview screen on a TV away from the rings. Skip this if there is none.",
    detail: overviews === 0 ? "None yet" : count(overviews, "overview screen"),
    done: overviews > 0,
    optional: true,
    href: "/desk/rings",
    action: "Open Rings and screens",
  });
  const entered = data.fighters.filter((fighter) => fighter.divisions.length > 0 && (!multi || fighter.dayIds.includes(day.id)));
  const arrived = entered.filter((fighter) => (multi ? fighter.checkedInDays.includes(day.id) : fighter.checkedIn)).length;
  const dayLink = multi ? `&day=${day.id}` : "";
  add({
    id: "checkIn",
    stage: "door",
    label: "Check people in",
    todo: multi ? `Check people in at the door as they arrive. Everyone fighting on ${day.name} checks in that day.` : "Check people in at the door as they arrive.",
    detail: `${arrived} of ${entered.length} checked in`,
    done: (entered.length > 0 && arrived >= entered.length) || allStarted,
    href: `/desk/check-in?show=notCheckedIn${dayLink}`,
    action: "Open Check-in",
    blocked: entered.length === 0 ? { reason: multi ? `Nobody is entered in a division on ${day.name} yet.` : "Nobody is entered in a division yet.", href: "/desk/fighters", action: "Open Fighters" } : null,
  });
  const atTheDoor = today.filter((division) => division.gearAtRing === "none");
  const onDay = (division: (typeof divisions)[number]) => (multi ? (division.checkInDays[day.id] ?? division.checkIn) : division.checkIn);
  const gearLeft = atTheDoor.reduce((sum, division) => sum + Math.max(0, onDay(division).checkedIn - onDay(division).gearPassed), 0);
  add({
    id: "gear",
    stage: "door",
    label: "Check their gear",
    todo: "Check each person's gear for each division they are in, at the gear table.",
    detail: atTheDoor.length === 0 ? "Every division checks gear at the ring" : gearLeft === 0 ? "All checked so far" : `${count(gearLeft, "check")} to do`,
    done: atTheDoor.length === 0 || (arrived > 0 && gearLeft === 0) || allStarted,
    href: `/desk/check-in?show=gearToCheck${dayLink}`,
    action: "Open Check-in",
    blocked: arrived === 0 ? { reason: "Nobody is checked in yet. Gear is checked once a person has checked in.", href: `/desk/check-in?show=notCheckedIn${dayLink}`, action: "Open Check-in" } : null,
  });

  // Running the divisions: the parts fought on the day.
  for (const division of withPeople) {
    const pools = poolsToday(division);
    const bracket = bracketToday(division);
    const run = division.run;
    // The same step names as the division's own page (division-steps.ts).
    const oneBig = isRoundRobin(deskDivisionFacts(division).format);
    const page = `/desk/division/${division.id}`;
    const own = { stage: "divisions" as const, division: { id: division.id, name: division.name } };
    if (run.pooled && pools) {
      add({ ...own, id: `${division.id}:draw`, label: oneBig ? "Make the draw" : "Make the pools", todo: oneBig ? "Look at the draw, then use it." : "Pick how to split people into pools, look at them, then use them.", detail: run.poolsDrawn ? "Drawn" : "Not drawn yet", done: run.poolsDrawn, href: `${page}#now`, action: "Open the division", blocked: blockOf(deskDivisionFacts(division)) });
      add({ ...own, id: `${division.id}:poolMatches`, label: oneBig ? "Put the matches on a ring" : "Put the pools on rings", todo: oneBig ? "Check which ring, then put the matches on it." : "Check which ring each pool is on, then put the pool matches on the rings.", detail: run.poolMatchesMade ? "On the rings" : "Not yet", done: run.poolMatchesMade, href: `${page}#now`, action: "Open the division" });
    } else if (!run.pooled) {
      add({ ...own, id: `${division.id}:draw`, label: "Confirm the seeding", todo: "Check the seeding, choose the bracket's rings, and confirm it.", detail: run.advanced ? "Made" : "Not yet", done: run.advanced, href: `${page}#now`, action: "Open the division", blocked: blockOf(deskDivisionFacts(division)) });
    }
    if (division.gearAtRing !== "none" && pools) {
      const onRings = run.pooled ? run.poolMatchesMade : run.advanced;
      add({
        ...own,
        id: `${division.id}:gearRound`,
        label: "Check gear at the ring",
        todo: "Each ring's scorekeeper checks everyone's gear in the gear check list before their first match. A match starts as soon as both fighters are checked.",
        detail: !onRings ? "Starts when the matches are on the rings" : run.gearToCheck === 0 ? "Everyone due to fight is checked" : `${count(run.gearToCheck, "person", "people")} still to check`,
        done: onRings && run.gearToCheck === 0,
        href: "/desk/matches",
        action: "Open Matches",
      });
    }
    if (run.pooled && pools) {
      add({ ...own, id: `${division.id}:poolsDone`, label: oneBig ? "Fight the matches" : "Fight the pool matches", todo: "The pool matches are fought at the rings. The tables follow as results are confirmed.", detail: run.poolsComplete ? "Every pool match has a result" : run.poolMatchesMade ? `${division.stageFinished} of ${count(division.stageMatches, "match", "matches")} finished` : "Not started", done: run.poolsComplete, href: `/desk/brackets?division=${division.id}`, action: "Open Pools and brackets" });
    }
    if (run.pooled && run.bracketed && bracket) {
      add({ ...own, id: `${division.id}:advance`, label: "Confirm who goes through", todo: "Check who advances and how the cut was made, settle any ties, then confirm to make the bracket.", detail: run.advanced ? "Bracket made" : "Not yet", done: run.advanced, href: `${page}#now`, action: "Open the division" });
    }
    if (run.pooled && run.finalPool && bracket) {
      add({ ...own, id: `${division.id}:advance`, label: "Confirm who goes to the final pool", todo: "Check who goes through and how the cut was made, settle any tie across the cut, then confirm to draw the final pool.", detail: run.advanced ? "Final pool drawn" : "Not yet", done: run.advanced, href: `${page}#now`, action: "Open the division" });
    }
    if (!bracket) continue;
    add({
      ...own,
      id: `${division.id}:finished`,
      label: run.bracketed ? "Fight the bracket" : run.finalPool ? "Fight the final pool" : "Get the placings",
      todo: run.bracketed
        ? "The bracket is fought at the rings. Winners move on by themselves."
        : run.finalPool
          ? "The final pool is fought at its ring. Its table decides the placings."
          : "The last pool results are confirmed at the rings.",
      detail: run.complete ? "Placings ready" : "Still being fought",
      done: run.complete,
      href: `/desk/brackets?division=${division.id}`,
      action: "Open Pools and brackets",
    });
    add({ ...own, id: `${division.id}:final`, label: "Finish the division", todo: "Check the placings, then mark the division final.", detail: run.final ? "Final" : "Provisional", done: run.final, href: `${page}#now`, action: "Open the division" });
  }

  // The end, for the whole event.
  const finals = everyWithPeople.filter((division) => division.run.final);
  const notDownloaded = finals.filter((division) => (state.results[division.id] ?? 0) < (division.run.finalAt ?? 0));
  const allFinal = everyWithPeople.length > 0 && finals.length === everyWithPeople.length;
  add({
    id: "results",
    stage: "end",
    label: "Download the results",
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
    label: "Download a backup",
    todo: "Download a backup copy of the data file to a USB stick, as at every break.",
    detail: state.backupAt === null ? "None yet" : "Downloaded",
    done: allFinal && state.backupAt !== null && state.backupAt >= lastFinal,
    href: "/desk/settings?tab=backup",
    action: "Open Backup",
  });
  // Offered only once the event is over, so it never stands in the way.
  if (allFinal) {
    add({
      id: "report",
      stage: "end",
      label: "Send the developers a report",
      todo: "If you like, send the people who make OpenRing a short report on how it ran: counts and timings, never names. You see all of it first. Skip this if not.",
      detail: state.reportAt === null ? "Not sent" : "Downloaded or opened",
      done: state.reportAt !== null,
      optional: true,
      href: "/desk/settings?tab=report",
      action: "Open the report",
    });
  }
  return steps;
}

// What the desk asks before "Remove the rehearsal". A practice match being
// fought now does not stop it: the ring is named, so nobody is surprised.
export function removeRehearsalConfirm(onNow: readonly number[]): string {
  const cut =
    onNow.length === 0
      ? ""
      : ` The practice match on ${onNow.length === 1 ? "ring" : "rings"} ${listNumbers([...onNow])} is still being fought: it ends there, and that scorekeeper is told the match is gone.`;
  return `Remove the rehearsal? Its division, its practice matches with their scores, and the practice fighters are deleted. No real division or result is touched.${cut}`;
}

// The steps still to do after the next one, for the short list under the
// card: what is coming, without opening every step.
export function comingUp(steps: readonly GuideStep[], next: GuideStep | null, many = 3): GuideStep[] {
  if (!next) return [];
  return steps.slice(steps.findIndex((step) => step.id === next.id) + 1).filter((step) => step.state === "todo").slice(0, many);
}

// Whether a division is under way: one of its steps on the day is done.
const underWay = (steps: readonly GuideStep[]) => steps.some((step) => step.stage === "divisions" && step.state === "done");

// The one next thing to do. Before anything is under way, the first step
// still to do, in order. Once a division is under way, the running
// divisions come first (one that can be done before one that is waiting
// for something), then any other step that is not optional, then the
// optional step at the end (the report). An optional setup step never
// takes the card once the event is under way, even when everything else
// is done. Null when every step is done or skipped.
export function nextGuideStep(steps: readonly GuideStep[]): GuideStep | null {
  const todo = steps.filter((step) => step.state === "todo");
  if (!underWay(steps)) return todo[0] ?? null;
  const running = todo.filter((step) => step.stage === "divisions");
  return running.find((step) => step.blocked === null) ?? running[0] ?? todo.find((step) => !step.optional) ?? todo.find((step) => step.stage === "end") ?? null;
}

// Optional setup steps left undone once the event is under way, for a
// quiet line under the card instead of the card itself. The optional step
// at the end (the report) is not setup, so it is left out. Once only the
// end is left (results, backup, report), setup is over and nothing is
// listed.
export function optionalLeft(steps: readonly GuideStep[]): GuideStep[] {
  if (!underWay(steps)) return [];
  const next = nextGuideStep(steps);
  if (!next || next.stage === "end") return [];
  return steps.filter((step) => step.optional && step.stage !== "end" && step.state === "todo" && step.id !== next.id);
}

// How far each day other than "dayId" has got, in a line each, for an
// event of several days: "Day 1: finished, 4 of 4 divisions final",
// "Day 3: not started, 6 divisions, 12 of 80 people checked in".
export function guideDayLines(data: DeskData, dayId: string = data.days.currentId): { dayId: string; text: string }[] {
  if (data.days.list.length < 2) return [];
  return data.days.list
    .filter((day) => day.id !== dayId)
    .map((day) => {
      const own = data.divisions.filter((division) => division.dayId === day.id || division.bracketDayId === day.id);
      const people = data.fighters.filter((fighter) => fighter.divisions.length > 0 && fighter.dayIds.includes(day.id));
      const here = people.filter((fighter) => fighter.checkedInDays.includes(day.id)).length;
      // A division is through with a day once the part fought that day is.
      const through = own.filter((division) => (division.bracketDayId === day.id ? division.run.final || division.run.complete : division.run.poolsComplete || division.run.advanced)).length;
      const started = own.some((division) => (division.dayId === day.id ? division.run.started : division.run.advanced));
      if (own.length === 0) return { dayId: day.id, text: `${day.name}: no divisions yet` };
      if (through === own.length) return { dayId: day.id, text: `${day.name}: finished, ${through} of ${count(own.length, "division")} through` };
      if (started) return { dayId: day.id, text: `${day.name}: under way, ${through} of ${count(own.length, "division")} through, ${here} of ${count(people.length, "person", "people")} checked in` };
      return { dayId: day.id, text: `${day.name}: not started, ${count(own.length, "division")}, ${here} of ${count(people.length, "person", "people")} checked in` };
    });
}
