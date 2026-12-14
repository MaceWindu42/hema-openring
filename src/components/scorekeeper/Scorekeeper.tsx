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
// The screens it is laid out for, all used at a device scale factor of 1
// (a larger one was not used: the touchscreen and the TV are windows of one
// browser, which would scale both, and it would leave even less room):
//
//   1280 by 800  the Waveshare 10.1 inch, about 150 pixels per inch
//   1280 by 720  the Raspberry Pi Touch Display 2, 7 inch, about 210
//   1024 by 600  cheap 7 inch screens, about 170
//   800 by 480   cheap 7 inch DSI screens, about 133
//   480 by 800   the same turned to portrait, and phones
//
// The page never scrolls on any of them (scripts/scorekeeper-720.mjs checks
// it in every state). Classes for the shorter screens are marked with the
// two variants defined in src/app/globals.css: compact: for a landscape
// screen 720 pixels tall or less, and short: for one 640 or less, which
// wins where both apply. Below 768 wide (portrait, phones) the plain
// classes apply and md: brings the landscape layout in.
//
// Minimum sizes are physical, on the glass: the corner scoring buttons at
// least 15 by 25 mm, every other scoring button, Start or Stop clock,
// Confirm and the way back from a step at least 10 mm tall. On the short
// screens 10 mm is max(3.5rem, 11.2vh) and 15 mm is max(5rem, 16.7vh):
// both short screens are about 86 to 90 mm of glass from top to bottom, so
// 11.2vh is 10 mm on either (67 pixels at 1024 by 600, 54 at 800 by 480,
// where 56 pixels is used, 10.7 mm). These minimums fit at 800 by 480, so
// none of them was relaxed. Rarely used buttons (the header, Not here,
// Adjust clock, Penalty, Medical hold, Finish early) are 48 pixels on the
// short screens instead of the ring table's usual 56: 9.2 mm at 800 by 480
// and 7.2 mm at 1024 by 600, still larger than 56 pixels on the Touch
// Display 2 (6.8 mm).
//
// Real names and clubs are long, so on the short screens a corner card
// keeps the fighter's own name to one line (it is whole on the scoring
// button under it) and its score at 3.5rem, a notice over the scoring
// (time up, sudden death) is one line high, and the last entry may take
// two lines beside the rare buttons, whose icons go. That leaves room for
// every state at 800 by 480 (scripts/scorekeeper-720.mjs checks it with
// long names).
//
// Every step of entering something (which call, check then confirm, a
// penalty, the clock, a medical hold, a final call, finishing, undo, the
// gear check list) takes over the whole screen with a strip of the scores
// and the clock along its top, so its buttons are all on the first screen
// and nothing needs a scroll bar, a keyboard or a mouse.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { callUpLines, idleRingWords, nextInCorner, nextUpShort } from "@/lib/on-deck";
import { gearReady, gearWaitText } from "@/lib/gear-at-ring";
import type { EventClock } from "@/lib/event-days";
import { noCallText, restingText, restSoFarText, waitingForText, type Busy, type Rest } from "@/lib/queue";
import { divisionAndStage } from "@/lib/tournament/stage";
import { cornerNames, lookOr, lookStyle } from "@/lib/look";
import { clockTapCounts } from "@/lib/scoring/clock-tap";
import { describeFinish, describeScored, formatClock, pointsText, resultSavedText, sideName, type CornerNames } from "@/lib/scoring/describe";
import type { RecordingLevel, RuleSet } from "@/lib/scoring/ruleset-schema";
import {
  callEndsAt,
  clockReadingMs,
  computeMatchState,
  decideOutcome,
  isScoringEntry,
  otherSide,
  pointChoices,
  previewEntry,
  resolveRecorded,
  suddenDeathProblem,
  suddenDeathRules,
  type LogEntry,
  type MatchState,
  type Recorded,
  type ScoringEntry,
  type Side,
} from "@/lib/scoring/score";
import { gearStates, type CurrentMatch, type RingView } from "@/lib/ring-view";
import type { SnapshotMatch } from "@/lib/ring-types";
import { OpenRingMark } from "../OpenRingMark";
import { Icon, type IconName } from "../ui/icons";
import { StationSettingsButton, useIsStation } from "../start/StationSettingsButton";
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
  | { step: "referee-confirm"; winner: Side }
  | { step: "record" };

const IDLE: Flow = { step: "idle" };

// The id of the title of the step that takes over the screen.
const STEP_TITLE_ID = "step-title";
// When a step that took over the screen closes or gives way to another
// (Confirm result, then the next match), the buttons that come up under
// the finger ignore taps for this long, so the second tap of a double tap
// (or a touchscreen reporting one touch twice) does not press them. As
// with the clock's guard (clock-tap.ts), nobody means to press the next
// thing this soon.
const STEP_TAP_GUARD_MS = 500;
// 10 mm and 15 mm on the glass on the short screens (see the top of this file).
const TEN_MM = "short:min-h-[max(3.5rem,11.2vh)]";
const FIFTEEN_MM = "short:min-h-[max(5rem,16.7vh)] short:text-ring-title";
// Double, No exchange, Ring-out and Undo: below 768 wide, four in a row
// with the icon over the word.
const OTHER_SCORING =
  "min-h-16 flex-col gap-0 px-1 text-ring-label md:flex-row md:gap-2 md:whitespace-nowrap md:px-5 md:text-ring-body compact:min-h-[84px] short:min-h-[max(3.5rem,11.2vh)] short:px-3";
