"use client";

// The scorekeeper's screen for one ring.
//
// The person at the table enters what the referee calls: tap the fighter,
// tap what was called, check the points shown, confirm. How much is entered
// for each hit (points only, the category, or the target) is set per
// division, and the rule set gives the buttons. Everything goes through the
// offline queue (see use-ring.ts), so the page works the same with or
// without a connection.
//
// Two touchscreens: the Waveshare 10.1 inch (1280 by 800, about 150 pixels
// per inch) and the Raspberry Pi Touch Display 2, 7 inch (1280 by 720,
// about 210 pixels per inch). On the 7 inch the same CSS sizes come out
// about 30% smaller, with 80 fewer pixels of height. So a screen 720
// pixels tall or less (and at least 768 wide) gets a compact layout, each
// of its classes marked [@media(min-width:768px)_and_(max-height:720px)]:
// tighter spacing, Adjust clock moved to the "Less often" row, which sits
// beside the last entry, the main buttons at least 84 pixels tall (10 mm
// on the 7 inch) and the corner buttons at least 128 (15.5 mm). The 1280
// by 800 layout is unchanged. A larger device scale factor for the kiosk
// was not used: the touchscreen and the TV are windows of one browser,
// which would scale both, and it would leave even less room.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { callUpLines, idleRingWords } from "@/lib/on-deck";
import { gearReady, gearWaitText } from "@/lib/gear-at-ring";
import { noCallText, restingText, waitingForText, type Busy } from "@/lib/queue";
import { divisionAndStage } from "@/lib/tournament/stage";
import { cornerNames, lookOr, lookStyle } from "@/lib/look";
import { describeFinish, describeScored, formatClock, pointsText, sideName, type CornerNames } from "@/lib/scoring/describe";
import type { RecordingLevel, RuleSet } from "@/lib/scoring/ruleset-schema";
import {
  callEndsAt,
  clockReadingMs,
  decideOutcome,
  otherSide,
  pointChoices,
  previewEntry,
  resolveRecorded,
  suddenDeathProblem,
  suddenDeathRules,
  type Recorded,
  type ScoringEntry,
  type Side,
} from "@/lib/scoring/score";
import { gearStates, type CurrentMatch, type RingView } from "@/lib/ring-view";
import { OpenRingMark } from "../OpenRingMark";
import { Icon, type IconName } from "../ui/icons";
import { StationSettingsButton } from "../start/StationSettingsButton";
import { Skeleton } from "../ui/parts";
import { ClockAdjust } from "./ClockAdjust";
import { GearRoundBar, GearRoundPanel, gearRoundCounts } from "./GearRoundPanel";
import { MATCH_STATE_TONE, STATE_TONE_CLASSES } from "@/lib/match-state-tone";
import { useRing, type LinkState, type NewEntry } from "./use-ring";

// A scoring entry that has been chosen but not yet confirmed.
type Draft = Extract<NewEntry, { kind: ScoringEntry["kind"] }>;
type HitDraft = Extract<Draft, { kind: "hit" }>;
type Higher = Side | "equal";

type Flow =
  | { step: "idle" }
  | { step: "hit"; side: Side; modifiers: string[] }
  | { step: "detail"; draft: HitDraft }
  | { step: "afterblow"; draft: HitDraft }
  | { step: "double-red" }
  | { step: "double-blue"; red: Recorded }
  | { step: "double-higher" }
  | { step: "ring-out" }
  | { step: "penalty-side" }
  | { step: "penalty-type"; side: Side }
  | { step: "preview"; draft: Draft }
  | { step: "undo" }
  | { step: "clock" }
  | { step: "finish" }
  | { step: "busy"; side: Side }
  | { step: "forfeit"; side: Side }
  | { step: "stop-side" }
  | { step: "stop-winner"; side: Side }
  | { step: "stop-confirm"; side: Side; winner?: Side | "draw" }
  | { step: "referee-confirm"; winner: Side };

const IDLE: Flow = { step: "idle" };

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function Scorekeeper({ ringNumber }: { ringNumber: number }) {
  const ring = useRing(ringNumber);
  const { view, viewRef, record, recordFor } = ring;
  const [flow, setFlow] = useState<Flow>(IDLE);
  // The gear check round: open by itself while fighters are still to check
  // and no match is under way, unless the scorekeeper hid it or opened it.
  const [gearListChoice, setGearListChoice] = useState<boolean | null>(null);
  const now = useNow(200);
  const current = view.current;
  const matchId = current?.match.id ?? null;

  // Start each match from the first step. This is the documented way to
  // reset state when something it depends on changes.
  const [flowMatchId, setFlowMatchId] = useState<string | null>(matchId);
  if (flowMatchId !== matchId) {
    setFlowMatchId(matchId);
    setFlow(IDLE);
  }

  // Stop the clock by itself when it reaches the time limit (in sudden
  // death, sudden death's own limit, when it has one).
  useEffect(() => {
    const live = viewRef.current.current;
    if (!live || !live.state.clock.running) return;
    const limitMs = live.state.clockLimitMs;
    if (limitMs === null) return;
    if (clockReadingMs(live.state.clock, Date.now(), limitMs) >= limitMs) {
      record({ kind: "clock_stop", clockMs: limitMs });
    }
  }, [now, record, viewRef]);

  // Rule sets with a stopped clock: stop it when a call starts being entered.
  const beginCall = useCallback(() => {
    const live = viewRef.current.current;
    if (live && live.rules.clock.mode === "stopped" && live.state.clock.running) {
      record({ kind: "clock_stop" });
    }
  }, [record, viewRef]);

  if (!ring.ready) {
    return (
      <Shell ringNumber={ringNumber} link="connecting" pendingCount={0}>
        <LoadingMatch />
      </Shell>
    );
  }

  if (!ring.snapshot) {
    return (
      <Shell ringNumber={ringNumber} link={ring.link} slow={ring.slow} pendingCount={ring.pendingCount}>
        {ring.link === "refused" ? (
          <div className="m-auto max-w-xl p-6">
            <Refused message={ring.refusedMessage} />
          </div>
        ) : ring.link === "connecting" ? (
          // The first answer has not come yet: the shape of the screen and
          // the "Connecting" chip, no warning. The warning waits until the
          // link is known to be down.
          <LoadingMatch />
        ) : (
          <>
            <div className="mx-auto w-full max-w-7xl px-4 pt-4">
              <p className="notice notice-warn flex items-center gap-3 text-ring-body" role="status">
                <Icon name="reconnecting" className="h-6 w-6 text-warn" />
                <span>
                  <span className="font-bold">Waiting for the server.</span> This screen has not reached the server yet. It will carry on
                  by itself as soon as it does.
                </span>
              </p>
            </div>
            <LoadingMatch />
          </>
        )}
      </Shell>
    );
  }

  // The gear check round's list. It opens by itself only when it is the
  // thing to do: before a match is offered, or while the offered match has
  // not started and no fighter is being called. It sits under the scores,
  // never above them, so the match and a final call stay on the first
  // screen, and its list scrolls inside a capped height.
  const roundOfGear = view.gearRound ?? [];
  const gearToCheck = gearRoundCounts(roundOfGear).toCheck > 0;
  const callOut = current !== null && !current.state.started && current.state.call !== null && current.state.call !== undefined;
  const gearListOpen = gearToCheck && (gearListChoice ?? (!current || (!current.state.started && !callOut)));
  const waitingOnlyForGearChecks =
    view.skipped.length === 0 && view.resting.length === 0 && (view.gearHeld ?? []).every((item) => item.hold.waiting === "check");
  const gearRound = !gearToCheck ? null : gearListOpen ? (
    <GearRoundPanel round={roundOfGear} record={recordFor} onHide={() => setGearListChoice(false)} capped={current !== null} />
  ) : (
    <GearRoundBar round={roundOfGear} onOpen={() => setGearListChoice(true)} />
  );

  return (
    <Shell
      ringNumber={ringNumber}
      link={ring.link}
      slow={ring.slow}
      pendingCount={ring.pendingCount}
      title={current ? `${divisionAndStage(current.match.division, current.match.stage)} · ${current.rules.name}` : ring.snapshot.tournamentName}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-3 md:p-4 [@media(min-width:768px)_and_(max-height:720px)]:gap-2 [@media(min-width:768px)_and_(max-height:720px)]:p-3">
        {ring.link === "refused" && <Refused message={ring.refusedMessage} />}
        {ring.saveFailed && (
          <p className="notice notice-danger flex items-center gap-3" role="alert">
            <Icon name="error" className="h-6 w-6 text-danger" />
            This device could not save the entries that are waiting. Keep this page open until they have been sent.
          </p>
        )}
        {ring.rejected.length > 0 && (
          <div className="notice notice-danger flex flex-wrap items-center justify-between gap-3" role="alert">
            <p className="flex items-center gap-3">
              <Icon name="error" className="h-6 w-6 text-danger" />
              {ring.rejected.length === 1 ? "One entry was not saved" : `${ring.rejected.length} entries were not saved`}
              : {ring.rejected[ring.rejected.length - 1].reason}
            </p>
            <button type="button" className="btn btn-small text-ring-label" onClick={ring.dismissRejected}>
              OK
            </button>
          </div>
        )}

        {current ? (
          <>
            <Skipped
              skipped={view.skipped}
              resting={view.resting}
              gearHeld={view.gearHeld ?? []}
              offsetMs={ring.offsetMs}
              offered
              gearRoundShown={gearToCheck}
              onOpenGear={() => setGearListChoice(true)}
            />
            <MatchPanel
              current={current}
              ringNumber={ringNumber}
              now={now}
              flow={flow}
              setFlow={setFlow}
              record={record}
              beginCall={beginCall}
              callUp={callUpLines(view, current.match.division)}
              gearChecksHere={view.gearChecksHere}
              onOpenGear={() => setGearListChoice(true)}
              afterScores={gearRound}
            />
          </>
        ) : view.skipped.length > 0 || view.resting.length > 0 || (view.gearHeld ?? []).length > 0 ? (
          gearListOpen && waitingOnlyForGearChecks ? (
            // Only the gear check round holds this ring up, and its list is
            // open: the list is the thing to do, so nothing else is said.
            gearRound
          ) : (
            <>
              {gearRound}
              <div className="m-auto flex w-full max-w-3xl flex-col items-center py-8 text-center" data-nothing-can-start>
                <span className="grid h-16 w-16 place-items-center rounded-full bg-raised text-soft">
                  <Icon name="wait" className="h-8 w-8" />
                </span>
                <h1 className="mt-4 text-ring-title font-bold">Nothing on this ring can start yet</h1>
                <div className="mt-4 w-full text-left">
                  <Skipped
                    skipped={view.skipped}
                    resting={view.resting}
                    gearHeld={view.gearHeld ?? []}
                    offsetMs={ring.offsetMs}
                    offered={false}
                    gearRoundShown={gearToCheck}
                    onOpenGear={() => setGearListChoice(true)}
                    plain
                  />
                </div>
                {waitingOnlyForGearChecks && (
                  <p className="text-ring-body text-soft">
                    Every match waiting here needs a fighter whose gear has not been checked yet. Open the gear check list above: a match
                    can start as soon as both of its fighters are checked.
                  </p>
                )}
                {view.resting.length > 0 && (
                  <p className="mt-4 text-ring-label text-soft">The organiser can put a match on now from the desk if it should not wait.</p>
                )}
              </div>
            </>
          )
        ) : (
          <div className="m-auto flex max-w-xl flex-col items-center py-10 text-center">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-raised text-soft">
              <Icon name="empty" className="h-8 w-8" />
            </span>
            <h1 className="mt-4 text-ring-title font-bold">{idleRingWords(ring.snapshot.toCome).title}</h1>
            <p className="mt-3 text-ring-body text-soft">
              {idleRingWords(ring.snapshot.toCome).detail ?? "The next match will appear here by itself when the organiser adds one at the desk."}
            </p>
            {ring.snapshot.lastResult && view.finishedHere === 0 && (
              <p className="digits mt-6 text-ring-body">
                Last result: {ring.snapshot.lastResult.text} ({ring.snapshot.lastResult.score.red} to{" "}
                {ring.snapshot.lastResult.score.blue}).
              </p>
            )}
            {/* Only on a ring station, and only while no match is on. */}
            <StationSettingsButton className="mt-8 justify-center" />
          </div>
        )}
      </div>
    </Shell>
  );
}

