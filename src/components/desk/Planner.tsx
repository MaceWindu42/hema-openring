"use client";

// The day planner: every ring's list as a timeline with rough start times,
// the bracket matches still to come marked "predicted", and the people
// entered in several divisions with where and when each is due.
//
// Matches are moved with buttons (up, down, another ring, put on now), the
// same actions as the desk's list. On a computer a waiting match can also
// be dragged onto another ring.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { StillWorking } from "@/lib/client/still-working";
import { MINUTE_MS, clashWarningText } from "@/lib/planner";
import { clockTime } from "@/lib/queue";
import type { PlannerData, PlannerMatch } from "@/lib/server/planner";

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

  const reload = useCallback(async () => {
    try {
      const fresh = await api<PlannerData>("/api/desk/planner", { timeoutMs: 8000 });
      setData(fresh);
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

  const warnings = data.clashes.reduce((sum, person) => sum + person.warnings.length, 0);
  const columns = data.rings.length >= 3 ? "lg:grid-cols-3" : data.rings.length === 2 ? "lg:grid-cols-2" : "";

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 p-4 pb-24 sm:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold text-soft">{data.tournamentName}</p>
          <h1 className="text-3xl font-bold sm:text-4xl">Day planner</h1>
        </div>
        <a className="btn" href="/desk">
          Back to the desk
        </a>
      </header>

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

      <section className="card">
        <p className="text-base">
          The times are a guess. Each ring takes its matches in order, passing over one whose fighter is fighting elsewhere
          {data.restSeconds > 0 ? ` or resting (${minutes(data.restSeconds * 1000)} between fights)` : ""}. Bracket matches whose
          fighters are not known yet are shown as <strong>predicted</strong>.
        </p>
        <ul className="mt-2 flex flex-col gap-1 text-base text-soft">
          {data.divisions.map((division) => (
            <li key={division.id}>
              {division.name}: about {minutes(division.lengthMs)} a match,{" "}
              {division.finished === 0
                ? `the starting guess of ${minutes(division.guessMinutes * MINUTE_MS)}`
                : `learned from ${division.finished === 1 ? "1 finished match" : `${division.finished} finished matches`}`}
              .{" "}
              <a className="underline" href={`/desk/division/${division.id}`}>
                Change it on the division&apos;s page
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="card" aria-labelledby="clashHeading">
        <h2 id="clashHeading" className="text-2xl font-bold">
          People in more than one division
        </h2>
        {data.clashes.length === 0 ? (
          <p className="mt-2 text-base text-soft">Nobody is entered in more than one division.</p>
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
    </main>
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
      <p className="text-base text-soft">
        {ring.matches.length === 0 ? "Nothing listed." : `Free at about ${clockTime(ring.freeAt)}.`}
      </p>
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
      className={`rounded-xl border p-3 ${match.predicted ? "border-dashed border-line opacity-80" : "border-line"}`}
      draggable={match.canMove}
      onDragStart={(event) => {
        if (!match.matchId) return;
        event.dataTransfer.setData("text/x-match", JSON.stringify({ matchId: match.matchId, from: ringNumber }));
        event.dataTransfer.effectAllowed = "move";
      }}
      data-plan-match={match.key}
      data-predicted={match.predicted ? "yes" : undefined}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="digits text-xl font-bold">{match.start === null ? "Time not known" : clockTime(match.start)}</p>
        <p className="text-sm text-soft">about {minutes(match.lengthMs)}</p>
      </div>
      <p className="mt-1 break-words font-semibold">{pair}</p>
      <p className="break-words text-sm text-soft">
        {match.division}
        {match.stage ? `, ${match.stage}` : ""}
        {label ? (
          <span className={`ml-2 font-semibold ${match.status === "on now" || match.status === "next" ? "text-accent" : "text-soft"}`}>{label}</span>
        ) : null}
      </p>
      {match.waitingFor && (
        <p className="mt-1 text-sm text-warn">
          {match.restingUntil !== null ? `${match.waitingFor}, until ${clockTime(match.restingUntil)}` : match.waitingFor}.
        </p>
      )}
      {match.canMove && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="btn btn-small" disabled={busy || !match.canMoveUp} aria-label={`Move ${pair} up`} onClick={() => act({ action: "shiftMatch", matchId: match.matchId, direction: "up" })}>
            Up
          </button>
          <button
            type="button"
            className="btn btn-small"
            disabled={busy || !match.canMoveDown}
            aria-label={`Move ${pair} down`}
            onClick={() => act({ action: "shiftMatch", matchId: match.matchId, direction: "down" })}
          >
            Down
          </button>
          {match.canPutOnNow && (
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => act({ action: "putMatchOnNow", matchId: match.matchId })}>
              Put on now
            </button>
          )}
          {rings.length > 1 && (
            <>
              <label className="sr-only" htmlFor={`plan-move-${match.key}`}>
                Move {pair} to another ring
              </label>
              <select
                id={`plan-move-${match.key}`}
                className="field w-auto min-w-36"
                value=""
                disabled={busy}
                onChange={(event) => {
                  if (event.target.value) void act({ action: "moveMatch", matchId: match.matchId, ringNumber: Number(event.target.value) });
                }}
              >
                <option value="">Move to ring</option>
                {rings
                  .filter((number) => number !== ringNumber)
                  .map((number) => (
                    <option key={number} value={number}>
                      Ring {number}
                    </option>
                  ))}
              </select>
            </>
          )}
        </div>
      )}
    </li>
  );
}
