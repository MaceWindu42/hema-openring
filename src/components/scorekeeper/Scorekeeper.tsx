"use client";

// The scorekeeper's touchscreen for one ring.
//
// The person at the table enters what the referee calls: tap the fighter,
// tap what was hit, check the points shown, confirm. Everything goes through
// the offline queue (see use-ring.ts), so the page works the same with or
// without a connection.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { describeFinish, describeScored, formatClock, pointsText, sideName } from "@/lib/scoring/describe";
import type { RuleSet } from "@/lib/scoring/ruleset-schema";
import { clockReadingMs, otherSide, previewEntry, type ScoringEntry, type Side } from "@/lib/scoring/score";
import type { CurrentMatch } from "@/lib/ring-view";
import { useRing, type LinkState, type NewEntry } from "./use-ring";

// A scoring entry that has been chosen but not yet confirmed.
type Draft = Extract<NewEntry, { kind: ScoringEntry["kind"] }>;

type Flow =
  | { step: "idle" }
  | { step: "hit"; side: Side; modifiers: string[] }
  | { step: "afterblow"; draft: Extract<Draft, { kind: "hit" }> }
  | { step: "double-red" }
  | { step: "double-blue"; redTargetId: string }
  | { step: "ring-out" }
  | { step: "penalty-side" }
  | { step: "penalty-type"; side: Side }
  | { step: "preview"; draft: Draft }
  | { step: "undo" }
  | { step: "finish" };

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
  const { view, viewRef, record } = ring;
  const [flow, setFlow] = useState<Flow>(IDLE);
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

  // Stop the clock by itself when it reaches the time limit.
  useEffect(() => {
    const live = viewRef.current.current;
    if (!live || !live.state.clock.running) return;
    const limit = live.rules.end.timeLimitSeconds;
    if (limit === null) return;
    if (clockReadingMs(live.state.clock, Date.now(), live.rules) >= limit * 1000) {
      record({ kind: "clock_stop", clockMs: limit * 1000 });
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
    return <Shell ringNumber={ringNumber} link="connecting" pendingCount={0} />;
  }

  if (!ring.snapshot) {
    return (
      <Shell ringNumber={ringNumber} link={ring.link} pendingCount={ring.pendingCount}>
        <div className="m-auto max-w-xl p-6 text-center">
          {ring.link === "refused" ? (
            <Refused message={ring.refusedMessage} />
          ) : (
            <>
              <h1 className="text-3xl font-bold">Waiting for the server</h1>
              <p className="mt-3 text-lg text-soft">
                This screen has not reached the server yet. It will carry on by itself as soon as it does.
              </p>
            </>
          )}
        </div>
      </Shell>
    );
  }

  return (
    <Shell
      ringNumber={ringNumber}
      link={ring.link}
      pendingCount={ring.pendingCount}
      title={current ? `${current.match.division} · ${current.rules.name}` : ring.snapshot.tournamentName}
    >
      <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-3 p-3">
        {ring.link === "refused" && <Refused message={ring.refusedMessage} />}
        {ring.saveFailed && (
          <p className="notice notice-warn">
            This device could not save the entries that are waiting. Keep this page open until they have been sent.
          </p>
        )}
        {ring.rejected.length > 0 && (
          <div className="notice notice-warn flex flex-wrap items-center justify-between gap-3">
            <p>
              {ring.rejected.length === 1 ? "One entry was not saved" : `${ring.rejected.length} entries were not saved`}
              : {ring.rejected[ring.rejected.length - 1].reason} Check the score against the paper sheet.
            </p>
            <button type="button" className="btn btn-small" onClick={ring.dismissRejected}>
              OK
            </button>
          </div>
        )}

        {current ? (
          <MatchPanel
            current={current}
            now={now}
            flow={flow}
            setFlow={setFlow}
            record={record}
            beginCall={beginCall}
            upNext={view.upcoming[0] ?? null}
          />
        ) : (
          <div className="m-auto max-w-xl py-10 text-center">
            <h1 className="text-3xl font-bold">No matches are waiting on this ring</h1>
            <p className="mt-3 text-lg text-soft">
              The next match will appear here by itself when the organiser adds one at the desk.
            </p>
            {ring.snapshot.lastResult && view.finishedHere === 0 && (
              <p className="mt-6 text-lg">
                Last result: {ring.snapshot.lastResult.text} ({ring.snapshot.lastResult.score.red} to{" "}
                {ring.snapshot.lastResult.score.blue}).
              </p>
            )}
          </div>
        )}
      </div>
    </Shell>
  );
}

function Refused({ message }: { message: string | null }) {
  return (
    <div className="notice notice-warn flex flex-wrap items-center justify-between gap-3">
      <p>
        {message ?? "The server refused this screen."} Anything already entered is kept on this device and will be sent
        once the screen is set up again.
      </p>
      <Link href="/start?change=1" className="btn btn-primary">
        Set up this screen
      </Link>
    </div>
  );
}

function Shell({
  ringNumber,
  link,
  pendingCount,
  title,
  children,
}: {
  ringNumber: number;
  link: LinkState;
  pendingCount: number;
  title?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-panel px-3 py-2">
        <p className="text-xl font-bold">Ring {ringNumber}</p>
        {title && <p className="min-w-0 flex-1 truncate text-base text-soft">{title}</p>}
        <div className="ml-auto flex items-center gap-2">
          <LinkPill link={link} pendingCount={pendingCount} />
          <Link href="/start?change=1" className="btn btn-small">
            Change ring
          </Link>
        </div>
      </header>
      {children}
    </div>
  );
}

function LinkPill({ link, pendingCount }: { link: LinkState; pendingCount: number }) {
  const waiting = pendingCount === 1 ? "1 entry" : `${pendingCount} entries`;
  if (link === "online") {
    return (
      <p className="rounded-full border-2 border-good px-3 py-1 text-sm font-semibold" role="status">
        {pendingCount > 0 ? `Connected: sending ${waiting}` : "Connected"}
      </p>
    );
  }
  if (link === "connecting") {
    return (
      <p className="rounded-full border-2 border-line px-3 py-1 text-sm font-semibold" role="status">
        Connecting
      </p>
    );
  }
  return (
    <p className="rounded-full border-2 border-warn bg-warn px-3 py-1 text-sm font-bold text-black" role="status">
      {link === "refused" ? "Not signed in" : "Offline"}: {pendingCount > 0 ? `${waiting} waiting to send` : "nothing waiting"}
    </p>
  );
}

function MatchPanel({
  current,
  now,
  flow,
  setFlow,
  record,
  beginCall,
  upNext,
}: {
  current: CurrentMatch;
  now: number;
  flow: Flow;
  setFlow: (flow: Flow) => void;
  record: (entry: NewEntry) => boolean;
  beginCall: () => void;
  upNext: { red: { name: string }; blue: { name: string } } | null;
}) {
  const { match, rules, state, entries } = current;
  const reading = clockReadingMs(state.clock, now, rules);
  const limitMs = rules.end.timeLimitSeconds === null ? null : rules.end.timeLimitSeconds * 1000;
  const shown = limitMs === null ? reading : Math.max(0, limitMs - reading);
  const names = { red: match.red.name, blue: match.blue.name };

  const start = (next: Flow) => {
    beginCall();
    setFlow(next);
  };
  const confirm = (draft: Draft) => {
    record(draft);
    setFlow(IDLE);
  };

  return (
    <>
      {/* Scores and clock */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_auto_1fr]">
        <FighterCard side="red" name={match.red.name} club={match.red.club} score={state.score.red} penalties={state.penalties.red} />
        <div className="order-last col-span-2 flex flex-row items-center justify-center gap-4 rounded-2xl border border-line bg-panel p-3 md:order-none md:col-span-1 md:w-64 md:flex-col md:gap-2">
          <div className="text-center">
            <p className="digits text-5xl font-bold leading-none md:text-6xl" aria-label="Match clock">
              {formatClock(shown)}
            </p>
            <p className="mt-1 text-sm text-soft">
              {state.phase === "overtime"
                ? "Overtime"
                : state.phase === "suddenDeath"
                  ? "Sudden death"
                  : state.timeUp
                    ? "Time is up"
                    : limitMs === null
                      ? "Time gone"
                      : "Time left"}
            </p>
          </div>
          {state.clock.running ? (
            <button type="button" className="btn min-h-16 w-40 text-xl md:w-full" onClick={() => record({ kind: "clock_stop" })}>
              Stop clock
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary min-h-16 w-40 text-xl md:w-full"
              disabled={limitMs !== null && reading >= limitMs}
              onClick={() => record({ kind: "clock_start" })}
            >
              Start clock
            </button>
          )}
        </div>
        <FighterCard side="blue" name={match.blue.name} club={match.blue.club} score={state.score.blue} penalties={state.penalties.blue} />
      </section>

      {/* What to enter next */}
      <section className="flex flex-1 flex-col gap-3">
        {flow.step === "idle" && (
          <>
            {state.finish && (
              <div className="notice flex flex-wrap items-center justify-between gap-3 border-accent">
                <p className="text-xl font-bold">{describeFinish(rules, state.finish, names)}</p>
                <button type="button" className="btn btn-primary attention min-h-16 px-8 text-xl" onClick={() => setFlow({ step: "finish" })}>
                  Confirm result
                </button>
              </div>
            )}
            <div className="grid flex-1 grid-cols-2 gap-3">
              <button
                type="button"
                className="btn btn-red min-h-28 flex-col text-2xl md:min-h-36 md:text-3xl"
                onClick={() => start({ step: "hit", side: "red", modifiers: [] })}
              >
                Red scored
                <span className="text-base font-normal md:text-lg">{match.red.name}</span>
              </button>
              <button
                type="button"
                className="btn btn-blue min-h-28 flex-col text-2xl md:min-h-36 md:text-3xl"
                onClick={() => start({ step: "hit", side: "blue", modifiers: [] })}
              >
                Blue scored
                <span className="text-base font-normal md:text-lg">{match.blue.name}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              <button
                type="button"
                className="btn min-h-16 text-lg"
                onClick={() =>
                  start(rules.doubles.mode === "priority" ? { step: "double-red" } : { step: "preview", draft: { kind: "double" } })
                }
              >
                Double
              </button>
              <button type="button" className="btn min-h-16 text-lg" onClick={() => start({ step: "preview", draft: { kind: "no_exchange" } })}>
                No exchange
              </button>
              <button type="button" className="btn min-h-16 text-lg" onClick={() => start({ step: "ring-out" })}>
                Ring-out
              </button>
              <button
                type="button"
                className="btn min-h-16 text-lg"
                disabled={rules.penalties.types.length === 0}
                onClick={() => start({ step: "penalty-side" })}
              >
                Penalty
              </button>
              <button
                type="button"
                className="btn min-h-16 text-lg"
                disabled={!state.undoableId}
                onClick={() => setFlow({ step: "undo" })}
              >
                Undo
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 text-base text-soft">
              <p>
                {state.last ? `Last: ${describeScored(rules, state.last)}` : "Nothing entered yet."}
                {state.doubles > 0 ? ` Doubles so far: ${state.doubles}.` : ""}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {upNext && (
                  <p>
                    Next: {upNext.red.name} against {upNext.blue.name}
                  </p>
                )}
                {!state.finish && (
                  <button type="button" className="btn btn-small" onClick={() => setFlow({ step: "finish" })}>
                    Finish match early
                  </button>
                )}
              </div>
            </div>
            {rules.notes && <p className="text-sm text-soft">Notes: {rules.notes}</p>}
          </>
        )}

        {flow.step === "hit" && (
          <Step title={`${sideName(flow.side)} scored: what was it?`} tone={flow.side} onCancel={() => setFlow(IDLE)}>
            {rules.modifiers.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-3">
                {rules.modifiers.map((modifier) => {
                  const on = flow.modifiers.includes(modifier.id);
                  return (
                    <button
                      key={modifier.id}
                      type="button"
                      aria-pressed={on}
                      className={`btn min-h-14 ${on ? "btn-primary" : ""}`}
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
            <TargetGrid
              rules={rules}
              withActions
              onPick={(scoreId) =>
                setFlow({
                  step: "preview",
                  draft: { kind: "hit", side: flow.side, scoreId, ...(flow.modifiers.length ? { modifiers: flow.modifiers } : {}) },
                })
              }
            />
          </Step>
        )}

        {flow.step === "afterblow" && (
          <Step
            title={`Afterblow by ${sideName(otherSide(flow.draft.side))}: where did it land?`}
            tone={otherSide(flow.draft.side)}
            onCancel={() => setFlow({ step: "preview", draft: flow.draft })}
          >
            <TargetGrid
              rules={rules}
              onPick={(targetId) => setFlow({ step: "preview", draft: { ...flow.draft, afterblow: { targetId } } })}
            />
          </Step>
        )}

        {flow.step === "double-red" && (
          <Step title="Double: where did Red hit?" tone="red" onCancel={() => setFlow(IDLE)}>
            <TargetGrid rules={rules} onPick={(redTargetId) => setFlow({ step: "double-blue", redTargetId })} />
          </Step>
        )}
        {flow.step === "double-blue" && (
          <Step title="Double: where did Blue hit?" tone="blue" onCancel={() => setFlow(IDLE)}>
            <TargetGrid
              rules={rules}
              onPick={(blueTargetId) =>
                setFlow({ step: "preview", draft: { kind: "double", redTargetId: flow.redTargetId, blueTargetId } })
              }
            />
          </Step>
        )}

        {flow.step === "ring-out" && (
          <Step title="Ring-out: who stepped out?" onCancel={() => setFlow(IDLE)}>
            <SidePicker names={names} onPick={(side) => setFlow({ step: "preview", draft: { kind: "ring_out", side } })} />
          </Step>
        )}

        {flow.step === "penalty-side" && (
          <Step title="Penalty: against which fighter?" onCancel={() => setFlow(IDLE)}>
            <SidePicker
              names={names}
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
          <Step title={`Penalty against ${sideName(flow.side)}: which one?`} tone={flow.side} onCancel={() => setFlow(IDLE)}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {rules.penalties.types.map((type) => (
                <button
                  key={type.id}
                  type="button"
                  className="btn min-h-20 text-xl"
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
            entries={entries}
            draft={flow.draft}
            onConfirm={() => confirm(flow.draft)}
            onCancel={() => setFlow(IDLE)}
            onAfterblow={(draft) => {
              if (draft.afterblow) {
                const { afterblow: _removed, ...rest } = draft;
                void _removed;
                setFlow({ step: "preview", draft: rest });
              } else if (rules.afterblow.mode === "deduct") {
                setFlow({ step: "preview", draft: { ...draft, afterblow: { targetId: null } } });
              } else {
                setFlow({ step: "afterblow", draft });
              }
            }}
          />
        )}

        {flow.step === "undo" && state.last && (
          <Step title="Take back the last entry?" onCancel={() => setFlow(IDLE)} cancelLabel="Keep it">
            <p className="text-2xl font-bold">{describeScored(rules, state.last)}</p>
            <p className="mt-2 text-lg text-soft">
              The entry stays in the match record, marked as taken back. The score goes back to what it was before.
            </p>
            <button
              type="button"
              className="btn btn-primary mt-4 min-h-20 w-full text-2xl sm:w-auto sm:px-12"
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
            <p className="text-2xl font-bold">
              {state.finish
                ? describeFinish(rules, state.finish, names)
                : describeFinish(
                    rules,
                    {
                      reason: "endedEarly",
                      winner: state.score.red > state.score.blue ? "red" : state.score.blue > state.score.red ? "blue" : "draw",
                    },
                    names,
                  )}
            </p>
            <p className="digits mt-2 text-xl">
              Red {state.score.red}, Blue {state.score.blue}
            </p>
            {!state.finish && (
              <p className="notice notice-warn mt-3">
                The match has not reached its end under the rules. Only finish it now if the referee has ended it.
              </p>
            )}
            <p className="mt-3 text-lg text-soft">
              Once confirmed, the result is final on this screen and the next match loads.
            </p>
            <button
              type="button"
              className="btn btn-primary mt-4 min-h-20 w-full text-2xl sm:w-auto sm:px-12"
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
      </section>
    </>
  );
}

function FighterCard({
  side,
  name,
  club,
  score,
  penalties,
}: {
  side: Side;
  name: string;
  club: string;
  score: number;
  penalties: { calls: number; lastLabel: string | null };
}) {
  return (
    <div className={`flex min-w-0 flex-col rounded-2xl p-3 md:p-4 ${side === "red" ? "bg-red" : "bg-blue"}`}>
      <p className="text-sm font-bold uppercase tracking-wide">{sideName(side)}</p>
      <p className="truncate text-xl font-bold md:text-2xl">{name}</p>
      <p className="truncate text-sm md:text-base">{club || " "}</p>
      <p className="digits mt-1 text-6xl font-bold leading-none md:text-7xl">{score}</p>
      <p className="mt-2 min-h-5 text-sm">
        {penalties.calls > 0 ? `Penalties: ${penalties.calls} (last: ${penalties.lastLabel ?? ""})` : "No penalties"}
      </p>
    </div>
  );
}

function Step({
  title,
  tone,
  onCancel,
  cancelLabel = "Cancel",
  children,
}: {
  title: string;
  tone?: Side;
  onCancel: () => void;
  cancelLabel?: string;
  children: React.ReactNode;
}) {
  const border = tone === "red" ? "border-red" : tone === "blue" ? "border-blue" : "border-line";
  return (
    <div className={`flex-1 rounded-2xl border-4 bg-panel p-3 md:p-4 ${border}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">{title}</h2>
        <button type="button" className="btn min-h-14 px-6 text-lg" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
      {children}
    </div>
  );
}

function SidePicker({ names, onPick }: { names: { red: string; blue: string }; onPick: (side: Side) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <button type="button" className="btn btn-red min-h-28 flex-col text-2xl" onClick={() => onPick("red")}>
        Red
        <span className="text-base font-normal">{names.red}</span>
      </button>
      <button type="button" className="btn btn-blue min-h-28 flex-col text-2xl" onClick={() => onPick("blue")}>
        Blue
        <span className="text-base font-normal">{names.blue}</span>
      </button>
    </div>
  );
}

// One large button per target in the rule set, grouped under the headings
// the rule set gives. Nothing about the targets is written into this page.
function TargetGrid({ rules, withActions, onPick }: { rules: RuleSet; withActions?: boolean; onPick: (id: string) => void }) {
  const groups: { heading: string; items: { id: string; label: string; points: number }[] }[] = [];
  for (const target of rules.targets) {
    let group = groups.find((item) => item.heading === target.group);
    if (!group) {
      group = { heading: target.group, items: [] };
      groups.push(group);
    }
    group.items.push(target);
  }
  if (withActions && rules.actions.length > 0) groups.push({ heading: "Other", items: rules.actions });

  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => (
        <div key={group.heading || "targets"}>
          {group.heading && <p className="mb-2 text-base font-semibold text-soft">{group.heading}</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {group.items.map((item) => (
              <button key={item.id} type="button" className="btn min-h-16 flex-col gap-0 text-lg md:min-h-20 md:text-xl" onClick={() => onPick(item.id)}>
                {item.label}
                <span className="text-sm font-normal text-soft">{pointsText(item.points)}</span>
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
  entries,
  draft,
  onConfirm,
  onCancel,
  onAfterblow,
}: {
  rules: RuleSet;
  entries: CurrentMatch["entries"];
  draft: Draft;
  onConfirm: () => void;
  onCancel: () => void;
  onAfterblow: (draft: Extract<Draft, { kind: "hit" }>) => void;
}) {
  const candidate = { ...draft, id: "preview", clockMs: 0 } as ScoringEntry;
  const preview = previewEntry(rules, entries, candidate);
  const { after, scored } = preview;
  const canAfterblow =
    draft.kind === "hit" && rules.afterblow.mode !== "none" && rules.targets.some((target) => target.id === draft.scoreId);

  return (
    <Step title="Check, then confirm" onCancel={onCancel}>
      <p className="text-2xl font-bold md:text-3xl">{describeScored(rules, scored)}</p>
      <p className="digits mt-2 text-xl text-soft">
        Score will be Red {after.score.red}, Blue {after.score.blue}.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary min-h-24 flex-1 px-10 text-3xl sm:min-w-72 sm:flex-none md:min-h-32" onClick={onConfirm}>
          Confirm
        </button>
        {canAfterblow && draft.kind === "hit" && (
          <button
            type="button"
            aria-pressed={Boolean(draft.afterblow)}
            className={`btn min-h-24 flex-1 px-8 text-2xl sm:min-w-56 sm:flex-none md:min-h-32 ${draft.afterblow ? "border-accent" : ""}`}
            onClick={() => onAfterblow(draft)}
          >
            {draft.afterblow ? "Remove afterblow" : "Afterblow"}
          </button>
        )}
      </div>
    </Step>
  );
}