function Refused({ message }: { message: string | null }) {
  return (
    <div className="notice notice-danger flex flex-wrap items-center justify-between gap-3" role="alert">
      <p className="flex items-center gap-3">
        <Icon name="key" className="h-6 w-6 shrink-0 text-danger" />
        <span>
        {message ?? "The server refused this screen."} Anything already entered is kept on this device and will be sent
        once the screen is set up again.
        </span>
      </p>
      <Link href="/start?change=1" className="btn btn-primary">
        Set up this screen
      </Link>
    </div>
  );
}

// Matches that were passed over because one of their fighters is in a match
// on another ring. Each keeps its place and comes back by itself.
function Skipped({
  skipped,
  resting,
  gearHeld,
  offsetMs,
  offered,
  gearRoundShown,
  onOpenGear,
  plain = false,
}: {
  skipped: RingView["skipped"];
  resting: RingView["resting"];
  gearHeld: NonNullable<RingView["gearHeld"]>;
  offsetMs: number;
  offered: boolean;
  // The gear check round is on the screen, open or folded to one line: it
  // says who is still to check, so the line about it here is left out.
  gearRoundShown: boolean;
  onOpenGear: () => void;
  // Inside "Nothing on this ring can start yet": the lines alone, with no
  // warning box round them.
  plain?: boolean;
}) {
  const toCheck = gearRoundShown ? [] : gearHeld.filter((item) => item.hold.waiting === "check");
  const atTable = gearHeld.filter((item) => item.hold.waiting !== "check");
  if (skipped.length === 0 && resting.length === 0 && atTable.length === 0 && toCheck.length === 0) return null;
  return (
    <div className={plain ? "flex flex-col gap-2" : "notice notice-warn flex flex-col gap-1"} role="status">
      {skipped.map(({ match, busy }) => (
        <p key={match.id} className="text-ring-body">
          <span className="font-bold">{waitingForText(busy)}.</span> {match.red.name} against {match.blue.name} keeps its place and
          comes back as soon as both fighters are free.
        </p>
      ))}
      {resting.map(({ match, rest }) => (
        <p key={match.id} className="text-ring-body" data-resting={match.id}>
          <span className="font-bold">{restingText(rest, offsetMs)}.</span> {match.red.name} against {match.blue.name} keeps its place
          and comes back by itself when the rest is over.
        </p>
      ))}
      {atTable.map(({ match, hold }) => (
        <p key={match.id} className="text-ring-body" data-gear-held={match.id}>
          <span className="font-bold">{gearWaitText(hold)}.</span> {match.red.name} against {match.blue.name} keeps its place and
          comes back when the gear is passed again at the gear table or on the desk.
        </p>
      ))}
      {toCheck.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3" data-gear-waiting>
          <p className="text-ring-body">
            <span className="font-bold">{gearWaitText(toCheck[0].hold)}.</span>{" "}
            {toCheck.length === 1
              ? `${toCheck[0].match.red.name} against ${toCheck[0].match.blue.name} keeps its place and can start once both fighters are checked.`
              : `${toCheck.length} matches keep their places and can start once both of their fighters are checked.`}
          </p>
          <button type="button" className="btn btn-small text-ring-label" onClick={onOpenGear}>
            <Icon name="gear" className="h-5 w-5" />
            Open the gear check list
          </button>
        </div>
      )}
      {offered && <p className="mt-1 text-ring-label text-soft">Meanwhile, the next match that can start now is below.</p>}
    </div>
  );
}

