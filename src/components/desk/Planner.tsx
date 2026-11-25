"use client";

// The day planner: every ring's list as a timeline with rough start times,
// the bracket matches still to come marked "predicted", and the people
// entered in several divisions with where and when each is due.
//
// On an event of several days it plans one day, picked at the top: each
// division's planned start and expected finish that day, and a warning when
// the day's matches will not fit before the hall closes.
//
// Matches are moved from each card's More menu (put on now, up, down,
// another ring), the same menu as the desk's list of matches. On a computer
// a waiting match can also be dragged onto another ring.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { StillWorking } from "@/lib/client/still-working";
import { MINUTE_MS, clashWarningText, dayFitWarning, timelineLine } from "@/lib/planner";
import { clockTime } from "@/lib/queue";
import type { PlannerData, PlannerMatch } from "@/lib/server/planner";
import { MenuItem, MoreMenu } from "../ui/menus";
import { EmptyState, HowThisWorks, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { DayPicker } from "./days";

type Message = { tone: "good" | "warn"; text: string };
type Act = (body: Record<string, unknown>) => Promise<void>;

const minutes = (ms: number) => {
  const value = Math.max(1, Math.round(ms / MINUTE_MS));
  return value === 1 ? "1 minute" : `${value} minutes`;
};

export function Planner({ initial }: { initial: PlannerData }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const router = useRouter();
  const dayRef = useRef(initial.dayId);
  const multi = data.days.length > 1;
  const shownDay = data.days.find((day) => day.id === data.dayId);
  const running = data.days.find((day) => day.id === data.currentDayId);

  const reload = useCallback(async () => {
    try {
      const fresh = await api<PlannerData>(`/api/desk/planner?day=${encodeURIComponent(dayRef.current)}`, { timeoutMs: 8000 });
      if (fresh.dayId === dayRef.current) setData(fresh);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 401) router.replace("/sign-in");
    }
  }, [router]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!busyRef.current && !document.hidden) void reload();
    }, 10_000);
    return () => clearInterval(timer);
  }, [reload]);

  const act: Act = useCallback(
    async (body) => {
      busyRef.current = true;
      setBusy(true);
      try {
        const result = await api<{ message: string | null }>("/api/desk", { body, heavy: true });
        setMessage(result.message ? { tone: "good", text: result.message } : null);
        await reload();
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) {
          router.replace("/sign-in");
          return;
        }
        setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [reload, router],
  );

  const pickDay = (dayId: string) => {
    dayRef.current = dayId;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("day", dayId);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // The address not changing only matters for a reload.
    }
    void reload();
  };

  const warnings = data.clashes.reduce((sum, person) => sum + person.warnings.length, 0);
  const fitWarning = dayFitWarning(multi ? (shownDay?.name ?? "This day") : "Today", data.day.fit, clockTime);
  const columns = data.rings.length >= 3 ? "lg:grid-cols-3" : data.rings.length === 2 ? "lg:grid-cols-2" : "";

  return (
    <DeskShell page="planner" eventName={data.tournamentName} dayTitle={multi ? running?.title : undefined}>
      <PageHeader
        title={multi ? `Day planner, ${shownDay?.name ?? ""}` : "Day planner"}
        description="Every ring's list as a timeline with rough start times, and who is due in two places."
      />
      <DayPicker days={data.days} value={data.dayId} currentId={data.currentDayId} onChange={pickDay} />

      <StillWorking busy={busy} />

      {message && (
        <div
          className={`notice sticky top-2 z-10 flex items-start justify-between gap-3 bg-panel ${message.tone === "good" ? "notice-good" : "notice-warn"}`}
          role={message.tone === "warn" ? "alert" : "status"}
        >
          <p className="min-w-0 break-words">{message.text}</p>
          <button type="button" className="btn btn-small shrink-0" onClick={() => setMessage(null)}>
            OK
          </button>
        </div>
      )}

      {fitWarning && (
        <p className="notice notice-warn" role="alert" data-day-fit>
          {fitWarning}
        </p>
      )}

      {multi && (
        <section className="card" aria-labelledby="timelineHeading" data-day-timeline>
          <h2 id="timelineHeading" className="text-2xl font-bold">
            {shownDay?.title ?? "The day"}
          </h2>
          <p className="mt-1 text-base text-soft">
            {data.day.rings.length === 1 ? `Ring ${data.day.rings[0]}` : `Rings ${data.day.rings.join(", ")}`} in use.{" "}
            {data.day.fit.closesAt !== null ? `The hall closes at ${clockTime(data.day.fit.closesAt)}. ` : "No closing time set: add one under Settings, Event. "}
            {data.timeline.length > 0 ? `The last match is expected to end at about ${clockTime(data.day.fit.endsAt)}.` : ""}
          </p>
          {data.timeline.length === 0 ? (
            <p className="mt-2 text-base text-soft">No division is fought on this day yet. Put divisions on their days from Divisions.</p>
          ) : (
            <ul className="mt-3 flex flex-col divide-y divide-line">
              {data.timeline.map((item) => (
                <li key={item.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2" data-timeline-division={item.id}>
                  <span className="digits w-28 shrink-0 font-semibold">{item.startTime ? `From ${item.startTime}` : "No start set"}</span>
                  <span className="min-w-0 flex-1 basis-48">
                    <a className="inline-flex min-h-12 items-center font-semibold underline" href={`/desk/division/${item.id}`}>
                      {item.name}
                    </a>
                    <span className="block text-sm text-soft">
                      {item.part}. {timelineLine(item, clockTime)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="text-base text-soft">The times are a guess, worked out from how long each division&apos;s matches take.</p>
      <HowThisWorks title="How the times are worked out">
        <p>
          Each ring takes its matches in order, passing over one whose fighter is fighting elsewhere
          {data.restSeconds > 0 ? ` or resting (${minutes(data.restSeconds * 1000)} between fights)` : ""}. Bracket matches whose
          fighters are not known yet are shown as <strong>predicted</strong>.
        </p>
        <ul className="flex flex-col gap-1">
          {data.divisions.map((division) => (
            <li key={division.id} className="flex flex-wrap items-center gap-x-3">
              <span>
                {division.name}:{" "}
                {division.finished === 0
                  ? `${minutes(division.guessMinutes * MINUTE_MS)} a match (the starting guess).`
                  : `about ${minutes(division.lengthMs)} a match, learned from ${division.finished === 1 ? "1 finished match" : `${division.finished} finished matches`}.`}
              </span>
              <a className="inline-flex min-h-12 min-w-12 items-center font-semibold text-white underline underline-offset-4" href={`/desk/division/${division.id}`}>
                Change it
              </a>
            </li>
          ))}
        </ul>
      </HowThisWorks>

      <section className="card" aria-labelledby="clashHeading">
        <h2 id="clashHeading" className="text-2xl font-bold">
          People in more than one division
        </h2>
        {data.clashes.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="Nobody to watch" icon="fighters">
              Nobody is entered in more than one division, so nobody can be due on two rings at once.
            </EmptyState>
          </div>
        ) : (
          <>
            <p className="mt-2 text-base text-soft">
              {warnings === 0
                ? "Nobody is due on two rings close together."
                : warnings === 1
                  ? "1 warning: someone is due on two rings close together."
                  : `${warnings} warnings: people due on two rings close together.`}{" "}
              A ring never starts a match while one of its fighters is on another ring, so a warning means a wait, not a clash.
            </p>
            <ul className="mt-3 flex flex-col gap-3">
              {data.clashes.map((person) => (
                <li key={person.id} className="rounded-xl border border-line p-3" data-clash={person.id}>
                  <p className="font-bold">
                    {person.name} <span className="font-normal text-soft">({person.divisions.join(", ")})</span>
                  </p>
                  {person.warnings.map((warning, index) => (
                    <p key={index} className="mt-1 font-semibold text-warn">
                      {clashWarningText(person.name, warning, clockTime)}
                    </p>
                  ))}
                  {person.due.length === 0 ? (
                    <p className="mt-1 text-soft">No matches listed yet.</p>
                  ) : (
                    <ul className="mt-1 flex flex-col gap-1">
                      {person.due.map((item) => (
                        <li key={item.key} className="text-base">
                          <span className="digits font-semibold">{item.underWay ? "On now" : item.start === null ? "Not known" : clockTime(item.start)}</span>{" "}
                          ring {item.ringNumber}, {item.division}
                          {item.stage ? `, ${item.stage}` : ""}
                          {item.predicted ? <span className="text-soft"> (predicted)</span> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <div className={`grid gap-4 ${columns}`}>
        {data.rings.map((ring) => (
          <RingColumn key={ring.number} ring={ring} rings={data.rings.map((item) => item.number)} busy={busy} act={act} />
        ))}
      </div>
    </DeskShell>
  );
}

function RingColumn({ ring, rings, busy, act }: { ring: PlannerData["rings"][number]; rings: number[]; busy: boolean; act: Act }) {
  const [over, setOver] = useState(false);
  return (
    <section
      className={`card min-w-0 ${over ? "border-accent" : ""}`}
      aria-labelledby={`ring-${ring.number}`}
      data-ring={ring.number}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("text/x-match")) {
          event.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        setOver(false);
        const text = event.dataTransfer.getData("text/x-match");
        if (!text) return;
        event.preventDefault();
        const { matchId, from } = JSON.parse(text) as { matchId: string; from: number };
        if (from !== ring.number) void act({ action: "moveMatch", matchId, ringNumber: ring.number });
      }}
    >
      <h2 id={`ring-${ring.number}`} className="text-2xl font-bold">
        Ring {ring.number}
      </h2>
      {ring.matches.length === 0 ? (
        <div className="mt-3">
          <EmptyState title="No matches on this ring">Matches appear here once a division puts them on this ring.</EmptyState>
        </div>
      ) : (
        <p className="text-base text-soft">Free at about {clockTime(ring.freeAt)}.</p>
      )}
      <ol className="mt-3 flex flex-col gap-2">
        {ring.matches.map((match) => (
          <MatchCard key={match.key} match={match} ringNumber={ring.number} rings={rings} busy={busy} act={act} />
        ))}
      </ol>
    </section>
  );
}

function MatchCard({ match, ringNumber, rings, busy, act }: { match: PlannerMatch; ringNumber: number; rings: number[]; busy: boolean; act: Act }) {
  const pair = `${match.red.name} against ${match.blue.name}`;
  const label =
    match.status === "on now" ? "On now" : match.status === "next" ? "Next" : match.status === "predicted" ? "Predicted" : null;
  return (
    <li
      className={`rounded-xl border p-3 ${match.predicted ? "border-dashed border-line bg-ink/40" : "border-line"}`}
      draggable={match.canMove}
      onDragStart={(event) => {
        if (!match.matchId) return;
        event.dataTransfer.setData("text/x-match", JSON.stringify({ matchId: match.matchId, from: ringNumber }));
        event.dataTransfer.effectAllowed = "move";
      }}
      data-plan-match={match.key}
      data-predicted={match.predicted ? "yes" : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="digits text-xl font-bold">{match.start === null ? "Time not known" : clockTime(match.start)}</span>
            <span className="text-sm text-soft">about {minutes(match.lengthMs)}</span>
          </p>
          <p className="mt-1 break-words font-semibold">{pair}</p>
          <p className="break-words text-sm text-soft">
            {match.division}
            {match.stage ? `, ${match.stage}` : ""}
            {label ? (
              <span className={`ml-2 font-semibold ${match.status === "on now" || match.status === "next" ? "text-white" : "text-soft"}`}>{label}</span>
            ) : null}
          </p>
          {match.waitingFor && (
            <p className="mt-1 text-sm text-warn">
              {match.restingUntil !== null ? `${match.waitingFor}, until ${clockTime(match.restingUntil)}` : match.waitingFor}.
            </p>
          )}
        </div>
        {match.canMove && <PlanMenu match={match} pair={pair} ringNumber={ringNumber} rings={rings} busy={busy} act={act} />}
      </div>
    </li>
  );
}

// The same actions as a row on the Matches page, behind one More button so
// the timeline stays easy to scan.
function PlanMenu({ match, pair, ringNumber, rings, busy, act }: { match: PlannerMatch; pair: string; ringNumber: number; rings: number[]; busy: boolean; act: Act }) {
  const [moving, setMoving] = useState(false);
  return (
    <MoreMenu label={`More for ${pair}`} disabled={busy}>
      {(close) =>
        moving ? (
          <>
            <p className="px-3 pt-1 text-sm font-semibold text-soft">Move to the end of ring</p>
            <div className="grid grid-cols-4 gap-1">
              {rings
                .filter((number) => number !== ringNumber)
                .map((number) => (
                  <button
                    key={number}
                    type="button"
                    role="menuitem"
                    className="btn btn-small px-2"
                    onClick={() => {
                      close();
                      setMoving(false);
                      void act({ action: "moveMatch", matchId: match.matchId, ringNumber: number });
                    }}
                  >
                    {number}
                  </button>
                ))}
            </div>
            <MenuItem onSelect={() => setMoving(false)}>Back</MenuItem>
          </>
        ) : (
          <>
            {match.canPutOnNow && (
              <MenuItem
                onSelect={() => {
                  close();
                  void act({ action: "putMatchOnNow", matchId: match.matchId });
                }}
              >
                Put on now
              </MenuItem>
            )}
            <MenuItem
              disabled={!match.canMoveUp}
              onSelect={() => {
                close();
                void act({ action: "shiftMatch", matchId: match.matchId, direction: "up" });
              }}
            >
              Move up
            </MenuItem>
            <MenuItem
              disabled={!match.canMoveDown}
              onSelect={() => {
                close();
                void act({ action: "shiftMatch", matchId: match.matchId, direction: "down" });
              }}
            >
              Move down
            </MenuItem>
            {rings.length > 1 && <MenuItem onSelect={() => setMoving(true)}>Move to ring</MenuItem>}
          </>
        )
      }
    </MoreMenu>
  );
}