// Adjust clock, Penalty, Medical hold and Finish early.
const RARE = "min-h-14 flex-col gap-0 px-1 text-ring-label leading-tight md:flex-row md:gap-2 md:whitespace-nowrap md:px-4 short:min-h-12 short:px-2.5";
// In a step: the main statement, the explanation under it, and the button
// that does it.
const LEAD = "text-ring-title font-bold short:text-ring-action";
const MORE = "mt-2 text-ring-body text-soft short:mt-1 short:text-ring-label";
const ACTION = `mt-6 min-h-20 w-full text-ring-action sm:w-auto sm:px-12 compact:mt-4 short:mt-3 ${TEN_MM}`;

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
  // Shown by a ring station's own browser, which has no keyboard or mouse.
  const station = useIsStation();
  const [flow, setFlow] = useState<Flow>(IDLE);
  // The gear check round: open by itself while fighters are still to check
  // and no match is under way, unless the scorekeeper hid it or opened it.
  const [gearListChoice, setGearListChoice] = useState<boolean | null>(null);
  // Start anyway: the match whose fighter is resting that the person at the
  // table asked to start now, while the step asking them to confirm is up.
  const [startEarly, setStartEarly] = useState<string | null>(null);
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
  // The result just confirmed here, said on the next match until it starts
  // (and on the empty ring), so the table sees it was saved. Taking it back
  // is for the desk, which can reopen a match.
  const [savedResult, setSavedResult] = useState<{ fromMatchId: string; text: string } | null>(null);
  if (savedResult && current && current.match.id !== savedResult.fromMatchId && current.state.started) setSavedResult(null);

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
      <Shell ringNumber={ringNumber} station={station} link="connecting" pendingCount={0}>
        <LoadingMatch />
      </Shell>
    );
  }

  if (!ring.snapshot) {
    return (
      <Shell ringNumber={ringNumber} station={station} link={ring.link} slow={ring.slow} pendingCount={ring.pendingCount}>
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
  // not started and no fighter is being called. With a match offered it
  // takes over the screen, with the match's scores and clock in a strip at
  // the top and a large button back to the match; its list scrolls inside.
  // Folded, it is one line under the scores.
  const roundOfGear = view.gearRound ?? [];
  const gearToCheck = gearRoundCounts(roundOfGear).toCheck > 0;
  const callOut = current !== null && !current.state.started && current.state.call !== null && current.state.call !== undefined;
  const gearListOpen = gearToCheck && (gearListChoice ?? (!current || (!current.state.started && !callOut)));
  const waitingOnlyForGearChecks =
    view.skipped.length === 0 && view.resting.length === 0 && (view.gearHeld ?? []).every((item) => item.hold.waiting === "check");
  const gearRound = !gearToCheck ? null : gearListOpen ? (
    <GearRoundPanel round={roundOfGear} record={recordFor} onHide={() => setGearListChoice(false)} mode={current ? "takeover" : "page"} />
  ) : (
    <GearRoundBar round={roundOfGear} onOpen={() => setGearListChoice(true)} />
  );
  // In the strip at the top of a step that takes over the screen, which
  // hides the header: only said when something is not right.
  const linkNote =
    ring.link === "online" && !ring.slow && ring.pendingCount === 0
      ? null
      : ring.link === "online"
        ? ring.slow
          ? "Slow connection"
          : `Sending ${ring.pendingCount}`
        : ring.link === "refused"
          ? "Not signed in"
          : ring.link === "connecting"
            ? "Connecting"
            : `Offline${ring.pendingCount > 0 ? `: ${ring.pendingCount} waiting` : ""}`;

  return (
    <Shell
      ringNumber={ringNumber}
      station={station}
      link={ring.link}
      slow={ring.slow}
      pendingCount={ring.pendingCount}
      title={
        current
          ? { main: divisionAndStage(current.match.division, current.match.stage), detail: current.rules.name, rehearsal: current.match.rehearsal === true }
          : { main: ring.snapshot.tournamentName }
      }
    >
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-1.5 p-1.5 md:gap-4 md:p-4 compact:gap-2 compact:p-3 short:gap-1 short:p-2">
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
            {current.match.rehearsal && (
              <p className="notice notice-info flex items-center gap-3 text-ring-label" role="status" data-rehearsal-notice>
                <Icon name="info" className="h-6 w-6 shrink-0 text-info" />
                Rehearsal: a practice match with made-up fighters. Score it as on the day. Its result is not real and no public screen shows it.
              </p>
            )}
            <Skipped
              skipped={view.skipped}
              resting={view.resting}
              gearHeld={view.gearHeld ?? []}
              offsetMs={ring.offsetMs}
              clock={ring.snapshot.clock}
              offered
              gearRoundShown={gearToCheck}
              onOpenGear={() => setGearListChoice(true)}
              onStartAnyway={setStartEarly}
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
              onDeck={view.onDeck}
              nextShort={nextUpShort(view)}
              gearChecksHere={view.gearChecksHere}
              onOpenGear={() => setGearListChoice(true)}
              afterScores={gearListOpen ? null : gearRound}
              gearPanel={gearListOpen ? gearRound : null}
              linkNote={linkNote}
              station={station}
              savedResult={savedResult && savedResult.fromMatchId !== current.match.id && !current.state.started ? savedResult.text : null}
              onResultSaved={(text) => setSavedResult({ fromMatchId: current.match.id, text })}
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
                    clock={ring.snapshot.clock}
                    offered={false}
                    gearRoundShown={gearToCheck}
                    onOpenGear={() => setGearListChoice(true)}
                    onStartAnyway={setStartEarly}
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
                  <p className="mt-4 text-ring-label text-soft short:mt-2">
                    A match comes back by itself when the rest is over. If the fighter is ready sooner, tap Start anyway.
                  </p>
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
            {savedResult && (
              <p className="notice notice-good mt-6 flex items-center gap-3 text-ring-body" role="status" data-result-saved>
                <Icon name="done" className="h-6 w-6 shrink-0 text-good" />
                <span>{savedResult.text}.</span>
              </p>
            )}
            {!savedResult && ring.snapshot.lastResult && view.finishedHere === 0 && (
              <p className="digits mt-6 text-ring-body">
                Last result: {ring.snapshot.lastResult.text} ({ring.snapshot.lastResult.score.red} to{" "}
                {ring.snapshot.lastResult.score.blue}).
              </p>
            )}
          </div>
        )}
        {(() => {
          // The step stays up only while the fighter is still resting: once
          // the rest is over (or the match was started), it goes by itself.
          const early = startEarly ? view.resting.find((item) => item.match.id === startEarly) : undefined;
          const rules = early ? ring.snapshot.ruleSets[early.match.ruleSetId] : undefined;
          if (!early || !rules) return null;
          return (
            <StartAnyway
              key={early.match.id}
              item={early}
              rules={rules}
              ringNumber={ringNumber}
              serverNow={now + ring.offsetMs}
              offsetMs={ring.offsetMs}
              clock={ring.snapshot.clock}
              restSeconds={ring.snapshot.restSeconds}
              linkNote={linkNote}
              onStart={ring.startAnyway}
              onClose={() => setStartEarly(null)}
            />
          );
        })()}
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
  clock,
  offered,
  gearRoundShown,
  onOpenGear,
  onStartAnyway,
  plain = false,
}: {
  skipped: RingView["skipped"];
  resting: RingView["resting"];
  gearHeld: NonNullable<RingView["gearHeld"]>;
  offsetMs: number;
  // How the event writes clock times (from the ring's picture).
  clock: EventClock | undefined;
  offered: boolean;
  // The gear check round is on the screen, open or folded to one line: it
  // says who is still to check, so the line about it here is left out.
  gearRoundShown: boolean;
  onOpenGear: () => void;
  // Start anyway beside a fighter who is resting: asks to start that match.
  onStartAnyway: (matchId: string) => void;
  // Inside "Nothing on this ring can start yet": the lines alone, with no
  // warning box round them.
  plain?: boolean;
}) {
  const toCheck = gearRoundShown ? [] : gearHeld.filter((item) => item.hold.waiting === "check");
  const atTable = gearHeld.filter((item) => item.hold.waiting !== "check");
  if (skipped.length === 0 && resting.length === 0 && atTable.length === 0 && toCheck.length === 0) return null;
  return (
    <div className={plain ? "flex flex-col gap-2" : "notice notice-warn flex flex-col gap-1 max-md:py-2 short:py-1"} role="status">
      {skipped.map(({ match, busy }) => (
        <p key={match.id} className="text-ring-body short:truncate short:text-ring-label">
          <span className="font-bold">{waitingForText(busy)}.</span> {match.red.name} against {match.blue.name} keeps its place and
          comes back as soon as both fighters are free.
        </p>
      ))}
      {resting.map(({ match, rest }) => (
        <div key={match.id} className="flex items-center justify-between gap-3" data-resting={match.id}>
          {/* Above an offered match upright (below 768 wide), only who rests and
              until when: the rest would push the scoring off the screen. */}
          <p className="min-w-0 flex-1 text-ring-body max-md:text-ring-label short:truncate short:text-ring-label">
            <span className="font-bold">{restingText(rest, offsetMs, clock)}.</span>
            <span className={plain ? undefined : "max-md:hidden"}>
              {" "}
              {match.red.name} against {match.blue.name} keeps its place and comes back by itself when the rest is over.
            </span>
          </p>
          <button type="button" className="btn btn-small shrink-0 text-ring-label max-md:min-h-12 short:min-h-12" onClick={() => onStartAnyway(match.id)} data-start-anyway>
            <Icon name="start" className="h-5 w-5" />
            Start anyway
          </button>
        </div>
      ))}
      {atTable.map(({ match, hold }) => (
        <p key={match.id} className="text-ring-body short:truncate short:text-ring-label" data-gear-held={match.id}>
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
      {offered && <p className="mt-1 text-ring-label text-soft max-md:hidden short:hidden">Meanwhile, the next match that can start now is below.</p>}
    </div>
  );
}

function Shell({
  ringNumber,
  station,
  link,
  slow = false,
  pendingCount,
  title,
  children,
}: {
  ringNumber: number;
  station: boolean;
  link: LinkState;
  slow?: boolean;
  pendingCount: number;
  // What is on at this ring: the division and stage, then the rule set,
  // and whether it is the rehearsal's practice match.
  title?: { main: string; detail?: string; rehearsal?: boolean };
  children?: React.ReactNode;
}) {
  // Opens this ring's scoreboard in its own window, ready to drag onto a
  // second screen such as a TV. The address is relative, so it always points
  // at the server this page came from.
  const openBoard = () => {
    window.open(`/ring/${ringNumber}/board`, `scoreboard-ring-${ringNumber}`, "popup=yes,width=1280,height=720");
  };
  // The ring number, the connection and the two buttons (three on a ring
  // station, with its Settings) always show in full. The division and stage take what room is left (cut short with
  // "..." only when even that does not fit), and the rule set's name only
  // shows on a screen 1280 wide or more. Below that the scoreboard button
  // says "Scoreboard", and on a screen narrower than 768 (a 7 inch screen
  // turned to portrait, a phone) the buttons go to a second line and the
  // scoreboard and Settings buttons are their icons alone.
  return (
    <div className="ring-ui flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-panel px-2 py-1 md:gap-x-4 md:px-4 md:py-2 compact:py-1 short:gap-x-2 short:px-2">
        <div className="flex shrink-0 items-center gap-3">
          <OpenRingMark className="h-9 w-9 max-xl:hidden" />
          <p className="digits whitespace-nowrap text-ring-title font-bold">Ring {ringNumber}</p>
        </div>
        {title && (
          <p
            className="min-w-24 flex-1 basis-0 truncate text-ring-label text-soft"
            title={title.detail ? `${title.main} · ${title.detail}` : title.main}
            data-ring-title
          >
            {title.rehearsal && (
              <span className="mr-2 inline-flex items-center rounded-full border border-info bg-info-soft px-2 py-0.5 font-semibold text-white" data-rehearsal-label>
                Rehearsal
              </span>
            )}
            {title.main}
            {title.detail && <span className="max-xl:hidden"> · {title.detail}</span>}
          </p>
        )}
        <div className="ml-auto flex items-center justify-end gap-2">
          <LinkPill link={link} slow={slow} pendingCount={pendingCount} />
          {/* Not on a ring station: its TV shows the scoreboard by itself,
              and a scoreboard window would cover this page on a
              touchscreen with no keyboard. */}
          {!station && (
          <button
            type="button"
            className="btn btn-small whitespace-nowrap text-ring-label short:min-h-12 max-md:min-h-12"
            onClick={openBoard}
            aria-label="Open the scoreboard"
            title="Opens this ring's scoreboard in a new window, ready to drag onto the TV"
          >
            <Icon name="screen" className="h-5 w-5" />
            <span className="max-md:hidden xl:hidden">Scoreboard</span>
            <span className="max-xl:hidden">Open the scoreboard</span>
          </button>
          )}
          <Link href="/start?change=1" className="btn btn-small whitespace-nowrap text-ring-label short:min-h-12 max-md:min-h-12">
            <Icon name="rings" className="h-5 w-5" />
            Change ring
          </Link>
          {/* Only on a ring station: its own settings, at any time. */}
          <StationSettingsButton look="header" station={station} />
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
    <p className={`flex min-h-12 items-center gap-2 rounded-full border-2 px-4 text-ring-label font-semibold short:px-3 max-md:px-3 ${look}`} role="status" data-link={link}>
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
  onDeck,
  nextShort,
  gearChecksHere,
  onOpenGear,
  afterScores,
  gearPanel,
  linkNote,
  station,
  savedResult,
  onResultSaved,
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
  // The next match that could start here, for the "Next" line in each
  // corner card, and the short reason when there is none.
  onDeck: SnapshotMatch | null;
  nextShort: readonly [string, string] | null;
  gearChecksHere?: ReadonlyMap<string, boolean>;
  onOpenGear: () => void;
  // Shown just under the scores: the gear check round folded to one line.
  afterScores?: React.ReactNode;
  // The gear check round's list, open: it takes over the screen.
  gearPanel?: React.ReactNode;
  // A word about the connection for the strip over a step, or null.
  linkNote: string | null;
  // Shown by a ring station's own browser, which has no keyboard.
  station: boolean;
  // "Result saved: ..." for the match before this one, until this one
  // starts, or null.
  savedResult: string | null;
  onResultSaved: (text: string) => void;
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
  // Start clock and Stop clock: a second tap of a quick double tap is
  // ignored, or it would undo the first (see clock-tap.ts).
  const lastClockTap = useRef<number | null>(null);
  const tapClock = useCallback(
    (kind: "clock_start" | "clock_stop") => {
      const at = performance.now();
      if (!clockTapCounts(lastClockTap.current, at)) return;
      lastClockTap.current = at;
      record({ kind });
    },
    [record],
  );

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
  // Sudden death has run its course with nobody winning: the referee decides.
  const refereeDecides = suddenDeathExhausted !== null && !state.finish;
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
  // Confirms the result, and tells the next match's screen what was saved.
  const saveResult = (entry: Extract<NewEntry, { kind: "result" }>) => {
    if (record(entry)) onResultSaved(resultSavedText(decideOutcome(rules, entry, state.score, state.finish), names, state.score));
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

  // What the clock shows under its digits, and in which colour.
  const clockLabel = state.onHold
    ? "Medical hold"
    : state.phase === "overtime"
      ? "Overtime"
      : state.phase === "suddenDeath" || state.suddenDeath
        ? "Sudden death"
        : state.timeUp
          ? "Time is up"
          : limitMs === null
            ? "Time gone"
            : "Time left";
  // In sudden death with no limit of its own, the clock counts up.
  const clockCountsSuddenDeath = !state.onHold && state.phase !== "overtime" && state.suddenDeath !== null && limitMs === null;
  const clockLabelTone = state.onHold
    ? `font-bold ${STATE_TONE_CLASSES[MATCH_STATE_TONE.medicalHold].text}`
    : state.phase === "suddenDeath"
      ? `font-bold ${STATE_TONE_CLASSES[MATCH_STATE_TONE.suddenDeath].text}`
      : state.timeUp
        ? `font-bold ${STATE_TONE_CLASSES[MATCH_STATE_TONE.timeUp].text}`
        : "text-soft";
  const clockDigitsTone = state.onHold ? "text-info" : state.timeUp ? "text-accent" : "";

  // The step being entered, if any. It takes over the screen (see Takeover
  // below), so only one is ever shown. The order matters only for the
  // steps that end a match during a medical hold, which come first.
  const step: React.ReactNode = (() => {
    if (flow.step === "stop-side") {
      return (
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
      );
    }
    if (flow.step === "stop-winner") {
      return (
        <Step title="What result did the referee give?" onCancel={() => setFlow({ step: "stop-side" })} cancelLabel="Go back">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 short:gap-4" data-step-choices>
            <button type="button" className={`btn btn-red min-h-24 flex-col gap-0 text-ring-title ${TEN_MM}`} onClick={() => setFlow({ step: "stop-confirm", side: flow.side, winner: "red" })}>
              {corners.red} wins
              <span className="text-ring-label font-normal">{names.red}</span>
            </button>
            <button type="button" className={`btn btn-blue min-h-24 flex-col gap-0 text-ring-title ${TEN_MM}`} onClick={() => setFlow({ step: "stop-confirm", side: flow.side, winner: "blue" })}>
              {corners.blue} wins
              <span className="text-ring-label font-normal">{names.blue}</span>
            </button>
            <button type="button" className={`btn min-h-24 text-ring-title ${TEN_MM}`} onClick={() => setFlow({ step: "stop-confirm", side: flow.side, winner: "draw" })}>
              Draw
            </button>
          </div>
        </Step>
      );
    }
    if (flow.step === "stop-confirm") {
      return (
        <Step title="End the match: a fighter cannot continue" onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
          <p className={LEAD}>
            {describeFinish(
              rules,
              decideOutcome(rules, { ending: "couldNotContinue", side: flow.side, winner: flow.winner }, state.score, state.finish),
              names,
              corners,
            )}
          </p>
          <p className="digits mt-2 text-ring-body short:mt-0">
            {corners.red} {state.score.red}, {corners.blue} {state.score.blue}
          </p>
          {/* A ring station has no keyboard to type a note with. */}
          {!station && (
            <>
              <label className="label mt-4 text-ring-label short:mt-2" htmlFor="endNote">
                Private note for the organiser (optional)
              </label>
              <textarea
                id="endNote"
                className="field min-h-24 short:min-h-12"
                value={note}
                maxLength={500}
                onChange={(event) => setNote(event.target.value)}
              />
              <p className="hint short:hidden">Only the organiser can see this. It is never shown on a scoreboard.</p>
            </>
          )}
          <button
            type="button"
            className={`btn btn-primary ${ACTION}`}
            onClick={() => {
              saveResult({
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
      );
    }
    if (state.onHold) {
      return (
        <Step title="Medical hold" tone="info" icon="medical" onCancel={() => { record({ kind: "hold_end" }); setFlow(IDLE); }} cancelLabel="Resume the match">
          {state.holdSince !== null && (
            <p className={LEAD} data-hold-time>
              On hold for <span className="digits">{formatClock(Math.max(0, now - state.holdSince))}</span>
            </p>
          )}
          <p className="mt-1 text-ring-body short:text-ring-label">The clock is stopped and scoring is paused. The scoreboard shows that the match is on hold.</p>
          <p className={MORE}>
            When the fighter is ready, tap Resume the match, then start the clock. If a fighter cannot carry on, end the match
            here.
          </p>
          <button type="button" className={`btn btn-danger px-8 ${ACTION}`} onClick={() => setFlow({ step: "stop-side" })}>
            <Icon name="medical" className="h-6 w-6" />
            A fighter cannot continue
          </button>
        </Step>
      );
    }
    if (flow.step === "busy" && unchecked) {
      return (
        <Step title={`${names[flow.side]} may be on another ring`} tone={flow.side} onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
          <p className={LEAD}>{noCallText(unchecked)}</p>
          <p className={MORE}>
            This screen is offline, so it cannot check whether that match has finished. Wait for the fighter, or carry on with
            another match once the connection is back.
          </p>
        </Step>
      );
    }
    if (flow.step === "hit") {
      return (
        <Step
          title={`${sideName(flow.side, corners)} scored: ${level === "points" ? "how many points?" : level === "priority" ? "which call?" : "what was hit?"}`}
          tone={flow.side}
          onCancel={() => setFlow(IDLE)}
        >
          {rules.modifiers.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-3 short:mb-2">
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
      );
    }
    if (flow.step === "detail") {
      return (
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
      );
    }
    if (flow.step === "afterblow") {
      return (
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
      );
    }
    if (flow.step === "double-red") {
      return (
        <Step title={`Double: what was ${corners.red}'s hit?`} tone="red" onCancel={() => setFlow(IDLE)}>
          <HitChooser rules={rules} level={level} answersOnly onPick={(red) => setFlow({ step: "double-blue", red })} />
        </Step>
      );
    }
    if (flow.step === "double-blue") {
      return (
        <Step title={`Double: what was ${corners.blue}'s hit?`} tone="blue" onCancel={() => setFlow(IDLE)}>
          <HitChooser
            rules={rules}
            level={level}
            answersOnly
            onPick={(blue) => setFlow({ step: "preview", draft: { kind: "double", red: flow.red, blue } })}
          />
        </Step>
      );
    }
    if (flow.step === "double-higher") {
      return (
        <Step title="Double: whose hit was the higher priority?" onCancel={() => setFlow(IDLE)}>
          <HigherChooser names={names} corners={corners} onPick={(higher) => setFlow({ step: "preview", draft: { kind: "double", higher } })} />
        </Step>
      );
    }
    if (flow.step === "ring-out") {
      return (
        <Step title="Ring-out: who stepped out?" onCancel={() => setFlow(IDLE)}>
          <SidePicker names={names} corners={corners} onPick={(side) => setFlow({ step: "preview", draft: { kind: "ring_out", side } })} />
        </Step>
      );
    }
    if (flow.step === "penalty-side") {
      return (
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
      );
    }
    if (flow.step === "penalty-type") {
      return (
        <Step title={`Penalty against ${sideName(flow.side, corners)}: which one?`} tone={flow.side} onCancel={() => setFlow(IDLE)}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-step-choices>
            {rules.penalties.types.map((type) => (
              <button
                key={type.id}
                type="button"
                className={`btn min-h-20 text-ring-action ${TEN_MM}`}
                onClick={() => setFlow({ step: "preview", draft: { kind: "penalty", side: flow.side, typeId: type.id } })}
              >
                {type.label}
              </button>
            ))}
          </div>
        </Step>
      );
    }
    if (flow.step === "preview") {
      return (
        <Preview
          rules={rules}
          corners={corners}
          entries={entries}
          draft={flow.draft}
          onConfirm={() => confirm(flow.draft)}
          onCancel={() => setFlow(IDLE)}
          onAddDetail={(draft) => setFlow({ step: "detail", draft })}
          onChange={(draft) => setFlow({ step: "preview", draft })}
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
      );
    }
    if (flow.step === "clock") {
      return (
        <ClockAdjust
          key={state.clock.running ? "running" : "stopped"}
          readingMs={reading}
          limitMs={limitMs}
          running={state.clock.running}
          station={station}
          onStop={() => tapClock("clock_stop")}
          onCancel={() => setFlow(IDLE)}
          onSet={(newReadingMs, reason) => {
            record({ kind: "clock_set", fromMs: reading, clockMs: newReadingMs, ...(reason ? { reason } : {}) });
            setFlow(IDLE);
          }}
        />
      );
    }
    if (flow.step === "undo" && state.undoableId) {
      return (
        <Step title="Take back the last entry?" onCancel={() => setFlow(IDLE)} cancelLabel="Keep it">
          <p className={LEAD}>
            {state.suddenDeath && state.suddenDeath.id === state.undoableId
              ? "Sudden death: back to level at time"
              : state.clockSet && state.clockSet.id === state.undoableId
              ? `Clock adjustment: back to ${formatClock(limitMs === null ? state.clockSet.fromMs : Math.max(0, limitMs - state.clockSet.fromMs))}`
              : state.last
                ? describeScored(rules, state.last, corners)
                : ""}
          </p>
          <p className={MORE}>The entry stays in the match record, marked as taken back. The score goes back to what it was before.</p>
          <button
            type="button"
            className={`btn btn-primary ${ACTION}`}
            onClick={() => {
              if (state.undoableId) record({ kind: "undo", undoesId: state.undoableId });
              setFlow(IDLE);
            }}
          >
            Undo it
          </button>
        </Step>
      );
    }
    if (flow.step === "finish") {
      return (
        <Step title="Confirm the result" onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
          <p className={LEAD}>{describeFinish(rules, decideOutcome(rules, {}, state.score, state.finish), names, corners)}</p>
          <p className="digits mt-2 text-ring-body short:mt-0">
            {corners.red} {state.score.red}, {corners.blue} {state.score.blue}
          </p>
          {!state.finish && (
            <p className="notice notice-warn mt-3 text-ring-body short:mt-2 short:py-1 short:text-ring-label">
              The match has not reached its end under the rules. Only finish it now if the referee has ended it.
            </p>
          )}
          {levelBracketMatch && (
            <p className="notice notice-warn mt-3 text-ring-body short:mt-2 short:py-1 short:text-ring-label" role="alert">
              This match needs a winner: somebody has to go through, or the tie it was made to break would stay. Go back and carry
              on until one fighter is ahead.{" "}
              {suddenDeathOffered
                ? "Time has run out level, so go to sudden death."
                : "If time has run out, ask the referee, then use Adjust the clock to put time back."}
            </p>
          )}
          <p className="mt-3 text-ring-body text-soft short:mt-1 short:text-ring-label">Once confirmed, the result is final on this screen and the next match loads.</p>
          <button
            type="button"
            className={`btn btn-primary ${ACTION}`}
            disabled={levelBracketMatch}
            onClick={() => {
              if (state.clock.running) record({ kind: "clock_stop" });
              saveResult({ kind: "result" });
              setFlow(IDLE);
            }}
          >
            Confirm result
          </button>
        </Step>
      );
    }
    if (flow.step === "referee-confirm") {
      return (
        <Step title="Confirm the referee's decision" tone={flow.winner} onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
          <p className={LEAD}>
            {describeFinish(rules, decideOutcome(rules, { ending: "refereeDecision", winner: flow.winner }, state.score, state.finish), names, corners)}
          </p>
          <p className="digits mt-2 text-ring-body short:mt-0">
            {corners.red} {state.score.red}, {corners.blue} {state.score.blue}
          </p>
          <p className="mt-3 text-ring-body text-soft short:mt-1 short:text-ring-label">Once confirmed, the result is final on this screen and the next match loads.</p>
          <button
            type="button"
            className={`btn btn-primary ${ACTION}`}
            onClick={() => {
              if (state.clock.running) record({ kind: "clock_stop" });
              saveResult({ kind: "result", ending: "refereeDecision", winner: flow.winner });
              setFlow(IDLE);
            }}
          >
            Confirm result
          </button>
        </Step>
      );
    }
    if (flow.step === "forfeit") {
      return (
        <Step title={`Give the match as a forfeit: ${names[flow.side]} did not appear`} tone={flow.side} onCancel={() => setFlow(IDLE)} cancelLabel="Go back">
          <p className={LEAD}>
            {names[otherSide(flow.side)]} ({sideName(otherSide(flow.side), corners)}) will win by forfeit.
          </p>
          <p className={MORE}>
            Only do this when the referee has said so. The match is recorded as a forfeit with no score, and the next match
            loads.
          </p>
          <button
            type="button"
            className={`btn btn-primary ${ACTION}`}
            onClick={() => {
              saveResult({ kind: "result", ending: "forfeit", side: flow.side });
              setFlow(IDLE);
            }}
          >
            Confirm the forfeit
          </button>
        </Step>
      );
    }
    if (flow.step === "record") {
      return (
        <Step title="This match and what's next" onCancel={() => setFlow(IDLE)} cancelLabel="Back">
          <MatchRecord lines={recordLines(rules, entries, state, corners)} doubles={state.doubles} callUp={callUp} />
        </Step>
      );
    }
    if (call && flow.step === "idle") {
      return (
        <Step
          title={`Final call: ${names[call.side]} to ring ${ringNumber}`}
          tone={call.side}
          onCancel={() => record({ kind: "call_end" })}
          cancelLabel={`${names[call.side]} is here: cancel the call`}
        >
          {callLeftMs === null ? (
            <p className={LEAD}>
              Called <span className="digits">{formatClock(call.at === null ? 0 : Math.max(0, now - call.at))}</span> ago. This rule set
              gives the call no set time.
            </p>
          ) : callRunOut ? (
            <p className={`${LEAD} text-accent`}>The call has run out.</p>
          ) : (
            <p className={LEAD}>
              Time left to appear: <span className="digits text-ring-clock font-black short:text-[3rem]">{formatClock(callLeftMs + 999)}</span>
            </p>
          )}
          <p className={MORE}>
            The call is showing on the overview screens and on the live page. If {names[call.side]} arrives, cancel the call and
            start the match as usual.{" "}
            {callRunOut
              ? "If not, the referee can now give the match as a forfeit."
              : "The forfeit can be confirmed when the time runs out. It is never given automatically."}
          </p>
          <button
            type="button"
            className={`btn btn-danger ${ACTION}`}
            disabled={!callRunOut}
            onClick={() => setFlow({ step: "forfeit", side: call.side })}
          >
            Give the match as a forfeit
          </button>
        </Step>
      );
    }
    return null;
  })();
  const takeover = step ?? gearPanel ?? null;
  // Which screen is taking over, if any, to notice when it closes or
  // changes (see STEP_TAP_GUARD_MS).
  const takeoverKey = step ? `${match.id}:${flow.step === "idle" ? (state.onHold ? "hold" : call ? "call" : "step") : flow.step}` : gearPanel ? `${match.id}:gear` : null;
  const lastTakeover = useRef<string | null>(takeoverKey);
  const [shielded, setShielded] = useState(false);
  useEffect(() => {
    const before = lastTakeover.current;
    lastTakeover.current = takeoverKey;
    // Opening a step from the match screen needs no guard: nothing there
    // confirms anything by itself.
    if (before === null || before === takeoverKey) return;
    setShielded(true);
    // Always runs out, even if another step opens meanwhile.
    window.setTimeout(() => setShielded(false), STEP_TAP_GUARD_MS);
  }, [takeoverKey]);
  const lastText = state.last ? `Last: ${describeScored(rules, state.last, corners)}` : "Nothing entered yet.";

  return (
    <div className="contents" style={lookStyle(look)}>
      {/* Scores and clock */}
      <section className="grid grid-cols-2 gap-1.5 md:grid-cols-[minmax(0,1fr)_16rem_minmax(0,1fr)] md:gap-4 compact:gap-2 short:grid-cols-[minmax(0,1fr)_13rem_minmax(0,1fr)] short:gap-1">
        <FighterCard
          side="red"
          corner={corners.red}
          name={match.red.name}
          club={match.red.club}
          score={state.score.red}
          penalties={state.penalties.red}
          onNotHere={canMarkNotHere ? () => notHere("red") : undefined}
          next={nextLine(onDeck, nextShort, "red")}
        />
        <div className="order-last col-span-2 flex flex-row items-center justify-between gap-3 rounded-2xl border border-line bg-panel p-2 shadow-card md:order-none md:col-span-1 md:flex-col md:justify-center md:gap-2 md:p-3 compact:justify-between compact:p-2 short:gap-1.5 short:p-1.5">
          <div className="flex items-center gap-2 text-left md:block md:text-center short:flex short:w-full short:items-center short:justify-center short:gap-2 short:text-left">
            <p
              className={`digits text-[3rem] font-black leading-none md:text-ring-clock compact:text-[4rem] short:text-[2.75rem] ${clockDigitsTone}`}
              aria-label="Match clock"
              data-clock
            >
              {formatClock(shown)}
            </p>
            <p className={`text-ring-label leading-tight md:mt-1 short:mt-0 ${clockLabelTone}`}>
              {clockLabel}
              {/* Too long beside the clock on a short or narrow screen,
                  where the clock counting up says it. */}
              {clockCountsSuddenDeath && <span className="max-md:hidden short:hidden">: time so far</span>}
            </p>
          </div>
          {state.clock.running ? (
            <button type="button" className={`btn min-h-14 flex-1 whitespace-nowrap text-ring-action md:min-h-16 md:w-full md:flex-none compact:min-h-[84px] short:text-ring-body ${TEN_MM}`} onClick={() => tapClock("clock_stop")}>
              <Icon name="stop" className="h-6 w-6" />
              Stop clock
            </button>
          ) : (
            // Not the primary button while a result waits to be confirmed
            // or the referee decides: that is the next thing to press then.
            <button
              type="button"
              className={`btn ${state.finish || refereeDecides ? "" : "btn-primary"} min-h-14 flex-1 whitespace-nowrap text-ring-action md:min-h-16 md:w-full md:flex-none compact:min-h-[84px] short:text-ring-body ${TEN_MM}`}
              disabled={!canStartClock}
              onClick={() => tapClock("clock_start")}
            >
              <Icon name="start" className="h-6 w-6" />
              Start clock
            </button>
          )}
        </div>
        <FighterCard
          side="blue"
          corner={corners.blue}
          name={match.blue.name}
          club={match.blue.club}
          score={state.score.blue}
          penalties={state.penalties.blue}
          onNotHere={canMarkNotHere ? () => notHere("blue") : undefined}
          next={nextLine(onDeck, nextShort, "blue")}
        />
      </section>

      {afterScores}

      {/* What to enter next */}
      <section className="flex flex-1 flex-col gap-1.5 md:gap-4 compact:gap-2 short:gap-1">
        {unchecked && !step && (
          <p className="notice notice-warn text-ring-body short:py-1 short:text-ring-label" role="alert">
            When this screen last heard from the server, {unchecked.name} was fighting on ring {unchecked.ringNumber}. This screen is
            offline and cannot check. Start this match only if both fighters are here.
          </p>
        )}

        {!step && gearBlocks && gearWaitingFor && (
          <div className="notice notice-warn flex flex-wrap items-center justify-between gap-3 short:py-1" data-gear-waiting-next>
            <p className="flex items-center gap-3 text-ring-body font-bold">
              <Icon name="gear" className="h-6 w-6 text-warn" />
              {gear?.[gearWaitingFor] === "held"
                ? gearWaitText({ name: names[gearWaitingFor], waiting: "table" })
                : gearWaitText({ name: names[gearWaitingFor], waiting: "check" })}
            </p>
            <button type="button" className="btn btn-small text-ring-label short:min-h-12" onClick={onOpenGear}>
              <Icon name="gear" className="h-5 w-5" />
              Open the gear check list
            </button>
          </div>
        )}

        {!step && !gearBlocks && (
          <>
            {savedResult && (
              <p className="notice notice-good flex min-w-0 items-center gap-3 py-2 text-ring-body max-md:text-ring-label compact:py-1 short:text-ring-label" role="status" data-result-saved>
                <Icon name="done" className="h-6 w-6 shrink-0 text-good" />
                <span className="min-w-0 truncate" title={savedResult}>
                  {savedResult}.
                </span>
              </p>
            )}
            {suddenDeathOffered && (
              <div className="notice flex flex-wrap items-center justify-between gap-3 border-accent bg-accent-soft max-md:py-1.5 compact:py-1" data-sudden-death-offer>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-ring-body font-bold md:text-ring-title short:text-ring-body">
                    <Icon name="suddenDeath" className="h-6 w-6 shrink-0 text-accent" />
                    {/* Upright (below 768 wide) the button sits beside a
                        shorter heading, and the rule is left for the
                        sudden death line that follows. */}
                    <span className="max-md:hidden">{fromTheStart ? "This tie-break is a sudden death match" : "Level at time. Go to sudden death"}</span>
                    <span className="md:hidden">{fromTheStart ? "Tie-break" : "Level at time"}</span>
                  </p>
                  <p className="text-ring-label text-soft max-md:hidden short:line-clamp-1 short:leading-snug">
                    The first clean exchange wins: a hit with no afterblow. Doubles and afterblows score nothing and the match goes on.
                    {fromTheStart ? " Starting sudden death also starts the clock." : " Start the clock when the referee says fight."}
                  </p>
                </div>
                <button
                  type="button"
                  className={`btn btn-primary attention min-h-14 px-4 text-ring-body md:min-h-16 md:px-8 md:text-ring-action compact:min-h-[84px] ${TEN_MM}`}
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
              <p className="notice flex items-center gap-3 border-accent bg-accent-soft text-ring-body font-bold max-md:py-1.5 max-md:text-ring-label short:py-1 short:text-ring-label" role="status" data-sudden-death>
                <Icon name="suddenDeath" className="h-6 w-6 shrink-0 text-accent" />
                Sudden death: the first clean exchange wins.
                {state.suddenDeath && state.suddenDeath.doubles > 0
                  ? ` Doubles in sudden death: ${state.suddenDeath.doubles}${suddenDeathRules(rules).doublesLimit !== null ? ` of ${suddenDeathRules(rules).doublesLimit}` : ""}.`
                  : ""}
              </p>
            )}
            {refereeDecides && (
              <p className="notice flex items-center gap-3 border-accent bg-accent-soft text-ring-body font-bold max-md:py-1.5 md:text-ring-title compact:py-1 short:text-ring-body" role="alert" data-referee-decides>
                <Icon name="suddenDeath" className="h-6 w-6 shrink-0 text-accent" />
                {suddenDeathExhausted === "doubles"
                  ? "Doubles limit reached in sudden death. The referee decides the winner."
                  : "Sudden death time is up. The referee decides the winner."}
              </p>
            )}
            {state.finish && !suddenDeathOffered && (
              <div className="notice flex items-center justify-between gap-3 border-accent bg-accent-soft max-md:py-1.5 md:flex-wrap compact:py-1" data-finish-offer>
                <p className="flex min-w-0 flex-1 items-center gap-3 text-ring-body font-bold md:text-ring-title short:text-ring-body">
                  <Icon name="done" className="h-7 w-7 shrink-0 text-accent" />
                  {/* Upright (below 768 wide) with the corner's name only, so
                      it is not four lines tall; the step that confirms it
                      names the fighters. */}
                  <span className="max-md:hidden">{describeFinish(rules, state.finish, names, corners)}</span>
                  <span className="md:hidden">{describeFinish(rules, state.finish, undefined, corners)}</span>
                </p>
                <button type="button" className={`btn btn-primary attention min-h-14 shrink-0 px-4 text-ring-body md:min-h-16 md:px-8 md:text-ring-action compact:min-h-[84px] ${TEN_MM}`} onClick={() => setFlow({ step: "finish" })}>
                  Confirm result
                </button>
              </div>
            )}
            {/* Scoring: the two corners, far apart, then the other exchanges.
                The corners grow to fill what is left of the screen. Once
                sudden death has run its course nothing more scores, so the
                referee's decision takes their place. */}
            {refereeDecides ? (
              <div className="grid flex-1 grid-cols-2 gap-4 md:gap-6 compact:gap-4" data-referee-choice>
                {(["red", "blue"] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    className={`btn ${side === "red" ? "btn-red" : "btn-blue"} min-h-24 flex-col gap-1 rounded-2xl text-ring-title md:min-h-32 md:text-ring-name compact:min-h-[128px] ${FIFTEEN_MM}`}
                    onClick={() => setFlow({ step: "referee-confirm", winner: side })}
                  >
                    {corners[side]} wins
                    <span className="max-w-full truncate text-ring-label font-normal" title={names[side]}>{names[side]}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid flex-1 grid-cols-2 gap-4 md:gap-6 compact:gap-4" data-scoring>
                <button
                  type="button"
                  className={`btn btn-red min-h-24 flex-col gap-1 rounded-2xl text-ring-title md:min-h-32 md:text-ring-name compact:min-h-[128px] ${FIFTEEN_MM}`}
                  onClick={() => start({ step: "hit", side: "red", modifiers: [] })}
                >
                  {corners.red} scored
                  <span className="max-w-full truncate text-ring-label font-normal" title={match.red.name}>{match.red.name}</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-blue min-h-24 flex-col gap-1 rounded-2xl text-ring-title md:min-h-32 md:text-ring-name compact:min-h-[128px] ${FIFTEEN_MM}`}
                  onClick={() => start({ step: "hit", side: "blue", modifiers: [] })}
                >
                  {corners.blue} scored
                  <span className="max-w-full truncate text-ring-label font-normal" title={match.blue.name}>{match.blue.name}</span>
                </button>
              </div>
            )}
            <div className="grid grid-cols-4 gap-2 md:gap-3">
              <button
                type="button"
                className={`btn ${OTHER_SCORING}`}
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
                className={`btn ${OTHER_SCORING}`}
                onClick={() => start({ step: "preview", draft: { kind: "no_exchange" } })}
              >
                <Icon name="noExchange" className="h-6 w-6" />
                No exchange
              </button>
              <button type="button" className={`btn ${OTHER_SCORING}`} onClick={() => start({ step: "ring-out" })}>
                <Icon name="ringOut" className="h-6 w-6" />
                Ring-out
              </button>
              <button type="button" className={`btn ${OTHER_SCORING}`} disabled={!state.undoableId} onClick={() => setFlow({ step: "undo" })}>
                <Icon name="undo" className="h-6 w-6" />
                Undo
              </button>
            </div>

            {/* Rarely wanted, set apart by a line so a hurried tap lands on
                scoring instead. On a screen 768 wide or more: one row, with
                the last entry and who is on deck on the left. Below 1280
                wide the buttons say less ("Medical", "Finish early"); the
                full words stay their names for screen readers. */}
            <div className="flex flex-col gap-1.5 border-t border-line pt-1.5 md:flex-row-reverse md:items-center md:gap-4 md:pt-2 short:gap-2 short:pt-1.5">
              <div className="grid grid-cols-4 gap-2 md:flex md:flex-nowrap md:items-center md:gap-3 short:gap-2" data-rare-actions>
                <button type="button" className={`btn ${RARE}`} aria-label="Adjust clock" disabled={state.onHold || gearBlocks} onClick={() => setFlow({ step: "clock" })}>
                  <Icon name="timer" className="h-5 w-5 shrink-0 max-md:hidden short:hidden" />
                  Adjust clock
                </button>
                <button type="button" className={`btn btn-danger ${RARE}`} aria-label="Penalty" disabled={rules.penalties.types.length === 0} onClick={() => start({ step: "penalty-side" })}>
                  <Icon name="penalty" className="h-5 w-5 shrink-0 max-md:hidden short:hidden" />
                  Penalty
                </button>
                <button
                  type="button"
                  className={`btn btn-danger ${RARE}`}
                  aria-label="Medical hold"
                  disabled={!state.started}
                  onClick={() => {
                    record({ kind: "hold_start" });
                    setFlow(IDLE);
                  }}
                >
                  <Icon name="medical" className="h-5 w-5 shrink-0 max-md:hidden short:hidden" />
                  <span>
                    Medical<span className="max-xl:hidden"> hold</span>
                  </span>
                </button>
                {!state.finish && state.started && (
                  <button type="button" className={`btn ${RARE}`} aria-label="Finish match early" onClick={() => setFlow({ step: "finish" })}>
                    <Icon name="done" className="h-5 w-5 shrink-0 max-md:hidden short:hidden" />
                    <span>
                      Finish<span className="max-xl:hidden"> match</span> early
                    </span>
                  </button>
                )}
              </div>

              {/* The last entry, one line (two on a short screen, where the
                  rare buttons leave it less room and there is no height for
                  a line of its own). Tapping it shows every entry of this
                  match and who is on deck and after that, full length (the
                  "record" step). Who is next in each corner is always under
                  the corner cards. */}
              <button
                type="button"
                className="btn btn-quiet min-w-0 justify-start px-2 text-left text-ring-label font-normal text-soft md:min-w-52 md:flex-1 short:min-h-12 short:py-0 short:leading-tight"
                onClick={() => setFlow({ step: "record" })}
                aria-label={`This match and what's next. ${lastText}`}
                data-last-entry
              >
                <Icon name="activity" className="h-5 w-5 shrink-0" />
                <span className="min-w-0 truncate short:line-clamp-2 short:whitespace-normal">
                  <span className="font-semibold text-white">{lastText}</span>
                  {state.doubles > 0 ? <span className="digits"> Doubles so far: {state.doubles}.</span> : ""}
                </span>
              </button>
            </div>
            {rules.notes && <p className="text-ring-label text-soft short:truncate">Notes: {rules.notes}</p>}
          </>
        )}
      </section>

      {takeover && (
        <Takeover
          strip={
            <ScoreStrip
              names={names}
              corners={corners}
              score={state.score}
              clock={formatClock(shown)}
              clockLabel={clockCountsSuddenDeath ? `${clockLabel}: time so far` : clockLabel}
              clockLabelTone={clockLabelTone}
              clockDigitsTone={clockDigitsTone}
              linkNote={linkNote}
            />
          }
        >
          {takeover}
        </Takeover>
      )}
      {/* Over everything, for a moment after a step closes: see
          STEP_TAP_GUARD_MS. It takes the taps and does nothing. */}
      {shielded && <div className="fixed inset-0 z-50" aria-hidden="true" data-tap-shield />}
    </div>
  );
}

// Start anyway: the step that asks the person at the table to confirm
// starting a match before a fighter's rest is over. It takes over the
// screen like every other step, with the waiting match's names, scores and
// clock in the strip, and says who is resting, until when and how much of
// the event's rest they have had. Confirming asks the server (the desk's
// Recent activity then says so); the match then comes up as the next one
// here. It needs the server: with no connection it says so and changes
// nothing.
function StartAnyway({
  item,
  rules,
  ringNumber,
  serverNow,
  offsetMs,
  clock,
  restSeconds,
  linkNote,
  onStart,
  onClose,
}: {
  item: { match: RingView["resting"][number]["match"]; rest: Rest };
  rules: RuleSet;
  ringNumber: number;
  // The time now on the server's clock, which "until" is on.
  serverNow: number;
  offsetMs: number;
  clock: EventClock | undefined;
  // The event's rest between fights. Missing from an older server's picture.
  restSeconds: number | undefined;
  linkNote: string | null;
  onStart: (matchId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const { match, rest } = item;
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const look = lookOr(match.look);
  const corners = cornerNames(look);
  const names = { red: match.red.name, blue: match.blue.name };
  const state = computeMatchState(rules, match.entries);
  const limitMs = state.clockLimitMs;
  const start = async () => {
    setSending(true);
    setProblem(null);
    const failed = await onStart(match.id);
    setSending(false);
    if (failed) setProblem(failed);
    else onClose();
  };
  return (
    <div className="contents" style={lookStyle(look)} data-start-anyway-step>
      <Takeover
        strip={
          <ScoreStrip
            names={names}
            corners={corners}
            score={state.score}
            clock={formatClock(limitMs ?? 0)}
            clockLabel="Not started"
            clockLabelTone="text-soft"
            clockDigitsTone=""
            linkNote={linkNote}
          />
        }
      >
        <Step title="Start before the rest is over?" tone="info" icon="wait" onCancel={onClose}>
          <p className={LEAD}>{restingText(rest, offsetMs, clock)}.</p>
          <p className={MORE}>
            {restSeconds ? `${restSoFarText(rest, restSeconds, serverNow)}. ` : ""}
            Start anyway only if {rest.name} is ready to fight now. {match.red.name} against {match.blue.name} becomes the next match on
            ring {ringNumber}, and the desk sees that it started before the rest was over.
          </p>
          {problem && (
            <p className="notice notice-danger mt-3 text-ring-label short:mt-2 short:py-1" role="alert">
              {problem}
            </p>
          )}
          <button type="button" className={`btn btn-primary ${ACTION}`} disabled={sending} onClick={() => void start()} data-step-confirm>
            <Icon name="start" className="h-6 w-6" />
            {sending ? "Starting" : "Start anyway"}
          </button>
        </Step>
      </Takeover>
    </div>
  );
}

// A step that takes over the whole screen: everything it needs is on the
// first screen with nothing to scroll, and nothing under it can be touched
// by mistake. A strip along the top keeps the two scores and the clock in
// sight. The step's own way back is a large button at its top right.
function Takeover({ strip, children }: { strip: React.ReactNode; children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby={STEP_TITLE_ID} className="fixed inset-0 z-40 flex flex-col bg-ink" data-takeover>
      {strip}
      <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col p-2 md:p-4 compact:p-3 short:p-2">{children}</div>
    </div>
  );
}

// The scores and the clock, small, over a step that takes over the screen.
function ScoreStrip({
  names,
  corners,
  score,
  clock,
  clockLabel,
  clockLabelTone,
  clockDigitsTone,
  linkNote,
}: {
  names: { red: string; blue: string };
  corners: CornerNames;
  score: { red: number; blue: number };
  clock: string;
  clockLabel: string;
  clockLabelTone: string;
  clockDigitsTone: string;
  linkNote: string | null;
}) {
  const side = (which: Side) => (
    <div
      className={`flex min-w-0 items-center justify-between gap-3 rounded-xl px-3 py-1 ${which === "red" ? "corner-red" : "corner-blue flex-row-reverse"}`}
      title={`${sideName(which, corners)}: ${names[which]}`}
    >
      <p className={`min-w-0 ${which === "blue" ? "text-right" : ""}`}>
        <span className="block text-ring-label font-bold uppercase leading-tight tracking-label max-md:hidden">{sideName(which, corners)}</span>
        <span className="block truncate text-ring-label font-semibold leading-tight">{names[which]}</span>
      </p>
      <p className="digits text-[2.5rem] font-black leading-none md:text-[3.5rem] short:text-[2.5rem]" data-strip-score>
        {score[which]}
      </p>
    </div>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 border-b border-line bg-panel p-2" data-score-strip>
      {side("red")}
      <div className="flex min-w-24 flex-col items-center justify-center text-center">
        <p className={`digits text-[2rem] font-black leading-none md:text-[2.75rem] short:text-[2rem] ${clockDigitsTone}`} aria-label="Match clock">
          {clock}
        </p>
        <p className={`text-ring-label leading-tight ${clockLabelTone}`}>{clockLabel}</p>
        {linkNote && (
          <p className="flex items-center gap-1 text-ring-label font-bold leading-tight text-warn" role="status">
            <Icon name="offline" className="h-4 w-4" />
            {linkNote}
          </p>
        )}
      </div>
      {side("blue")}
    </div>
  );
}

// Who fights in a corner in the next match on this ring, for the last line
// of that corner's card, so the table can call them up without leaving the
// match. With nobody on deck the two cards share the short reason: "Next:
// nobody yet" in the first, why in the second (see nextUpShort). The full
// lines are behind the last entry button (the "record" step).
type NextLine = { name: string; club: string } | { text: string };

function nextLine(onDeck: SnapshotMatch | null, short: readonly [string, string] | null, side: Side): NextLine | null {
  const next = nextInCorner(onDeck, side);
  if (next) return next;
  return short ? { text: short[side === "red" ? 0 : 1] } : null;
}

// Where the line sits in the card's grid: under the name and club, beside
// the score, on a landscape screen that is not short (the score stands
// taller than the name and club there, so the line costs no height);
// across the whole card on a short screen (under the score, where the
// clock beside the cards leaves room) and on a narrow one (so a name has
// the card's width).
const NEXT_PLACE = "row-start-3 col-span-2 md:col-span-1 short:col-span-2";

// The next fighter's name is never cut short (it wraps if it must). Their
// club follows when there is room for a useful part of it, shortened with
// an ellipsis; when there is not, it is left out rather than shown as a
// letter or two: it drops to a second line that is hidden. In the second
// corner's card the line is set to the right, but it still reads name
// first, then club: the club then takes only the room it needs.
function NextInCard({ next, mirror }: { next: NextLine; mirror: boolean }) {
  if ("text" in next) {
    return (
      <p className={`${NEXT_PLACE} ${mirror ? "text-right md:col-start-2" : "md:col-start-1"} short:col-start-1 mt-0.5 min-w-0 text-ring-label leading-tight`} data-next-side={mirror ? "blue" : "red"} data-next-reason>
        {next.text}
      </p>
    );
  }
  return (
    <p
      className={`${NEXT_PLACE} ${mirror ? "justify-end text-right md:col-start-2" : "md:col-start-1"} short:col-start-1 mt-0.5 flex min-w-0 items-start gap-1.5 text-ring-label leading-tight`}
      title={`Next: ${next.name}${next.club ? `, ${next.club}` : ""}`}
      data-next-side={mirror ? "blue" : "red"}
    >
      <span className="min-w-0 break-words">
        <span className="opacity-80">Next: </span>
        <span className="font-bold" data-next-name>
          {next.name}
        </span>
      </span>
      {next.club && (
        <span className={`flex h-[1.25em] min-w-0 flex-wrap overflow-hidden text-left opacity-80 ${mirror ? "flex-1 max-w-fit" : "flex-1"}`} data-club>
          <span className="h-full w-0" />
          <span className="min-w-24 flex-1 truncate">{next.club}</span>
        </span>
      )}
    </p>
  );
}

// Every entry of the match so far, newest first, in the words used
// everywhere else, with the score after it. An entry taken back by Undo
// stays in the list, struck through, as it stays in the match record.
interface RecordLine {
  id: string;
  text: string;
  score: string | null;
  takenBack: boolean;
}

function recordLines(rules: RuleSet, entries: readonly LogEntry[], state: MatchState, corners: CornerNames): RecordLine[] {
  const scored = new Map(state.log.map((item) => [item.entry.id, item]));
  const lines: RecordLine[] = [];
  for (const [index, entry] of entries.entries()) {
    const item = scored.get(entry.id);
    if (item?.voided && isScoringEntry(entry)) {
      // Taken back: say what it was, as it was entered, from the match as
      // it stood just before it ("Blue: high priority, 3 points").
      const was = previewEntry(rules, entries.slice(0, index), entry).scored;
      lines.push({ id: entry.id, text: describeScored(rules, was, corners), score: null, takenBack: true });
    } else if (item) {
      lines.push({ id: entry.id, text: describeScored(rules, item, corners), score: `${item.scoreAfter.red} to ${item.scoreAfter.blue}`, takenBack: item.voided });
    } else if (entry.kind === "sudden_death_start" && state.suddenDeath?.id === entry.id) {
      lines.push({ id: entry.id, text: "Level at time: sudden death", score: null, takenBack: false });
    }
  }
  return lines.reverse();
}

// The "record" step: what has happened in this match, and who is on deck
// and after that, in full. Side by side on a landscape screen; on a narrow
// one what is next comes first, as it is short, and the entries follow.
// Only the list of entries scrolls, inside itself, when it is long.
function MatchRecord({ lines, doubles, callUp }: { lines: RecordLine[]; doubles: number; callUp: string[] }) {
  return (
    <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:grid-rows-1 compact:gap-3 short:gap-2" data-match-record>
      <section className="flex min-h-0 flex-col md:order-last" data-record-next>
        <h3 className="text-ring-label font-bold uppercase tracking-label text-soft">What&apos;s next</h3>
        {callUp.map((line) => (
          <p key={line} className="mt-1 text-ring-body leading-snug short:text-ring-label">
            {line}
          </p>
        ))}
      </section>
      <section className="flex min-h-0 flex-col">
        <h3 className="text-ring-label font-bold uppercase tracking-label text-soft">
          This match so far{doubles > 0 ? <span className="digits normal-case tracking-normal">, doubles: {doubles}</span> : null}
        </h3>
        {lines.length === 0 ? (
          <p className="mt-1 text-ring-body text-soft short:text-ring-label">Nothing entered yet.</p>
        ) : (
          <ol className="mt-1 min-h-0 flex-1 overflow-y-auto pr-1" data-scrolls-inside data-record-entries>
            {lines.map((line) => (
              <li key={line.id} className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 text-ring-body leading-snug short:py-1 short:text-ring-label">
                <span className="min-w-0">
                  <span className={line.takenBack ? "text-soft line-through" : undefined}>{line.text}</span>
                  {line.takenBack && <span className="text-soft">, taken back</span>}
                </span>
                {line.score && <span className="digits shrink-0 text-soft">{line.score}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function FighterCard({
  side,
  corner,
  name,
  club,
  score,
  penalties,
  onNotHere,
  next,
}: {
  side: Side;
  // What the corner is called: "Red", "Gold".
  corner: string;
  name: string;
  club: string;
  score: number;
  penalties: { calls: number; lastLabel: string | null };
  onNotHere?: () => void;
  // Who fights in this corner next, for the card's last line.
  next: NextLine | null;
}) {
  // The second corner is drawn as a mirror of the first, so both scores sit
  // next to the clock in the middle. The corner's name, Not here and the
  // penalties go along the top, the fighter's name and club under them,
  // and the score beside the name; on a short screen the score stands the
  // height of those, so they need only three lines. Last, across the whole
  // card, who fights in this corner next: on a short screen that line uses
  // the room the clock beside the cards leaves below the club anyway.
  const mirror = side === "blue";
  const penaltyText = `Penalties: ${penalties.calls}${penalties.lastLabel ? ` (last: ${penalties.lastLabel})` : ""}`;
  return (
    <div
      className={`grid min-w-0 gap-x-3 gap-y-1 rounded-2xl p-3 md:p-4 compact:p-3 short:gap-y-0 short:p-2 ${mirror ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)_auto]"} ${side === "red" ? "corner-red" : "corner-blue"}`}
      data-corner={side}
    >
      {/* The penalties badge stays on one line: it says less when the card
          is narrow ("Penalties: 2", then just the count), and the whole
          text is its title. */}
      <div
        className={`@container flex min-h-8 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 col-span-2 short:col-span-1 ${mirror ? "flex-row-reverse short:col-start-2" : ""}`}
      >
        <p className="text-ring-label font-bold uppercase tracking-label">{corner}</p>
        {onNotHere && (
          <button type="button" className="btn btn-small text-ring-label border-ink bg-ink/85 text-white hover:border-white short:min-h-12 max-md:min-h-12" onClick={onNotHere}>
            <Icon name="notHere" className="h-5 w-5 text-danger" />
            Not here
          </button>
        )}
        {penalties.calls > 0 && (
          <p
            className="flex min-w-0 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full bg-ink/85 px-3 py-0.5 text-ring-label font-semibold text-white"
            title={penaltyText}
            data-penalties
          >
            <Icon name="penalty" className="h-4 w-4 shrink-0 text-danger" />
            <span className="sr-only">{penaltyText}</span>
            <span aria-hidden="true" className="hidden @[13rem]:inline">
              Penalties:
            </span>
            <span aria-hidden="true" className="digits">
              {penalties.calls}
            </span>
            {penalties.lastLabel && (
              <span aria-hidden="true" className="hidden min-w-0 truncate text-soft @[24rem]:inline">
                (last: {penalties.lastLabel})
              </span>
            )}
          </p>
        )}
      </div>
      {/* The name, and the club under it. On a short screen the club
          follows the name on its line instead, when there is room for it,
          to leave a line for who is next: after the name in both corners,
          the second corner's set to the right. */}
      <div
        className={`row-start-2 flex min-w-0 flex-col justify-end short:flex-row short:items-end short:gap-2 ${mirror ? "col-start-2 items-end text-right short:justify-end" : "col-start-1 items-start short:justify-start"}`}
      >
        <p className="line-clamp-2 max-w-full break-words text-xl font-bold leading-tight md:text-ring-name short:line-clamp-none short:truncate short:text-xl" title={name}>
          {name}
        </p>
        <span
          className={`flex h-[1.4em] w-full min-w-0 flex-wrap overflow-hidden text-ring-label short:h-[1.25em] short:w-auto short:leading-tight ${mirror ? "flex-row-reverse short:flex-1 short:max-w-fit short:flex-row short:text-left" : "short:flex-1"}`}
          title={club || undefined}
          data-club
        >
          <span className="h-full w-0" />
          <span className="min-w-24 flex-1 truncate">{club || " "}</span>
        </span>
      </div>
      <p
        className={`digits row-start-2 self-end text-6xl font-black leading-none md:text-ring-score compact:text-[6rem] short:row-span-2 short:row-start-1 short:text-[3.5rem] ${next ? "md:row-span-2" : ""} ${mirror ? "col-start-1" : "col-start-2"}`}
        data-score
      >
        {score}
      </p>
      {next && <NextInCard next={next} mirror={mirror} />}
    </div>
  );
}

// One step of entering something: the question, the way back at the top
// right, and the choices below. The way back is always far from the button
// that confirms, which sits at the bottom left. It fills the screen it
// takes over; if a rule set ever gives more choices than fit, they scroll
// inside the step rather than pushing anything off the screen.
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
    <div className={`flex min-h-0 flex-1 flex-col rounded-2xl border-4 bg-panel p-4 shadow-card md:p-5 compact:p-3 short:p-3 ${border}`} data-step-panel>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 compact:mb-3 short:mb-2">
        <h2 id={STEP_TITLE_ID} className="flex min-w-0 flex-1 basis-64 items-center gap-3 self-center text-ring-title font-bold short:text-ring-action">
          {icon && <Icon name={icon} className={`h-7 w-7 shrink-0 ${tone === "info" ? "text-info" : "text-soft"}`} />}
          {title}
        </h2>
        <button type="button" className={`btn min-h-16 px-6 text-ring-body max-md:min-h-14 compact:min-h-[84px] ${TEN_MM}`} onClick={onCancel} data-step-cancel>
          <Icon name="close" className="h-5 w-5" />
          {cancelLabel}
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}

function SidePicker({ names, corners, onPick }: { names: { red: string; blue: string }; corners: CornerNames; onPick: (side: Side) => void }) {
  return (
    <div className="grid grid-cols-2 gap-6 short:gap-4" data-step-choices>
      <button type="button" className="btn btn-red min-h-28 flex-col gap-0 text-ring-title short:min-h-24" onClick={() => onPick("red")}>
        {corners.red}
        <span className="text-ring-label font-normal">{names.red}</span>
      </button>
      <button type="button" className="btn btn-blue min-h-28 flex-col gap-0 text-ring-title short:min-h-24" onClick={() => onPick("blue")}>
        {corners.blue}
        <span className="text-ring-label font-normal">{names.blue}</span>
      </button>
    </div>
  );
}

function HigherChooser({ names, corners, onPick }: { names: { red: string; blue: string }; corners: CornerNames; onPick: (higher: Higher) => void }) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 short:gap-4" data-step-choices>
      <button type="button" className={`btn btn-red min-h-24 flex-col gap-0 text-ring-title ${TEN_MM}`} onClick={() => onPick("red")}>
        {corners.red}&apos;s hit
        <span className="text-ring-label font-normal">{names.red}</span>
      </button>
      <button type="button" className={`btn btn-blue min-h-24 flex-col gap-0 text-ring-title ${TEN_MM}`} onClick={() => onPick("blue")}>
        {corners.blue}&apos;s hit
        <span className="text-ring-label font-normal">{names.blue}</span>
      </button>
      <button type="button" className={`btn min-h-24 text-ring-title ${TEN_MM}`} onClick={() => onPick("equal")}>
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
  const big = "btn min-h-24 flex-col gap-0 text-ring-action md:min-h-36 md:text-ring-name short:min-h-[max(6rem,25vh)] short:text-ring-title";

  if (level === "points") {
    const values = answersOnly ? [...new Set(categories.map((category) => category.points))].sort((a, b) => b - a) : pointChoices(rules);
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-step-choices>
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
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-step-choices>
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
    <div className="flex flex-col gap-3 short:gap-1.5" data-step-choices>
      {groups.map(({ category, targets }) => (
        <div key={category.id}>
          <p className="mb-2 text-ring-label font-semibold text-soft short:mb-1 short:leading-tight">
            {category.label}: {pointsText(category.points)}
          </p>
          <div className="grid grid-cols-3 gap-2 md:grid-cols-5 md:gap-3 short:gap-2">
            {targets.map((target) => (
              <button
                key={target.id}
                type="button"
                className="btn min-h-16 px-2 text-ring-body md:min-h-20 md:text-ring-action short:min-h-14 short:text-ring-body"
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
  onChange,
}: {
  rules: RuleSet;
  corners: CornerNames;
  entries: CurrentMatch["entries"];
  draft: Draft;
  onConfirm: () => void;
  onCancel: () => void;
  onAfterblow: (draft: HitDraft) => void;
  onAddDetail: (draft: HitDraft) => void;
  // The same entry changed, such as a penalty given at another step.
  onChange: (draft: Draft) => void;
}) {
  const candidate = { ...draft, id: "preview", clockMs: 0 } as ScoringEntry;
  const { before, after, scored } = previewEntry(rules, entries, candidate);
  // A penalty: every step of its ladder, the next one chosen unless the
  // referee gives a later one for a serious foul (or an earlier one).
  const penaltyType = draft.kind === "penalty" ? rules.penalties.types.find((type) => type.id === draft.typeId) : undefined;
  const ladder =
    draft.kind === "penalty" && penaltyType && penaltyType.steps.length > 1
      ? {
          steps: penaltyType.steps,
          next: Math.min((before.penalties[draft.side].byType[penaltyType.id] ?? 0) + 1, penaltyType.steps.length),
          chosen: scored.penalty?.step ?? 1,
        }
      : null;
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
      <p className="text-ring-title font-bold md:text-ring-name short:text-ring-title">{describeScored(rules, scored, corners)}</p>
      <p className="digits mt-2 text-ring-body text-soft short:mt-1">
        Score will be {corners.red} {after.score.red}, {corners.blue} {after.score.blue}.
      </p>
      {after.suddenDeath && !before.finish && after.finish && (
        <p className="mt-2 text-ring-body font-bold text-accent short:mt-1">This ends sudden death: {describeFinish(rules, after.finish, undefined, corners)}.</p>
      )}
      {after.suddenDeath && !before.finish && !after.finish && (scored.entry.kind === "double" || (scored.entry.kind === "hit" && scored.entry.afterblow)) && (
        <p className="mt-2 text-ring-body font-bold short:mt-1">In sudden death this scores nothing and the match goes on.</p>
      )}
      {/* An exchange entered before the clock was ever started: perhaps
          Start clock was missed. A penalty can come before the fight. */}
      {!before.clockStarted && draft.kind !== "penalty" && (
        <p className="notice notice-warn mt-3 flex items-center gap-3 py-2 text-ring-body short:mt-2 short:py-1 short:text-ring-label" data-clock-not-started>
          <Icon name="timer" className="h-6 w-6 shrink-0 text-warn" />
          The clock has not started.
        </p>
      )}
      {ladder && draft.kind === "penalty" && (
        <div className="mt-4 short:mt-2" data-penalty-steps>
          <p className="text-ring-label text-soft">The next step is chosen. For a serious foul, the referee can give a later one.</p>
          <div className="mt-2 flex flex-wrap gap-3 short:mt-1 short:gap-2" role="group" aria-label="Penalty step">
            {ladder.steps.map((step, index) => (
              <button
                key={index}
                type="button"
                aria-pressed={ladder.chosen === index + 1}
                className={`btn min-h-14 flex-col gap-0 px-5 text-ring-body leading-tight short:min-h-12 ${ladder.chosen === index + 1 ? "btn-on" : ""}`}
                onClick={() => onChange({ ...draft, step: index + 1 })}
              >
                {step.label}
                {index + 1 === ladder.next && <span className="text-ring-label font-normal text-soft">Next step</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-6 compact:mt-4 short:mt-3 short:flex-nowrap short:gap-3" data-step-choices>
        <button type="button" className="btn btn-primary min-h-24 flex-1 px-10 text-ring-name sm:min-w-72 sm:flex-none md:min-h-32 compact:min-h-24 short:min-h-24 short:min-w-0 short:flex-1 short:px-4 short:text-ring-title" onClick={onConfirm}>
          <Icon name="check" className="h-8 w-8" />
          Confirm
        </button>
        {canAfterblow && draft.kind === "hit" && (
          <button
            type="button"
            aria-pressed={Boolean(draft.afterblow)}
            className={`btn min-h-24 flex-1 px-8 text-ring-action sm:min-w-56 sm:flex-none md:min-h-32 compact:min-h-24 short:min-h-24 short:min-w-0 short:flex-1 short:px-3 ${draft.afterblow ? "border-accent" : ""}`}
            onClick={() => onAfterblow(draft)}
          >
            {draft.afterblow ? "Remove afterblow" : "Afterblow"}
          </button>
        )}
        {canAddDetail && draft.kind === "hit" && (
          <button type="button" className="btn min-h-24 flex-1 px-8 text-ring-body sm:flex-none md:min-h-32 compact:min-h-24 short:min-h-24 short:min-w-0 short:flex-1 short:px-3" onClick={() => onAddDetail(draft)}>
            Add detail
          </button>
        )}
      </div>
    </Step>
  );
}