function Shell({
  ringNumber,
  link,
  slow = false,
  pendingCount,
  title,
  children,
}: {
  ringNumber: number;
  link: LinkState;
  slow?: boolean;
  pendingCount: number;
  title?: string;
  children?: React.ReactNode;
}) {
  // Opens this ring's scoreboard in its own window, ready to drag onto a
  // second screen such as a TV. The address is relative, so it always points
  // at the server this page came from.
  const openBoard = () => {
    window.open(`/ring/${ringNumber}/board`, `scoreboard-ring-${ringNumber}`, "popup=yes,width=1280,height=720");
  };
  return (
    <div className="ring-ui flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-panel px-3 py-2 md:px-4 [@media(min-width:768px)_and_(max-height:720px)]:py-1">
        <div className="flex items-center gap-3">
          <OpenRingMark className="h-9 w-9" />
          <p className="digits text-ring-title font-bold">Ring {ringNumber}</p>
        </div>
        {title && <p className="min-w-0 flex-1 truncate text-ring-label text-soft" title={title}>{title}</p>}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <LinkPill link={link} slow={slow} pendingCount={pendingCount} />
          <button type="button" className="btn btn-small text-ring-label" onClick={openBoard} title="Opens this ring's scoreboard in a new window, ready to drag onto the TV">
            <Icon name="screen" className="h-5 w-5" />
            Open the scoreboard
          </button>
          <Link href="/start?change=1" className="btn btn-small text-ring-label">
            <Icon name="rings" className="h-5 w-5" />
            Change ring
          </Link>
        </div>
      </header>
      {children}
    </div>
  );
}

// "Slow connection" while the server answers slowly or missed one or two
// requests; "Offline" only after several in a row (see use-ring.ts).
function LinkPill({ link, slow, pendingCount }: { link: LinkState; slow: boolean; pendingCount: number }) {
  const waiting = pendingCount === 1 ? "1 entry" : `${pendingCount} entries`;
  const chip = (look: string, icon: IconName, iconColour: string, text: string) => (
    <p className={`flex min-h-12 items-center gap-2 rounded-full border-2 px-4 text-ring-label font-semibold ${look}`} role="status" data-link={link}>
      <Icon name={icon} className={`h-5 w-5 ${iconColour}`} />
      {text}
    </p>
  );
  if (link === "online" && slow) {
    return chip("border-warn bg-warn-soft", "reconnecting", "text-warn", pendingCount > 0 ? `Slow connection: sending ${waiting}` : "Slow connection");
  }
  if (link === "online") {
    return chip("border-good bg-good-soft", "online", "text-good", pendingCount > 0 ? `Connected: sending ${waiting}` : "Connected");
  }
  if (link === "connecting") return chip("border-line", "loading", "text-soft", "Connecting");
  return chip(
    "border-warn bg-warn font-bold text-ink",
    link === "refused" ? "key" : "offline",
    "text-ink",
    `${link === "refused" ? "Not signed in" : "Offline"}: ${pendingCount > 0 ? `${waiting} waiting to send` : "nothing waiting"}`,
  );
}

// The shape of the match screen while it loads, so the screen is never
// blank: two corner cards, the clock and the scoring buttons.
function LoadingMatch() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-3 md:p-4" role="status" aria-live="polite">
      <span className="sr-only">Loading the ring</span>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-[1fr_16rem_1fr]">
        <Skeleton className="h-44 rounded-2xl" />
        <Skeleton className="order-last col-span-2 h-44 rounded-2xl md:order-none md:col-span-1" />
        <Skeleton className="h-44 rounded-2xl" />
      </div>
      <div className="grid grid-cols-2 gap-6">
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
      </div>
      <div className="grid grid-cols-4 gap-3">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
    </div>
  );
}

