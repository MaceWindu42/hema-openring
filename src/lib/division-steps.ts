// A division's life as a short list of steps, for the step tracker at the
// top of its page and for the desk's "Next step" guide:
//
//   1 Set up                  always done once the division exists
//   2 People entered          at least 2 people entered
//   3 Checked in and gear     everyone entered is ready for the draw
//   4 Pools drawn             (with pools)
//   5 Pool matches on rings   (with pools)
//   6 Pools finished          (with pools)
//   7 Who goes through        (pools then a bracket, or pools then a final
//                             pool), or the seeding (a bracket only)
//   8 Bracket                 (with a bracket), or Final pool (with one)
//   9 Placings, marked final
//
// A round robin is pools only with one pool, so its steps are those of
// pools only, in its own words, and never a bracket step.
//
// The current step is the first one not done. Each step checks what it
// needs before it can be done, and when something is missing it says
// exactly what and links to what fixes it ("Only 1 person is entered. A
// pool needs at least 2."), rather than offering a step that cannot work.
//
// No server-only imports: used by pages in the browser as well.
import { hasBracket, hasFinalPool, hasPools, isRoundRobin, type FormatId } from "./tournament/formats";
import { ROUND_ROBIN, roundRobinWords } from "./tournament/pools";

// What a division's steps are worked out from. Both the division page's
// view and the desk's data give these (see factsFromView in the page, and
// factsFromDesk below).
export interface DivisionFacts {
  id: string;
  format: FormatId;
  // People entered (not withdrawn).
  entered: number;
  // Whether the draw takes only people who are checked in (and, with gear
  // checked at the door, have their gear passed).
  drawNeedsCheckIn: boolean;
  gearAtDoor: boolean;
  // Of those entered: who would go into the draw now, who is not checked
  // in, and who is checked in with gear still to pass.
  ready: number;
  notCheckedIn: number;
  gearToPass: number;
  poolsDrawn: boolean;
  poolMatchesMade: boolean;
  poolsComplete: boolean;
  tieBreaksOpen: number;
  advanced: boolean;
  // Every match has a result: the placings are ready.
  complete: boolean;
  final: boolean;
  // Pool matches finished, of all the pool matches.
  poolDone: number;
  poolTotal: number;
  // The organiser chose to go on to the draw without everyone checked in.
  goOnWithoutAll?: boolean;
  // The final pool's matches finished, of all of them, and its tie-break
  // matches still to fight. Only for "Pools, then a final pool".
  finalDone?: number;
  finalTotal?: number;
  finalTieBreaksOpen?: number;
}

export type DivisionStepId = "setup" | "people" | "checkIn" | "draw" | "poolMatches" | "poolsDone" | "advance" | "bracket" | "finalPool" | "final";

export interface StepLink {
  label: string;
  href: string;
}

export interface Blocked {
  // Exactly why it cannot be done yet.
  reason: string;
  // What fixes it.
  fix: StepLink;
}

export interface DivisionStep {
  id: DivisionStepId;
  number: number;
  label: string;
  state: "done" | "current" | "later";
  // One line: how it went, once done, or what will happen, before.
  line: string;
  // For the current step: what it means, why it matters, what to do now.
  means: string;
  why: string;
  todo: string;
  blocked: Blocked | null;
}

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;
const isAre = (count: number) => (count === 1 ? "is" : "are");

export const divisionPage = (id: string) => `/desk/division/${id}`;
export const checkInPage = (id: string) => `/desk/check-in?division=${id}`;

// Why the pools cannot be drawn (or, with no pools, the bracket made) yet,
// or null when they can. Used by the step tracker and the desk's guide.
export function drawBlocked(facts: DivisionFacts): Blocked | null {
  const what = hasPools(facts.format) ? "A pool" : "A bracket";
  const add = { label: "Add people", href: `${divisionPage(facts.id)}#now` };
  if (facts.entered === 0) return { reason: `Nobody is entered yet. ${what} needs at least 2 people.`, fix: add };
  if (facts.entered === 1) return { reason: `Only 1 person is entered. ${what} needs at least 2.`, fix: add };
  if (isRoundRobin(facts.format) && facts.ready > ROUND_ROBIN.max) {
    return { reason: roundRobinWords(facts.ready).text, fix: { label: "Change the format", href: `${divisionPage(facts.id)}#format` } };
  }
  if (facts.ready >= 2) return null;
  const missing: string[] = [];
  if (facts.notCheckedIn > 0) missing.push(`${people(facts.notCheckedIn)} not checked in`);
  if (facts.gearToPass > 0) missing.push(`${people(facts.gearToPass)} with gear still to pass`);
  const ready = facts.ready === 0 ? `None of the ${people(facts.entered)} entered is` : `Only ${facts.ready} of the ${people(facts.entered)} entered ${facts.ready === 1 ? "is" : "are"}`;
  return {
    reason: `${ready} ready for the draw (${missing.join(", ")}). The draw only takes people who are checked in${facts.gearAtDoor ? " with their gear passed" : ""}. ${what} needs at least 2.`,
    fix: { label: "Open check-in for this division", href: checkInPage(facts.id) },
  };
}

