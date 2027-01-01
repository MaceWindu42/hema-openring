// A division's life as a short list of steps, for the step tracker at the
// top of its page and for the desk's "Next step" guide:
//
//   1 Set up the division     always done once the division exists
//   2 Add the people          at least 2 people entered
//   3 Check people in         everyone entered is ready for the draw
//   4 Make the pools          (with pools)
//   5 Put the pools on rings  (with pools)
//   6 Fight the pool matches  (with pools)
//   7 Confirm who goes        (pools then a bracket, or pools then a final
//     through                 pool), or the seeding (a bracket only)
//   8 Fight the bracket       (with a bracket), or the final pool
//   9 Finish the division     the placings marked final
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
  // What to do, as an instruction. Once done, a short result.
  label: string;
  state: "done" | "current" | "later";
  // One line: how it went, once done, or what will happen, before.
  line: string;
  // For the current step: one sentence of what to do, and at most one of
  // why.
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
  type Draft = Omit<DivisionStep, "number" | "state"> & { doneLabel: string };
  const steps: Draft[] = [];
  const done = new Map<DivisionStepId, boolean>();
  const add = (step: Draft, isDone: boolean) => {
    steps.push(step);
    done.set(step.id, isDone);
  };
  const none = { blocked: null };

  add({ id: "setup", label: "Set up the division", doneLabel: "Set up", line: "The rules, the format and how gear is checked.", why: "", todo: "", ...none }, true);
  add(
    {
      id: "people",
      label: "Add the people",
      doneLabel: "People added",
      line: facts.entered === 0 ? "Nobody yet." : `${people(facts.entered)} entered.`,
      why: "The draw only uses people added here.",
      todo: facts.entered === 0 ? "Tick people already in the event, or type their names below." : "Only 1 person is entered. Add at least one more.",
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
      label: facts.gearAtDoor && facts.drawNeedsCheckIn ? "Check people in and check their gear" : "Check people in",
      doneLabel: !facts.drawNeedsCheckIn ? "No check-in needed" : facts.gearAtDoor ? "Checked in and gear passed" : "Checked in",
      line: checkLine,
      why: "Only people who are here and ready go into the draw.",
      todo:
        facts.ready >= 2
          ? `${facts.ready} of ${facts.entered} ${isAre(facts.ready)} ready. Check the rest in as they arrive, or go on without them: anyone not ready is left out of the draw.`
          : "Check people in as they arrive.",
      ...none,
    },
    drawMade || (facts.entered >= 2 && (allReady || (facts.goOnWithoutAll === true && facts.ready >= 2))),
  );
  if (pooled) {
    add(
      {
        id: "draw",
        label: oneBig ? "Make the draw" : "Make the pools",
        doneLabel: oneBig ? "Draw made" : "Pools made",
        line: oneBig ? "Everyone goes into one pool." : "The people are shared into pools.",
        why: oneBig ? "Everyone is in one pool and fights everyone else once." : "A pool is a small group where everyone fights everyone else once.",
        todo: oneBig ? "Press Show me the draw, then use it. Nothing is saved until you do." : "Pick how to split people, then press Show me the pools.",
        blocked: drawBlocked(facts),
      },
      facts.poolsDrawn,
    );
    add(
      {
        id: "poolMatches",
        label: oneBig ? "Put the matches on a ring" : "Put the pools on rings",
        doneLabel: oneBig ? "Matches on the ring" : "Pools on rings",
        line: oneBig ? "Every pairing is put on the ring's list." : "Every pairing in each pool is put on its ring's list.",
        why: "A ring's scorekeeper only sees the matches on that ring.",
        todo: oneBig ? "Check which ring, then put the matches on it." : "Check which ring each pool is on, then put the pool matches on the rings.",
        ...none,
      },
      facts.poolMatchesMade,
    );
    add(
      {
        id: "poolsDone",
        label: oneBig ? "Fight the matches" : "Fight the pool matches",
        doneLabel: oneBig ? "Matches fought" : "Pool matches fought",
        line: facts.poolMatchesMade ? `${facts.poolDone} of ${facts.poolTotal} ${oneBig ? "matches" : "pool matches"} finished.` : `The ${oneBig ? "" : "pool "}matches are fought at the rings.`,
        why: bracketed
          ? "The finished tables decide who goes on to the bracket."
          : finalPool
            ? "The finished tables decide who goes on to the final pool."
            : oneBig
              ? "The finished table decides the placings."
              : "The finished tables decide the placings.",
        todo:
          facts.tieBreaksOpen > 0
            ? `${facts.tieBreaksOpen === 1 ? "A tie-break match is" : `${facts.tieBreaksOpen} tie-break matches are`} waiting to be fought.`
            : oneBig
              ? `The scorekeeper fights them at the ring: ${facts.poolTotal - facts.poolDone} of ${facts.poolTotal} still to fight.`
              : `They are fought at the rings: ${facts.poolTotal - facts.poolDone} of ${facts.poolTotal} still to fight.`,
        ...none,
      },
      facts.poolsComplete && facts.tieBreaksOpen === 0,
    );
  }
  if (finalPool) {
    add(
      {
        id: "advance",
        label: "Confirm who goes to the final pool",
        doneLabel: "Final pool drawn",
        line: "The best from the pools go through to the final pool.",
        why: "In the final pool, the best fight each other once more.",
        todo: "Check who goes through, settle any tie across the cut, then press Confirm.",
        ...none,
      },
      facts.advanced,
    );
    const left = (facts.finalTotal ?? 0) - (facts.finalDone ?? 0);
    const tieBreaks = facts.finalTieBreaksOpen ?? 0;
    add(
      {
        id: "finalPool",
        label: "Fight the final pool",
        doneLabel: "Final pool fought",
        line: facts.advanced && facts.finalTotal ? `${facts.finalDone ?? 0} of ${facts.finalTotal} final pool matches finished.` : "The final pool is fought at its ring.",
        why: "Its table decides 1st, 2nd and 3rd.",
        todo:
          tieBreaks > 0
            ? `${tieBreaks === 1 ? "A tie-break match is" : `${tieBreaks} tie-break matches are`} waiting to be fought.`
            : `The scorekeeper fights them at the ring: ${left} of ${facts.finalTotal ?? 0} still to fight.`,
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
            label: "Confirm who goes through",
            doneLabel: "Bracket made",
            line: "The best from the pools go through to the bracket.",
            why: "A bracket is a knockout: the winner of each match moves on, the loser is out.",
            todo: "Check who goes through, settle any ties, then press Confirm.",
            ...none,
          }
        : {
            id: "advance",
            label: "Confirm the seeding",
            doneLabel: "Bracket made",
            line: "The bracket is made from the seeding.",
            why: "The seeding is the order people go in: it decides who meets whom.",
            todo: "Check the order and the rings, then confirm to make the bracket.",
            blocked: drawBlocked(facts),
          },
      facts.advanced,
    );
    add(
      {
        id: "bracket",
        label: "Fight the bracket",
        doneLabel: "Bracket fought",
        line: "The bracket is fought at the rings.",
        why: "Each winner moves on by themselves when the result is confirmed.",
        todo: "The bracket matches are fought at the rings.",
        ...none,
      },
      facts.complete,
    );
  }
  add(
    {
      id: "final",
      label: "Finish the division",
      doneLabel: "Division finished",
      line: "Check the placings and mark the division final.",
      why: "Final placings show on the live page.",
      todo: "Check the placings below, then mark the division final. You can take it back.",
      blocked: facts.complete ? null : { reason: "Some matches still have no confirmed result.", fix: { label: "See the matches", href: "#matches" } },
    },
    facts.final,
  );

  const current = steps.findIndex((step) => !done.get(step.id));
  return steps.map(({ doneLabel, ...step }, index) => {
    const state = current === -1 || index < current ? "done" : index === current ? "current" : "later";
    return { ...step, label: state === "done" ? doneLabel : step.label, number: index + 1, state };
  });
}

export function currentStep(steps: readonly DivisionStep[]): DivisionStep | null {
  return steps.find((step) => step.state === "current") ?? null;
}