function MatchPanel({
  current,
  ringNumber,
  now,
  flow,
  setFlow,
  record,
  beginCall,
  callUp,
  gearChecksHere,
  onOpenGear,
  afterScores,
}: {
  current: CurrentMatch;
  ringNumber: number;
  now: number;
  flow: Flow;
  setFlow: (flow: Flow) => void;
  record: (entry: NewEntry) => boolean;
  beginCall: () => void;
  // Who is on deck and who is after that, as lines of text.
  callUp: string[];
  gearChecksHere?: ReadonlyMap<string, boolean>;
  onOpenGear: () => void;
  // Shown just under the scores: the gear check round, folded or open.
  afterScores?: React.ReactNode;
}) {
  const { match, rules, state, entries } = current;
  // A picture saved on this device by an older version may lack this.
  const level: RecordingLevel = match.recording ?? rules.recording.level;
  const limitMs = state.clockLimitMs;
  const reading = clockReadingMs(state.clock, now, limitMs);
  // In sudden death with no limit of its own, the clock counts the time
  // spent in sudden death.
  const shown = limitMs === null ? Math.max(0, reading - (state.suddenDeath?.fromMs ?? 0)) : Math.max(0, limitMs - reading);
  const names = { red: match.red.name, blue: match.blue.name };
  // What this division calls its two corners, and their colours. A picture
  // saved on this device by an older version has none: red and blue then.
  const look = lookOr(match.look);
  const corners = cornerNames(look);
  const [note, setNote] = useState("");

  // Only set when this screen is offline and was last told that one of
  // these fighters was in a match on another ring. It cannot check, so it
  // warns and leaves the decision to the person at the table.
  const unchecked: Busy | null = !state.started ? (match.busy ?? null) : null;

  // The final call under way for a fighter who is not here.
  const call = !state.started ? state.call : null;

  // A bracket or tie-break match cannot be confirmed level: nobody could
  // move on, and the tie would stay.
  const levelBracketMatch = match.needsWinner === true && decideOutcome(rules, {}, state.score, state.finish).winner === "draw";
  // Sudden death: offered when time runs out level in a match that needs a
  // winner, or from the start for a tie-break made a sudden death match.
  const fromTheStart = match.suddenDeathOnly === true;
  const suddenDeathOffered =
    suddenDeathProblem(rules, state, { needsWinner: match.needsWinner === true, fromTheStart }) === null &&
    (fromTheStart || !state.clock.running);
  const suddenDeathExhausted = state.suddenDeath?.exhausted ?? null;
  const callEnds = call ? callEndsAt(rules, call) : null;
  const callLeftMs = callEnds === null ? null : Math.max(0, callEnds - now);
  const callRunOut = call !== null && (callLeftMs === null || callLeftMs <= 0);

  // "Not here" beside a name. A fighter who is in a match on another ring is
  // never called: the screen says where they are instead.
  const notHere = (side: Side) => {
    if (unchecked && unchecked.side === side) setFlow({ step: "busy", side });
    else record({ kind: "call_start", side });
  };
  const canMarkNotHere = !state.started && !call && flow.step === "idle";

  const start = (next: Flow) => {
    beginCall();
    setFlow(next);
  };
  const confirm = (draft: Draft) => {
    record(draft);
    setFlow(IDLE);
  };

  // What to ask for when an afterblow or a double needs comparing.
  //   "none"    nothing more is needed
  //   "higher"  whose hit the referee ranked higher
  //   a level   what the other hit was, at that level
  const answerKind = (mode: "none" | "priority" | "deduct" | "full"): "none" | "higher" | RecordingLevel => {
    if (mode === "none" || mode === "deduct") return "none";
    if (mode === "priority" && level === "points") return "higher";
    return level;
  };
  const afterblowKind = answerKind(rules.afterblow.mode);
  const doubleKind = answerKind(rules.doubles.mode === "priority" ? "priority" : "none");

  // Gear checked at the ring, in the ring's gear check round (see
  // src/lib/gear-at-ring.ts). The ring passes over a match whose fighters
  // are not both checked, so this only stops a start in the rare moment a
  // check is changed while the match is offered.
  const gear = !state.started && match.gear ? gearStates(match, gearChecksHere) : null;
  const gearBlocks = gear !== null && !gearReady(gear);
  const gearWaitingFor = gear ? (["red", "blue"] as const).find((side) => gear[side] === "confirm" || gear[side] === "held") : undefined;

  const canStartClock =
    !state.clock.running &&
    !state.onHold &&
    !call &&
    !gearBlocks &&
    !(limitMs !== null && reading >= limitMs) &&
    !(fromTheStart && !state.suddenDeath);

  return (
    <div className="contents" style={lookStyle(look)}>
      {/* Scores and clock */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-[minmax(0,1fr)_16rem_minmax(0,1fr)]">
        <FighterCard
          side="red"
          corner={corners.red}
          name={match.red.name}
          club={match.red.club}
          score={state.score.red}
          penalties={state.penalties.red}
          onNotHere={canMarkNotHere ? () => notHere("red") : undefined}
        />
        <div className="order-last col-span-2 flex flex-row flex-wrap items-center justify-center gap-4 rounded-2xl border border-line bg-panel p-3 shadow-card md:order-none md:col-span-1 md:flex-col md:flex-nowrap md:gap-2 [@media(min-width:768px)_and_(max-height:720px)]:justify-between [@media(min-width:768px)_and_(max-height:720px)]:p-2">
          <div className="text-center">
            <p
              className={`digits text-ring-clock font-black [@media(min-width:768px)_and_(max-height:720px)]:text-[4rem] ${state.onHold ? "text-info" : state.timeUp ? "text-accent" : ""}`}
              aria-label="Match clock"
              data-clock
            >
              {formatClock(shown)}
            </p>
            <p
              className={`mt-1 text-ring-label ${
                state.onHold
                  ? `font-bold ${STATE_TONE_CLASSES[MATCH_STATE_TONE.medicalHold].text}`
                  : state.phase === "suddenDeath"
                    ? `font-bold ${STATE_TONE_CLASSES[MATCH_STATE_TONE.suddenDeath].text}`
                    : state.timeUp
                      ? `font-bold ${STATE_TONE_CLASSES[MATCH_STATE_TONE.timeUp].text}`
                      : "text-soft"
              }`}
            >
              {state.onHold
                ? "Medical hold"
                : state.phase === "overtime"
                  ? "Overtime"
                  : state.phase === "suddenDeath" || state.suddenDeath
                    ? state.suddenDeath && limitMs === null
                      ? "Sudden death: time so far"
                      : "Sudden death"
                    : state.timeUp
                      ? "Time is up"
                      : limitMs === null
                        ? "Time gone"
                        : "Time left"}
            </p>
          </div>
          {state.clock.running ? (
            <button type="button" className="btn min-h-16 w-44 text-ring-action md:w-full [@media(min-width:768px)_and_(max-height:720px)]:min-h-[84px]" onClick={() => record({ kind: "clock_stop" })}>
              <Icon name="stop" className="h-6 w-6" />
              Stop clock
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary min-h-16 w-44 text-ring-action md:w-full [@media(min-width:768px)_and_(max-height:720px)]:min-h-[84px]"
              disabled={!canStartClock}
              onClick={() => record({ kind: "clock_start" })}
            >
              <Icon name="start" className="h-6 w-6" />
              Start clock
            </button>
          )}
          <button type="button" className="btn btn-small text-ring-label w-44 md:w-full [@media(min-width:768px)_and_(max-height:720px)]:hidden" disabled={state.onHold || gearBlocks} onClick={() => setFlow({ step: "clock" })}>
            <Icon name="timer" className="h-5 w-5" />
            Adjust clock
          </button>
        </div>
        <FighterCard
          side="blue"
          corner={corners.blue}
          name={match.blue.name}
          club={match.blue.club}
          score={state.score.blue}
          penalties={state.penalties.blue}
          onNotHere={canMarkNotHere ? () => notHere("blue") : undefined}
        />
      </section>

      {/* With a fighter being called, the call comes first and the gear
          check round goes to the bottom. */}
      {!call && afterScores}

      {/* What to enter next */}
      <section className="flex flex-1 flex-col gap-4 [@media(min-width:768px)_and_(max-height:720px)]:gap-2">
        {unchecked && !call && flow.step === "idle" && (
          <p className="notice notice-warn text-ring-body" role="alert">
            When this screen last heard from the server, {unchecked.name} was fighting on ring {unchecked.ringNumber}. This screen is
            offline and cannot check. Start this match only if both fighters are here.
          </p>
        )}

        {call && flow.step === "idle" && (
          <Step
            title={`Final call: ${names[call.side]} to ring ${ringNumber}`}
            tone={call.side}
            onCancel={() => record({ kind: "call_end" })}
            cancelLabel={`${names[call.side]} is here: cancel the call`}
          >
            {callLeftMs === null ? (
              <p className="text-ring-title font-bold">
                Called <span className="digits">{formatClock(call.at === null ? 0 : Math.max(0, now - call.at))}</span> ago. This rule set
                gives the call no set time.
              </p>
            ) : callRunOut ? (
              <p className="text-ring-title font-bold text-accent">The call has run out.</p>
            ) : (
              <p className="text-ring-title font-bold">
                Time left to appear: <span className="digits text-ring-clock font-black">{formatClock(callLeftMs + 999)}</span>
              </p>
            )}
            <p className="mt-2 text-ring-body text-soft">
              The call is showing on the overview screens and on the live page. If {names[call.side]} arrives, cancel the call and
              start the match as usual.{" "}
              {callRunOut
                ? "If not, the referee can now give the match as a forfeit."
                : "The forfeit can be confirmed when the time runs out. It is never given automatically."}
            </p>
            <button
              type="button"
              className="btn btn-danger mt-6 min-h-20 w-full text-ring-action sm:w-auto sm:px-12"
              disabled={!callRunOut}
              onClick={() => setFlow({ step: "forfeit", side: call.side })}
            >
              Give the match as a forfeit
            </button>
          </Step>
        )}

        {flow.step === "busy" && unchecked && (
          <Step title={`${names[flow.side]} may be on another ring`} tone={flow.side} onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
            <p className="text-ring-title font-bold">{noCallText(unchecked)}</p>
            <p className="mt-2 text-ring-body text-soft">
              This screen is offline, so it cannot check whether that match has finished. Wait for the fighter, or carry on with
              another match once the connection is back.
            </p>
          </Step>
        )}

        {state.onHold && isHoldStep(flow) && (
          <Step title="Medical hold" tone="info" icon="medical" onCancel={() => { record({ kind: "hold_end" }); setFlow(IDLE); }} cancelLabel="Resume the match">
            <p className="text-ring-body">The clock is stopped and scoring is paused. The scoreboard shows that the match is on hold.</p>
            <p className="mt-2 text-ring-body text-soft">
              When the fighter is ready, tap Resume the match, then start the clock. If a fighter cannot carry on, end the match
              here.
            </p>
            <button type="button" className="btn btn-danger mt-6 min-h-20 px-8 text-ring-action" onClick={() => setFlow({ step: "stop-side" })}>
              <Icon name="medical" className="h-6 w-6" />
              A fighter cannot continue
            </button>
          </Step>
        )}

        {!call && flow.step === "idle" && gearBlocks && gearWaitingFor && (
          <div className="notice notice-warn flex flex-wrap items-center justify-between gap-3" data-gear-waiting-next>
            <p className="flex items-center gap-3 text-ring-body font-bold">
              <Icon name="gear" className="h-6 w-6 text-warn" />
              {gear?.[gearWaitingFor] === "held"
                ? gearWaitText({ name: names[gearWaitingFor], waiting: "table" })
                : gearWaitText({ name: names[gearWaitingFor], waiting: "check" })}
            </p>
            <button type="button" className="btn btn-small text-ring-label" onClick={onOpenGear}>
              <Icon name="gear" className="h-5 w-5" />
              Open the gear check list
            </button>
          </div>
        )}

        {!state.onHold && !call && flow.step === "idle" && !gearBlocks && (
          <>
            {suddenDeathOffered && (
              <div className="notice flex flex-wrap items-center justify-between gap-3 border-accent bg-accent-soft [@media(min-width:768px)_and_(max-height:720px)]:py-1" data-sudden-death-offer>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-ring-title font-bold">
                    <Icon name="suddenDeath" className="h-6 w-6 text-accent" />
                    {fromTheStart ? "This tie-break is a sudden death match" : "Level at time. Go to sudden death"}
                  </p>
                  <p className="text-ring-label text-soft">
                    The first clean exchange wins: a hit with no afterblow. Doubles and afterblows score nothing and the match goes on.
                    {fromTheStart ? " Starting sudden death also starts the clock." : " Start the clock when the referee says fight."}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary attention min-h-16 px-8 text-ring-action [@media(min-width:768px)_and_(max-height:720px)]:min-h-[84px]"
                  onClick={() => {
                    record({ kind: "sudden_death_start" });
                    if (fromTheStart && !state.clock.running) record({ kind: "clock_start" });
                  }}
                >
                  {fromTheStart ? "Start sudden death" : "Go to sudden death"}
                </button>
              </div>
            )}
            {state.phase === "suddenDeath" && !state.finish && !suddenDeathExhausted && (
              <p className="notice flex items-center gap-3 border-accent bg-accent-soft text-ring-body font-bold" role="status" data-sudden-death>
                <Icon name="suddenDeath" className="h-6 w-6 shrink-0 text-accent" />
                Sudden death: the first clean exchange wins.
                {state.suddenDeath && state.suddenDeath.doubles > 0
                  ? ` Doubles in sudden death: ${state.suddenDeath.doubles}${suddenDeathRules(rules).doublesLimit !== null ? ` of ${suddenDeathRules(rules).doublesLimit}` : ""}.`
                  : ""}
              </p>
            )}
            {suddenDeathExhausted && !state.finish && (
              <div className="notice border-accent bg-accent-soft" role="alert">
                <p className="text-ring-title font-bold">
                  {suddenDeathExhausted === "doubles"
                    ? "Doubles limit reached in sudden death. The referee decides the winner."
                    : "Sudden death time is up. The referee decides the winner."}
                </p>
                <div className="mt-3 grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <button type="button" className="btn btn-red min-h-24 flex-col gap-0 text-ring-title" onClick={() => setFlow({ step: "referee-confirm", winner: "red" })}>
                    {corners.red} wins
                    <span className="text-ring-label font-normal">{names.red}</span>
                  </button>
                  <button type="button" className="btn btn-blue min-h-24 flex-col gap-0 text-ring-title" onClick={() => setFlow({ step: "referee-confirm", winner: "blue" })}>
                    {corners.blue} wins
                    <span className="text-ring-label font-normal">{names.blue}</span>
                  </button>
                </div>
              </div>
            )}
            {state.finish && !suddenDeathOffered && (
              <div className="notice flex flex-wrap items-center justify-between gap-3 border-accent bg-accent-soft [@media(min-width:768px)_and_(max-height:720px)]:py-1" data-finish-offer>
                <p className="flex min-w-0 flex-1 items-center gap-3 text-ring-title font-bold">
                  <Icon name="done" className="h-7 w-7 shrink-0 text-accent" />
                  {describeFinish(rules, state.finish, names, corners)}
                </p>
                <button type="button" className="btn btn-primary attention min-h-16 px-8 text-ring-action [@media(min-width:768px)_and_(max-height:720px)]:min-h-[84px]" onClick={() => setFlow({ step: "finish" })}>
                  Confirm result
                </button>
              </div>
            )}
            {/* Scoring: the two corners, far apart, then the other exchanges. */}
            <div className="grid flex-1 grid-cols-2 gap-6 [@media(min-width:768px)_and_(max-height:720px)]:gap-4" data-scoring>
              <button
                type="button"
                className="btn btn-red min-h-32 flex-col gap-1 rounded-2xl text-ring-title md:min-h-40 md:text-ring-name [@media(min-width:768px)_and_(max-height:720px)]:min-h-[128px]"
                onClick={() => start({ step: "hit", side: "red", modifiers: [] })}
              >
                {corners.red} scored
                <span className="max-w-full truncate text-ring-label font-normal" title={match.red.name}>{match.red.name}</span>
              </button>
              <button
                type="button"
                className="btn btn-blue min-h-32 flex-col gap-1 rounded-2xl text-ring-title md:min-h-40 md:text-ring-name [@media(min-width:768px)_and_(max-height:720px)]:min-h-[128px]"
                onClick={() => start({ step: "hit", side: "blue", modifiers: [] })}
              >
                {corners.blue} scored
                <span className="max-w-full truncate text-ring-label font-normal" title={match.blue.name}>{match.blue.name}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <button
                type="button"
                className="btn min-h-16 text-ring-body [@media(min-width:768px)_and_(max-height:720px)]:min-h-[84px]"
                onClick={() =>
                  start(
                    doubleKind === "none"
                      ? { step: "preview", draft: { kind: "double" } }
                      : doubleKind === "higher"
                        ? { step: "double-higher" }
                        : { step: "double-red" },
                  )
                }
              >
                <Icon name="double" className="h-6 w-6" />
                Double
              </button>
              <button
                type="button"
                className="btn min-h-16 text-ring-body [@media(min-width:768px)_and_(max-height:720px)]:min-h-[84px]"
                onClick={() => start({ step: "preview", draft: { kind: "no_exchange" } })}
              >
                <Icon name="noExchange" className="h-6 w-6" />
                No exchange
              </button>
              <button type="button" className="btn min-h-16 text-ring-body [@media(min-width:768px)_and_(max-height:720px)]:min-h-[84px]" onClick={() => start({ step: "ring-out" })}>
                <Icon name="ringOut" className="h-6 w-6" />
                Ring-out
              </button>
              <button type="button" className="btn min-h-16 text-ring-body [@media(min-width:768px)_and_(max-height:720px)]:min-h-[84px]" disabled={!state.undoableId} onClick={() => setFlow({ step: "undo" })}>
                <Icon name="undo" className="h-6 w-6" />
                Undo
              </button>
            </div>

            {/* Rarely wanted, set apart so a hurried tap lands on scoring instead.
                On a short screen, one row with the last entry on the left. */}
            <div className="flex flex-col gap-4 [@media(min-width:768px)_and_(max-height:720px)]:flex-row-reverse [@media(min-width:768px)_and_(max-height:720px)]:items-center [@media(min-width:768px)_and_(max-height:720px)]:border-t [@media(min-width:768px)_and_(max-height:720px)]:border-line [@media(min-width:768px)_and_(max-height:720px)]:pt-2">
              <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4 [@media(min-width:768px)_and_(max-height:720px)]:flex-nowrap [@media(min-width:768px)_and_(max-height:720px)]:border-t-0 [@media(min-width:768px)_and_(max-height:720px)]:pt-0" data-rare-actions>
                <p className="mr-auto text-ring-label font-semibold text-faint [@media(min-width:768px)_and_(max-height:720px)]:hidden">Less often</p>
                <button
                  type="button"
                  className="btn hidden min-h-14 text-ring-label [@media(min-width:768px)_and_(max-height:720px)]:inline-flex"
                  disabled={state.onHold || gearBlocks}
                  onClick={() => setFlow({ step: "clock" })}
                >
                  <Icon name="timer" className="h-5 w-5" />
                  Adjust clock
                </button>
                <button
                  type="button"
                  className="btn btn-danger min-h-14 text-ring-label"
                  disabled={rules.penalties.types.length === 0}
                  onClick={() => start({ step: "penalty-side" })}
                >
                  <Icon name="penalty" className="h-5 w-5" />
                  Penalty
                </button>
                <button
                  type="button"
                  className="btn btn-danger min-h-14 text-ring-label"
                  disabled={!state.started}
                  onClick={() => {
                    record({ kind: "hold_start" });
                    setFlow(IDLE);
                  }}
                >
                  <Icon name="medical" className="h-5 w-5" />
                  Medical hold
                </button>
                {!state.finish && state.started && (
                  <button type="button" className="btn min-h-14 text-ring-label" onClick={() => setFlow({ step: "finish" })}>
                    <Icon name="done" className="h-5 w-5" />
                    Finish match early
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-ring-label text-soft [@media(min-width:768px)_and_(max-height:720px)]:min-w-0 [@media(min-width:768px)_and_(max-height:720px)]:flex-1 [@media(min-width:768px)_and_(max-height:720px)]:flex-col [@media(min-width:768px)_and_(max-height:720px)]:flex-nowrap [@media(min-width:768px)_and_(max-height:720px)]:gap-y-0">
                <p className="min-w-0 flex-1">
                  <span className="font-semibold text-white">{state.last ? `Last: ${describeScored(rules, state.last, corners)}` : "Nothing entered yet."}</span>
                  {state.doubles > 0 ? <span className="digits"> Doubles so far: {state.doubles}.</span> : ""}
                </p>
                <div data-call-up>
                  {callUp.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              </div>
            </div>
            {rules.notes && <p className="text-ring-label text-soft">Notes: {rules.notes}</p>}
          </>
        )}

        {flow.step === "hit" && (
          <Step
            title={`${sideName(flow.side, corners)} scored: ${level === "points" ? "how many points?" : level === "priority" ? "which call?" : "what was hit?"}`}
            tone={flow.side}
            onCancel={() => setFlow(IDLE)}
          >
            {rules.modifiers.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-3">
                {rules.modifiers.map((modifier) => {
                  const on = flow.modifiers.includes(modifier.id);
                  return (
                    <button
                      key={modifier.id}
                      type="button"
                      aria-pressed={on}
                      className={`btn min-h-14 text-ring-body ${on ? "btn-on" : ""}`}
                      onClick={() =>
                        setFlow({
                          ...flow,
                          modifiers: on ? flow.modifiers.filter((id) => id !== modifier.id) : [...flow.modifiers, modifier.id],
                        })
                      }
                    >
                      {modifier.label} ({modifier.points > 0 ? "+" : ""}
                      {modifier.points})
                    </button>
                  );
                })}
              </div>
            )}
            <HitChooser
              rules={rules}
              level={level}
              onPick={(recorded) =>
                setFlow({
                  step: "preview",
                  draft: { kind: "hit", side: flow.side, ...recorded, ...(flow.modifiers.length ? { modifiers: flow.modifiers } : {}) },
                })
              }
            />
          </Step>
        )}

        {flow.step === "detail" && (
          <Step
            title={`${sideName(flow.draft.side, corners)}: add the detail`}
            tone={flow.draft.side}
            onCancel={() => setFlow({ step: "preview", draft: flow.draft })}
            cancelLabel="Leave it out"
          >
            <HitChooser
              rules={rules}
              level="detail"
              only={flow.draft}
              onPick={(recorded) => {
                // The target replaces the quicker call: the rule set gives the
                // same category and points from it.
                const { points: _points, categoryId: _categoryId, ...rest } = flow.draft;
                void _points;
                void _categoryId;
                setFlow({ step: "preview", draft: { ...rest, ...recorded } });
              }}
            />
          </Step>
        )}

        {flow.step === "afterblow" && (
          <Step
            title={
              afterblowKind === "higher"
                ? "Afterblow: whose hit was the higher priority?"
                : `Afterblow by ${sideName(otherSide(flow.draft.side), corners)}: what was it?`
            }
            tone={afterblowKind === "higher" ? undefined : otherSide(flow.draft.side)}
            onCancel={() => setFlow({ step: "preview", draft: flow.draft })}
          >
            {afterblowKind === "higher" ? (
              <HigherChooser names={names} corners={corners} onPick={(higher) => setFlow({ step: "preview", draft: { ...flow.draft, afterblow: { higher } } })} />
            ) : (
              <HitChooser
                rules={rules}
                level={afterblowKind === "none" ? level : afterblowKind}
                answersOnly
                onPick={(recorded) => setFlow({ step: "preview", draft: { ...flow.draft, afterblow: recorded } })}
              />
            )}
          </Step>
        )}

        {flow.step === "double-red" && (
          <Step title={`Double: what was ${corners.red}'s hit?`} tone="red" onCancel={() => setFlow(IDLE)}>
            <HitChooser rules={rules} level={level} answersOnly onPick={(red) => setFlow({ step: "double-blue", red })} />
          </Step>
        )}
        {flow.step === "double-blue" && (
          <Step title={`Double: what was ${corners.blue}'s hit?`} tone="blue" onCancel={() => setFlow(IDLE)}>
            <HitChooser
              rules={rules}
              level={level}
              answersOnly
              onPick={(blue) => setFlow({ step: "preview", draft: { kind: "double", red: flow.red, blue } })}
            />
          </Step>
        )}
        {flow.step === "double-higher" && (
          <Step title="Double: whose hit was the higher priority?" onCancel={() => setFlow(IDLE)}>
            <HigherChooser names={names} corners={corners} onPick={(higher) => setFlow({ step: "preview", draft: { kind: "double", higher } })} />
          </Step>
        )}

        {flow.step === "ring-out" && (
          <Step title="Ring-out: who stepped out?" onCancel={() => setFlow(IDLE)}>
            <SidePicker names={names} corners={corners} onPick={(side) => setFlow({ step: "preview", draft: { kind: "ring_out", side } })} />
          </Step>
        )}

        {flow.step === "penalty-side" && (
          <Step title="Penalty: against which fighter?" onCancel={() => setFlow(IDLE)}>
            <SidePicker
              names={names}
              corners={corners}
              onPick={(side) =>
                setFlow(
                  rules.penalties.types.length === 1
                    ? { step: "preview", draft: { kind: "penalty", side, typeId: rules.penalties.types[0].id } }
                    : { step: "penalty-type", side },
                )
              }
            />
          </Step>
        )}
        {flow.step === "penalty-type" && (
          <Step title={`Penalty against ${sideName(flow.side, corners)}: which one?`} tone={flow.side} onCancel={() => setFlow(IDLE)}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {rules.penalties.types.map((type) => (
                <button
                  key={type.id}
                  type="button"
                  className="btn min-h-20 text-ring-action"
                  onClick={() => setFlow({ step: "preview", draft: { kind: "penalty", side: flow.side, typeId: type.id } })}
                >
                  {type.label}
                </button>
              ))}
            </div>
          </Step>
        )}

        {flow.step === "preview" && (
          <Preview
            rules={rules}
            corners={corners}
            entries={entries}
            draft={flow.draft}
            onConfirm={() => confirm(flow.draft)}
            onCancel={() => setFlow(IDLE)}
            onAddDetail={(draft) => setFlow({ step: "detail", draft })}
            onAfterblow={(draft) => {
              if (draft.afterblow) {
                const { afterblow: _removed, ...rest } = draft;
                void _removed;
                setFlow({ step: "preview", draft: rest });
              } else if (afterblowKind === "none") {
                setFlow({ step: "preview", draft: { ...draft, afterblow: {} } });
              } else {
                setFlow({ step: "afterblow", draft });
              }
            }}
          />
        )}

        {flow.step === "clock" && (
          <ClockAdjust
            key={state.clock.running ? "running" : "stopped"}
            readingMs={reading}
            limitMs={limitMs}
            running={state.clock.running}
            onCancel={() => setFlow(IDLE)}
            onSet={(newReadingMs, reason) => {
              record({ kind: "clock_set", fromMs: reading, clockMs: newReadingMs, ...(reason ? { reason } : {}) });
              setFlow(IDLE);
            }}
          />
        )}

        {flow.step === "undo" && state.undoableId && (
          <Step title="Take back the last entry?" onCancel={() => setFlow(IDLE)} cancelLabel="Keep it">
            <p className="text-ring-title font-bold">
              {state.suddenDeath && state.suddenDeath.id === state.undoableId
                ? "Sudden death: back to level at time"
                : state.clockSet && state.clockSet.id === state.undoableId
                ? `Clock adjustment: back to ${formatClock(limitMs === null ? state.clockSet.fromMs : Math.max(0, limitMs - state.clockSet.fromMs))}`
                : state.last
                  ? describeScored(rules, state.last, corners)
                  : ""}
            </p>
            <p className="mt-2 text-ring-body text-soft">
              The entry stays in the match record, marked as taken back. The score goes back to what it was before.
            </p>
            <button
              type="button"
              className="btn btn-primary mt-6 min-h-20 w-full text-ring-action sm:w-auto sm:px-12"
              onClick={() => {
                if (state.undoableId) record({ kind: "undo", undoesId: state.undoableId });
                setFlow(IDLE);
              }}
            >
              Undo it
            </button>
          </Step>
        )}

        {flow.step === "finish" && (
          <Step title="Confirm the result" onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
            <p className="text-ring-title font-bold">{describeFinish(rules, decideOutcome(rules, {}, state.score, state.finish), names, corners)}</p>
            <p className="digits mt-2 text-ring-body">
              {corners.red} {state.score.red}, {corners.blue} {state.score.blue}
            </p>
            {!state.finish && (
              <p className="notice notice-warn mt-3 text-ring-body">
                The match has not reached its end under the rules. Only finish it now if the referee has ended it.
              </p>
            )}
            {levelBracketMatch && (
              <p className="notice notice-warn mt-3 text-ring-body" role="alert">
                This match needs a winner: somebody has to go through, or the tie it was made to break would stay. Go back and carry
                on until one fighter is ahead.{" "}
                {suddenDeathOffered
                  ? "Time has run out level, so go to sudden death."
                  : "If time has run out, ask the referee, then use Adjust the clock to put time back."}
              </p>
            )}
            <p className="mt-3 text-ring-body text-soft">Once confirmed, the result is final on this screen and the next match loads.</p>
            <button
              type="button"
              className="btn btn-primary mt-6 min-h-20 w-full text-ring-action sm:w-auto sm:px-12"
              disabled={levelBracketMatch}
              onClick={() => {
                if (state.clock.running) record({ kind: "clock_stop" });
                record({ kind: "result" });
                setFlow(IDLE);
              }}
            >
              Confirm result
            </button>
          </Step>
        )}

        {flow.step === "referee-confirm" && (
          <Step title="Confirm the referee's decision" tone={flow.winner} onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
            <p className="text-ring-title font-bold">
              {describeFinish(rules, decideOutcome(rules, { ending: "refereeDecision", winner: flow.winner }, state.score, state.finish), names, corners)}
            </p>
            <p className="digits mt-2 text-ring-body">
              {corners.red} {state.score.red}, {corners.blue} {state.score.blue}
            </p>
            <p className="mt-3 text-ring-body text-soft">Once confirmed, the result is final on this screen and the next match loads.</p>
            <button
              type="button"
              className="btn btn-primary mt-6 min-h-20 w-full text-ring-action sm:w-auto sm:px-12"
              onClick={() => {
                if (state.clock.running) record({ kind: "clock_stop" });
                record({ kind: "result", ending: "refereeDecision", winner: flow.winner });
                setFlow(IDLE);
              }}
            >
              Confirm result
            </button>
          </Step>
        )}

        {flow.step === "forfeit" && (
          <Step title={`Give the match as a forfeit: ${names[flow.side]} did not appear`} tone={flow.side} onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
            <p className="text-ring-title font-bold">
              {names[otherSide(flow.side)]} ({sideName(otherSide(flow.side), corners)}) will win by forfeit.
            </p>
            <p className="mt-2 text-ring-body text-soft">
              Only do this when the referee has said so. The match is recorded as a forfeit with no score, and the next match
              loads.
            </p>
            <button
              type="button"
              className="btn btn-primary mt-6 min-h-20 w-full text-ring-action sm:w-auto sm:px-12"
              onClick={() => {
                record({ kind: "result", ending: "forfeit", side: flow.side });
                setFlow(IDLE);
              }}
            >
              Confirm the forfeit
            </button>
          </Step>
        )}

        {flow.step === "stop-side" && (
          <Step title="Which fighter cannot continue?" onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
            <SidePicker
              names={names}
              corners={corners}
              onPick={(side) => {
                setNote("");
                setFlow(rules.injury.winner === "refereeChooses" ? { step: "stop-winner", side } : { step: "stop-confirm", side });
              }}
            />
          </Step>
        )}
        {flow.step === "stop-winner" && (
          <Step title="What result did the referee give?" onCancel={() => setFlow({ step: "stop-side" })} cancelLabel="Go back">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
              <button type="button" className="btn btn-red min-h-24 flex-col gap-0 text-ring-title" onClick={() => setFlow({ step: "stop-confirm", side: flow.side, winner: "red" })}>
                {corners.red} wins
                <span className="text-ring-label font-normal">{names.red}</span>
              </button>
              <button type="button" className="btn btn-blue min-h-24 flex-col gap-0 text-ring-title" onClick={() => setFlow({ step: "stop-confirm", side: flow.side, winner: "blue" })}>
                {corners.blue} wins
                <span className="text-ring-label font-normal">{names.blue}</span>
              </button>
              <button type="button" className="btn min-h-24 text-ring-title" onClick={() => setFlow({ step: "stop-confirm", side: flow.side, winner: "draw" })}>
                Draw
              </button>
            </div>
          </Step>
        )}
        {flow.step === "stop-confirm" && (
          <Step title="End the match: a fighter cannot continue" onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
            <p className="text-ring-title font-bold">
              {describeFinish(
                rules,
                decideOutcome(rules, { ending: "couldNotContinue", side: flow.side, winner: flow.winner }, state.score, state.finish),
                names,
                corners,
              )}
            </p>
            <p className="digits mt-2 text-ring-body">
              {corners.red} {state.score.red}, {corners.blue} {state.score.blue}
            </p>
            <label className="label mt-4 text-ring-label" htmlFor="endNote">
              Private note for the organiser (optional)
            </label>
            <textarea
              id="endNote"
              className="field min-h-24"
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
            <p className="hint">Only the organiser can see this. It is never shown on a scoreboard.</p>
            <button
              type="button"
              className="btn btn-primary mt-6 min-h-20 w-full text-ring-action sm:w-auto sm:px-12"
              onClick={() => {
                record({
                  kind: "result",
                  ending: "couldNotContinue",
                  side: flow.side,
                  ...(flow.winner ? { winner: flow.winner } : {}),
                  ...(note.trim() ? { note: note.trim() } : {}),
                });
                setNote("");
                setFlow(IDLE);
              }}
            >
              Confirm and end the match
            </button>
          </Step>
        )}
      </section>

      {call && afterScores}
    </div>
  );
}

// While a hold is on, only the steps that end the match may replace the
// hold panel.
function isHoldStep(flow: Flow): boolean {
  return flow.step !== "stop-side" && flow.step !== "stop-winner" && flow.step !== "stop-confirm";
}

function FighterCard({
  side,
  corner,
  name,
  club,
  score,
  penalties,
  onNotHere,
}: {
  side: Side;
  // What the corner is called: "Red", "Gold".
  corner: string;
  name: string;
  club: string;
  score: number;
  penalties: { calls: number; lastLabel: string | null };
  onNotHere?: () => void;
}) {
  // The second corner is drawn as a mirror of the first, so both scores sit
  // next to the clock in the middle.
  const mirror = side === "blue";
  return (
    <div className={`flex min-w-0 flex-col gap-1 rounded-2xl p-3 md:p-4 ${side === "red" ? "corner-red" : "corner-blue"}`} data-corner={side}>
      <div className={`flex min-h-8 flex-wrap items-center justify-between gap-2 ${mirror ? "flex-row-reverse" : ""}`}>
        <p className="text-ring-label font-bold uppercase tracking-label">{corner}</p>
        {penalties.calls > 0 && (
          <p className="flex items-center gap-1.5 rounded-full bg-ink/85 px-3 py-0.5 text-ring-label font-semibold text-white" data-penalties>
            <Icon name="penalty" className="h-4 w-4 text-danger" />
            Penalties: <span className="digits">{penalties.calls}</span>
            <span className="text-soft">(last: {penalties.lastLabel ?? ""})</span>
          </p>
        )}
      </div>
      <div className={`flex flex-1 items-end justify-between gap-3 ${mirror ? "flex-row-reverse text-right" : ""}`}>
        <div className={`flex min-w-0 flex-col ${mirror ? "items-end" : "items-start"}`}>
          <p className="max-w-full truncate text-xl font-bold md:text-ring-name" title={name}>{name}</p>
          <p className="max-w-full truncate text-ring-label" title={club || undefined}>{club || " "}</p>
          {onNotHere && (
            <button type="button" className="btn btn-small text-ring-label mt-2 border-ink bg-ink/85 text-white hover:border-white" onClick={onNotHere}>
              <Icon name="notHere" className="h-5 w-5 text-danger" />
              Not here
            </button>
          )}
        </div>
        <p className="digits text-6xl font-black leading-none md:text-ring-score [@media(min-width:768px)_and_(max-height:720px)]:text-[6rem]" data-score>
          {score}
        </p>
      </div>
    </div>
  );
}

// One step of entering something: the question, the way back at the top
// right, and the choices below. The way back is always far from the button
// that confirms, which sits at the bottom left.
function Step({
  title,
  tone,
  icon,
  onCancel,
  cancelLabel = "Cancel",
  children,
}: {
  title: string;
  tone?: Side | "info";
  icon?: IconName;
  onCancel: () => void;
  cancelLabel?: string;
  children: React.ReactNode;
}) {
  const border = tone === "red" ? "border-red" : tone === "blue" ? "border-blue" : tone === "info" ? "border-info" : "border-line";
  return (
    <div className={`flex-1 rounded-2xl border-4 bg-panel p-4 shadow-card md:p-5 [@media(min-width:768px)_and_(max-height:720px)]:p-3 ${border}`} data-step-panel>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 [@media(min-width:768px)_and_(max-height:720px)]:mb-2">
        <h2 className="flex min-w-0 items-center gap-3 text-ring-title font-bold">
          {icon && <Icon name={icon} className={`h-7 w-7 ${tone === "info" ? "text-info" : "text-soft"}`} />}
          {title}
        </h2>
        <button type="button" className="btn min-h-14 px-6 text-ring-body" onClick={onCancel}>
          <Icon name="close" className="h-5 w-5" />
          {cancelLabel}
        </button>
      </div>
      {children}
    </div>
  );
}

function SidePicker({ names, corners, onPick }: { names: { red: string; blue: string }; corners: CornerNames; onPick: (side: Side) => void }) {
  return (
    <div className="grid grid-cols-2 gap-6">
      <button type="button" className="btn btn-red min-h-28 flex-col gap-0 text-ring-title" onClick={() => onPick("red")}>
        {corners.red}
        <span className="text-ring-label font-normal">{names.red}</span>
      </button>
      <button type="button" className="btn btn-blue min-h-28 flex-col gap-0 text-ring-title" onClick={() => onPick("blue")}>
        {corners.blue}
        <span className="text-ring-label font-normal">{names.blue}</span>
      </button>
    </div>
  );
}

function HigherChooser({ names, corners, onPick }: { names: { red: string; blue: string }; corners: CornerNames; onPick: (higher: Higher) => void }) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
      <button type="button" className="btn btn-red min-h-24 flex-col gap-0 text-ring-title" onClick={() => onPick("red")}>
        {corners.red}&apos;s hit
        <span className="text-ring-label font-normal">{names.red}</span>
      </button>
      <button type="button" className="btn btn-blue min-h-24 flex-col gap-0 text-ring-title" onClick={() => onPick("blue")}>
        {corners.blue}&apos;s hit
        <span className="text-ring-label font-normal">{names.blue}</span>
      </button>
      <button type="button" className="btn min-h-24 text-ring-title" onClick={() => onPick("equal")}>
        Equal
      </button>
    </div>
  );
}

// The buttons for saying what a hit was, at one of the three levels. Every
// button comes from the rule set: nothing about targets, categories or point
// values is written into this page.
//   only         limit a detail choice to targets that fit a quicker call
//   answersOnly  leave out things that cannot be an afterblow or half a double
function HitChooser({
  rules,
  level,
  only,
  answersOnly,
  onPick,
}: {
  rules: RuleSet;
  level: RecordingLevel;
  only?: Recorded;
  answersOnly?: boolean;
  onPick: (recorded: Recorded) => void;
}) {
  const categories = rules.categories.filter((category) => !answersOnly || category.afterblow);
  const big = "btn min-h-20 flex-col gap-0 text-ring-action md:min-h-28 md:text-ring-name";

  if (level === "points") {
    const values = answersOnly ? [...new Set(categories.map((category) => category.points))].sort((a, b) => b - a) : pointChoices(rules);
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {values.map((value) => (
          <button key={value} type="button" className={big} onClick={() => onPick({ points: value })}>
            {pointsText(value)}
          </button>
        ))}
      </div>
    );
  }

  if (level === "priority") {
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {categories.map((category) => (
          <button key={category.id} type="button" className={big} onClick={() => onPick({ categoryId: category.id })}>
            {category.label}
            <span className="text-ring-label font-normal text-soft">{pointsText(category.points)}</span>
          </button>
        ))}
      </div>
    );
  }

  // Full detail: targets grouped under their category.
  const fits = only ? resolveRecorded(rules, only) : null;
  const groups = categories
    .filter((category) => !fits || (fits.categoryId ? category.id === fits.categoryId : category.points === fits.points))
    .map((category) => ({ category, targets: rules.targets.filter((target) => target.category === category.id) }))
    .filter((group) => group.targets.length > 0);
  if (groups.length === 0) {
    return <p className="text-ring-body text-soft">This rule set lists no targets for that call.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {groups.map(({ category, targets }) => (
        <div key={category.id}>
          <p className="mb-2 text-ring-label font-semibold text-soft">
            {category.label}: {pointsText(category.points)}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {targets.map((target) => (
              <button
                key={target.id}
                type="button"
                className="btn min-h-16 text-ring-body md:min-h-20 md:text-ring-action"
                onClick={() => onPick({ targetId: target.id })}
              >
                {target.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Preview({
  rules,
  corners,
  entries,
  draft,
  onConfirm,
  onCancel,
  onAfterblow,
  onAddDetail,
}: {
  rules: RuleSet;
  corners: CornerNames;
  entries: CurrentMatch["entries"];
  draft: Draft;
  onConfirm: () => void;
  onCancel: () => void;
  onAfterblow: (draft: HitDraft) => void;
  onAddDetail: (draft: HitDraft) => void;
}) {
  const candidate = { ...draft, id: "preview", clockMs: 0 } as ScoringEntry;
  const { before, after, scored } = previewEntry(rules, entries, candidate);
  const hit = draft.kind === "hit" ? resolveRecorded(rules, draft) : null;
  const canAfterblow = draft.kind === "hit" && rules.afterblow.mode !== "none" && Boolean(hit?.afterblow);
  // A quicker call can have its detail added when wanted. It is never needed.
  const canAddDetail =
    draft.kind === "hit" &&
    hit !== null &&
    hit.level !== "detail" &&
    rules.targets.some((target) => {
      const category = rules.categories.find((item) => item.id === target.category);
      return category && (hit.categoryId ? category.id === hit.categoryId : category.points === hit.points);
    });

  return (
    <Step title="Check, then confirm" onCancel={onCancel}>
      <p className="text-ring-title font-bold md:text-ring-name">{describeScored(rules, scored, corners)}</p>
      <p className="digits mt-2 text-ring-body text-soft">
        Score will be {corners.red} {after.score.red}, {corners.blue} {after.score.blue}.
      </p>
      {after.suddenDeath && !before.finish && after.finish && (
        <p className="mt-2 text-ring-body font-bold text-accent">This ends sudden death: {describeFinish(rules, after.finish, undefined, corners)}.</p>
      )}
      {after.suddenDeath && !before.finish && !after.finish && (scored.entry.kind === "double" || (scored.entry.kind === "hit" && scored.entry.afterblow)) && (
        <p className="mt-2 text-ring-body font-bold">In sudden death this scores nothing and the match goes on.</p>
      )}
      <div className="mt-6 flex flex-wrap gap-6 [@media(min-width:768px)_and_(max-height:720px)]:mt-4">
        <button type="button" className="btn btn-primary min-h-24 flex-1 px-10 text-ring-name sm:min-w-72 sm:flex-none md:min-h-32 [@media(min-width:768px)_and_(max-height:720px)]:min-h-24" onClick={onConfirm}>
          <Icon name="check" className="h-8 w-8" />
          Confirm
        </button>
        {canAfterblow && draft.kind === "hit" && (
          <button
            type="button"
            aria-pressed={Boolean(draft.afterblow)}
            className={`btn min-h-24 flex-1 px-8 text-ring-action sm:min-w-56 sm:flex-none md:min-h-32 [@media(min-width:768px)_and_(max-height:720px)]:min-h-24 ${draft.afterblow ? "border-accent" : ""}`}
            onClick={() => onAfterblow(draft)}
          >
            {draft.afterblow ? "Remove afterblow" : "Afterblow"}
          </button>
        )}
        {canAddDetail && draft.kind === "hit" && (
          <button type="button" className="btn min-h-24 flex-1 px-8 text-ring-body sm:flex-none md:min-h-32 [@media(min-width:768px)_and_(max-height:720px)]:min-h-24" onClick={() => onAddDetail(draft)}>
            Add detail
          </button>
        )}
      </div>
    </Step>
  );
}