// Every step that applies to the division's format, in order, with the
// current one marked.
export function divisionSteps(facts: DivisionFacts): DivisionStep[] {
  const pooled = hasPools(facts.format);
  const bracketed = hasBracket(facts.format);
  const finalPool = hasFinalPool(facts.format);
  const oneBig = isRoundRobin(facts.format);
  const drawMade = pooled ? facts.poolsDrawn : facts.advanced;
  const allReady = facts.ready >= facts.entered;
  const steps: Omit<DivisionStep, "number" | "state">[] = [];
  const done = new Map<DivisionStepId, boolean>();
  const add = (step: Omit<DivisionStep, "number" | "state">, isDone: boolean) => {
    steps.push(step);
    done.set(step.id, isDone);
  };
  const none = { blocked: null };

  add(
    {
      id: "setup",
      label: "Set up",
      line: "The rules, the format and how gear is checked.",
      means: "The division's rules, format and gear checks.",
      why: "",
      todo: "",
      ...none,
    },
    true,
  );
  add(
    {
      id: "people",
      label: "People entered",
      line: facts.entered === 0 ? "Nobody yet." : `${people(facts.entered)} entered.`,
      means: "The people fighting in this division.",
      why: `${pooled ? "A pool" : "A bracket"} needs at least 2 people, and the draw only uses people entered here.`,
      todo:
        facts.entered === 0
          ? "Add the people in this division: pick people already in the event, add new ones, or import a spreadsheet on Fighters."
          : `Only 1 person is entered. Add at least one more.`,
      ...none,
    },
    facts.entered >= 2 || drawMade,
  );
  const checkLine = !facts.drawNeedsCheckIn
    ? "The draw takes everyone entered, checked in or not."
    : facts.entered === 0
      ? "People check in at the door on the day."
      : `${facts.entered - facts.notCheckedIn} of ${facts.entered} checked in${facts.gearAtDoor ? `, ${facts.entered - facts.notCheckedIn - facts.gearToPass} with gear passed` : ""}.`;
  add(
    {
      id: "checkIn",
      label: facts.gearAtDoor ? "Checked in and gear passed" : "Checked in",
      line: checkLine,
      means: facts.gearAtDoor
        ? "People report at the door, and their gear is checked at the check-in table."
        : "People report at the door. Their gear is checked at the ring, before their first match.",
      why: "The draw only takes people who are here and ready, so nobody is drawn into a pool and then missing.",
      todo:
        facts.ready >= 2
          ? `${facts.ready} of ${facts.entered} ${isAre(facts.ready)} ready. Check the rest in as they arrive, or go on without them: anyone not ready is left out of the draw.`
          : "Check people in as they arrive.",
      ...none,
    },
    drawMade || (facts.entered >= 2 && (allReady || (facts.goOnWithoutAll === true && facts.ready >= 2))),
  );
  if (pooled && oneBig) {
    add(
      {
        id: "draw",
        label: "Round robin drawn",
        line: "Everyone goes into one pool.",
        means: "Everyone goes into one pool, in an order drawn at random. Everyone fights everyone, so seeds and clubs make no difference.",
        why: "The matches are made from who is in the pool.",
        todo: "Look at the draw and accept it. Nothing is saved until you accept.",
        blocked: drawBlocked(facts),
      },
      facts.poolsDrawn,
    );
    add(
      {
        id: "poolMatches",
        label: "Matches on the ring",
        line: "Every pairing is put on the ring's list.",
        means: "Every pairing is made into a match and put at the end of the ring's list. All of them are fought on one ring.",
        why: "The scorekeepers can only start matches that are on their ring.",
        todo: "Check which ring the round robin is fought on, then put the matches on it.",
        ...none,
      },
      facts.poolMatchesMade,
    );
  } else if (pooled) {
    add(
      {
        id: "draw",
        label: "Pools drawn",
        line: "The people are shared into pools.",
        means: "The people are shared into pools. Clubmates are spread out and seeded people kept apart where possible.",
        why: "Each pool's matches are made from who is in it.",
        todo: "Choose about how many people go in each pool, look at the draw, and accept it. Nothing is saved until you accept.",
        blocked: drawBlocked(facts),
      },
      facts.poolsDrawn,
    );
    add(
      {
        id: "poolMatches",
        label: "Pool matches on the rings",
        line: "Every pairing in each pool is put on its ring's list.",
        means: "Every pairing in each pool is made into a match and put at the end of its ring's list.",
        why: "The scorekeepers can only start matches that are on their ring.",
        todo: "Check which ring each pool is fought on, then put the matches on the rings.",
        ...none,
      },
      facts.poolMatchesMade,
    );
  }
  if (pooled) {
    add(
      {
        id: "poolsDone",
        label: oneBig ? "Round robin finished" : "Pools finished",
        line: facts.poolMatchesMade ? `${facts.poolDone} of ${facts.poolTotal} ${oneBig ? "matches" : "pool matches"} finished.` : `The ${oneBig ? "" : "pool "}matches are fought at the rings.`,
        means: oneBig ? "The scorekeepers run the matches. The table below follows each confirmed result." : "The scorekeepers run the pool matches. The tables below follow each confirmed result.",
        why: bracketed
          ? "Who goes through to the bracket comes from the finished tables."
          : finalPool
            ? "Who goes through to the final pool comes from the finished tables."
            : oneBig
              ? "The placings come from the finished table."
              : "The placings come from the finished tables.",
        todo:
          facts.tieBreaksOpen > 0
            ? `${facts.tieBreaksOpen === 1 ? "A tie-break match is" : `${facts.tieBreaksOpen} tie-break matches are`} waiting to be fought.`
            : oneBig
              ? `The scorekeeper fights them at the ring: ${facts.poolTotal - facts.poolDone} of ${facts.poolTotal} still to fight. Follow the table below as results come in.`
              : `The scorekeepers fight them at the rings: ${facts.poolTotal - facts.poolDone} of ${facts.poolTotal} still to fight. Follow the tables below as results come in.`,
        ...none,
      },
      facts.poolsComplete && facts.tieBreaksOpen === 0,
    );
  }
  if (finalPool) {
    add(
      {
        id: "advance",
        label: "Who goes to the final pool confirmed",
        line: "The best from the pools go through to the final pool.",
        means: "The best from the pools go through to the final pool, where everyone fights everyone else once more.",
        why: "Nothing goes into the final pool until you have checked the cut and settled any tie across it.",
        todo: "Check who goes through and how the cut was made, settle any tie across the cut, choose its ring, then confirm to draw the final pool.",
        ...none,
      },
      facts.advanced,
    );
    const left = (facts.finalTotal ?? 0) - (facts.finalDone ?? 0);
    const tieBreaks = facts.finalTieBreaksOpen ?? 0;
    add(
      {
        id: "finalPool",
        label: "Final pool",
        line: facts.advanced && facts.finalTotal ? `${facts.finalDone ?? 0} of ${facts.finalTotal} final pool matches finished.` : "The final pool is fought at its ring.",
        means: "Everyone in the final pool fights everyone else. Its table follows each confirmed result.",
        why: "The final pool's table decides 1st, 2nd, 3rd and onwards. Everyone else is placed after them by the pool standings.",
        todo:
          tieBreaks > 0
            ? `${tieBreaks === 1 ? "A tie-break match is" : `${tieBreaks} tie-break matches are`} waiting to be fought.`
            : `The scorekeeper fights them at the ring: ${left} of ${facts.finalTotal ?? 0} still to fight. Follow the final pool's table below as results come in.`,
        ...none,
      },
      facts.complete,
    );
  }
  if (bracketed) {
    add(
      pooled
        ? {
            id: "advance",
            label: "Who goes through confirmed",
            line: "The best from the pools go through to the bracket.",
            means: "The best from the pools go through to the bracket, in seeding order.",
            why: "Nothing goes into the bracket until you have checked the cut and settled any ties.",
            todo: "Check who goes through and how the cut was made, settle any ties, choose the rings, then confirm to make the bracket.",
            ...none,
          }
        : {
            id: "advance",
            label: "Seeding confirmed",
            line: "The bracket is made from the seeding.",
            means: "The order people go into the bracket. Seeded people come first, the rest in a random order.",
            why: "The seeding decides who meets whom, and who gets a bye (a free pass to the next round).",
            todo: "Check the seeding and the rings, then confirm it to make the bracket.",
            blocked: drawBlocked(facts),
          },
      facts.advanced,
    );
    add(
      {
        id: "bracket",
        label: "Bracket",
        line: "The bracket is fought at the rings.",
        means: "The bracket matches are fought at the rings. Each winner moves on by themselves when the result is confirmed.",
        why: "The placings come from the bracket.",
        todo: "The scorekeepers fight it at the rings. Follow the bracket below; a match can be moved to another ring under Matches.",
        ...none,
      },
      facts.complete,
    );
  }
  add(
    {
      id: "final",
      label: "Placings and marked final",
      line: "Check the placings and mark the division final.",
      means: "Every match has a result, so the placings are ready. They show as provisional until you mark them final.",
      why: "Final placings show on the live page, and the results file is ready to keep.",
      todo: "Check the placings below, then mark the division final. You can take it back.",
      blocked: facts.complete ? null : { reason: "Some matches still have no confirmed result.", fix: { label: "See the matches", href: "#matches" } },
    },
    facts.final,
  );

  const current = steps.findIndex((step) => !done.get(step.id));
  return steps.map((step, index) => ({
    ...step,
    number: index + 1,
    state: current === -1 || index < current ? "done" : index === current ? "current" : "later",
  }));
}

export function currentStep(steps: readonly DivisionStep[]): DivisionStep | null {
  return steps.find((step) => step.state === "current") ?? null;
}
