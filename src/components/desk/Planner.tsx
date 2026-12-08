"use client";

// The day planner: warnings first (a day that will not fit, matches that
// now run into a class someone teaches or helps at, people due on two rings
// close together), then every ring's day as a short timeline of
// blocks, one for each run of a division's pool or bracket, with how many
// matches and the rough start and finish. A block opens to show its
// matches a page at a time, with the bracket matches still to come marked
// "predicted". The people entered in several divisions are folded at the
// end.
//
// On an event of several days it plans one day, picked at the top: each
// division's planned start and expected finish that day, and a warning when
// the day's matches will not fit before the hall closes.
//
// Matches are moved from each card's More menu inside an opened block (put
// on now, up, down, another ring), the same menu as the desk's list of
// matches. On a computer a waiting match can also be dragged onto another
// ring.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { StillWorking } from "@/lib/client/still-working";
import { blockCount, planBlocks } from "@/lib/desk-lists";
import { CLASS_CHANGEOVER_MS, classClashText, commitmentLine } from "@/lib/commitments";
import { MINUTE_MS, clashWarningText, dayFitWarning, timelineLine } from "@/lib/planner";
import { clockText } from "@/lib/event-days";
import { clockTime } from "@/lib/queue";
import type { PlannerData, PlannerMatch } from "@/lib/server/planner";
import { MenuItem, MoreMenu } from "../ui/menus";
import { ShowMore, usePaged } from "../ui/paging";
import { Badge, Disclosure, EmptyState, HowThisWorks, PageHeader } from "../ui/parts";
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
        description="When each ring is expected to get through its matches, and who is due in two places at once."
      />
      <DayPicker days={data.days} value={data.dayId} currentId={data.currentDayId} onChange={pickDay} />

      <StillWorking busy={busy} />

      {message && (
        <div
          className={`notice sticky top-20 z-10 flex items-start justify-between gap-3 bg-panel ${message.tone === "good" ? "notice-good" : "notice-warn"}`}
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
      <ClassWarnings data={data} />
      <ClashWarnings data={data} warnings={warnings} />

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
                  <span className="digits w-32 shrink-0 font-semibold">{item.startTime ? `From ${clockText(item.startTime)}` : "No start set"}</span>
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

      <p className="text-base text-soft">The times are a guess, from how long each division&apos;s matches take. Open a block to see and move its matches.</p>

      <div className={`grid gap-4 ${columns}`}>
        {data.rings.map((ring) => (
          <RingColumn key={ring.number} ring={ring} rings={data.rings.map((item) => item.number)} busy={busy} act={act} />
        ))}
      </div>

      <PeopleInSeveral data={data} />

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
    </DeskShell>
  );
}

// Matches that now run into a class one of their fighters teaches, assists
// at or volunteers for (from the club website's class times), with who,
// which class and by how much. Shown only when someone here has a class
// that day.
function ClassWarnings({ data }: { data: PlannerData }) {
  if (data.classClashes.length === 0 && data.classesToday.length === 0) return null;
  if (data.classClashes.length === 0) {
    return (
      <section className="notice border-line flex flex-col gap-2 text-soft" aria-labelledby="classTimesHeading" data-class-warnings="none">
        <h2 id="classTimesHeading" className="text-lg font-bold text-white">
          Classes of people entered here
        </h2>
        <p>No match is expected to run into one, counting {Math.round(CLASS_CHANGEOVER_MS / MINUTE_MS)} minutes either side to change and get there.</p>
        <ul className="flex flex-col gap-1">
          {data.classesToday.slice(0, 6).map((item) => (
            <li key={`${item.personId}-${item.sessionId}-${item.role}`} className="break-words">
              {item.name}: {commitmentLine(item, clockTime)}
            </li>
          ))}
        </ul>
        {data.classesToday.length > 6 && <p className="text-sm">And {data.classesToday.length - 6} more classes.</p>}
      </section>
    );
  }
  return (
    <section className="notice notice-warn flex flex-col gap-2" aria-labelledby="classTimesHeading" data-class-warnings={data.classClashes.length}>
      <h2 id="classTimesHeading" className="text-lg font-bold">
        {data.classClashes.length === 1 ? "1 match runs into a class" : `${data.classClashes.length} matches run into a class`}
      </h2>
      <ul className="flex flex-col gap-1">
        {data.classClashes.map((clash) => (
          <li key={`${clash.personId}-${clash.matchKey}-${clash.classStart}`} className="break-words">
            {classClashText(clash, clockTime)}
          </li>
        ))}
      </ul>
      <p className="text-sm">The class times come from the club website. A ring does not pass over a match for a class by itself.</p>
    </section>
  );
}

// People due on two rings close together, first on the page, each with
// what the warning is. A quiet line when there are none.
function ClashWarnings({ data, warnings }: { data: PlannerData; warnings: number }) {
  const warned = data.clashes.filter((person) => person.warnings.length > 0);
  if (data.clashes.length === 0) return null;
  if (warned.length === 0) {
    return (
      <p className="notice border-line text-soft" role="status" data-clash-warnings="none">
        Nobody is due on two rings close together.
      </p>
    );
  }
  const SHOWN = 8;
  return (
    <section className="notice notice-warn flex flex-col gap-2" aria-labelledby="clashWarningsHeading" data-clash-warnings={warnings}>
      <h2 id="clashWarningsHeading" className="text-lg font-bold">
        {warnings === 1 ? "1 warning: someone is due on two rings close together" : `${warnings} warnings: people due on two rings close together`}
      </h2>
      <ul className="flex flex-col gap-1">
        {warned.slice(0, SHOWN).flatMap((person) =>
          person.warnings.map((warning, index) => (
            <li key={`${person.id}-${index}`} className="break-words">
              {clashWarningText(person.name, warning, clockTime)}
            </li>
          )),
        )}
      </ul>
      {warned.length > SHOWN && <p className="text-sm">And {warned.length - SHOWN} more people, under People in more than one division at the end of the page.</p>}
      <p className="text-sm">A ring never starts a match while one of its fighters is on another ring, so a warning means a wait, not a clash.</p>
    </section>
  );
}

// Everyone entered in more than one division, with where and when each is
// due: folded at the end of the page, a page at a time.
function PeopleInSeveral({ data }: { data: PlannerData }) {
  const page = usePaged(data.clashes);
  return (
    <Disclosure title={`People in more than one division (${data.clashes.length})`} icon="fighters" bodyClassName="flex flex-col gap-3 px-4 pb-4 text-base" data-clashes>
      {data.clashes.length === 0 ? (
        <p className="text-soft">Nobody is entered in more than one division, so nobody can be due on two rings at once.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {page.shown.map((person) => (
              <li key={person.id} className="rounded-xl border border-line p-3" data-clash={person.id}>
                <p className="font-bold text-white">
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
                  <ul className="mt-1 flex flex-col gap-1 text-white">
                    {person.due.slice(0, 6).map((item) => (
                      <li key={item.key}>
                        <span className="digits font-semibold">{item.underWay ? "On now" : item.start === null ? "Not known" : clockTime(item.start)}</span> ring{" "}
                        {item.ringNumber}, {item.division}
                        {item.stage ? `, ${item.stage}` : ""}
                        {item.predicted ? <span className="text-soft"> (predicted)</span> : null}
                      </li>
                    ))}
                    {person.due.length > 6 && <li className="text-soft">And {person.due.length - 6} more matches.</li>}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <ShowMore {...page.more} />
        </>
      )}
    </Disclosure>
  );
}

function RingColumn({ ring, rings, busy, act }: { ring: PlannerData["rings"][number]; rings: number[]; busy: boolean; act: Act }) {
  const [over, setOver] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const blocks = planBlocks(ring.matches);
  const current = ring.matches.find((match) => match.status === "on now") ?? ring.matches.find((match) => match.status === "next");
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
        <>
          <p className="text-base text-soft">
            {ring.matches.length === 1 ? "1 match" : `${ring.matches.length} matches`}. Free at about {clockTime(ring.freeAt)}.
          </p>
          {current && (
            <p className="mt-1 break-words text-base">
              <span className="font-semibold text-soft">{current.status === "on now" ? "On now: " : "Next: "}</span>
              {current.red.name} against {current.blue.name}
            </p>
          )}
        </>
      )}
      <ol className="mt-3 flex flex-col gap-2" data-plan-blocks={ring.number}>
        {blocks.map((block) => {
          const open = openKey === block.key;
          return (
            <li key={block.key} className={`rounded-xl border ${open ? "border-soft" : "border-line"}`} data-plan-block={block.key}>
              <button
                type="button"
                className="flex min-h-12 w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2 text-left hover:bg-raised/50"
                aria-expanded={open}
                onClick={() => setOpenKey(open ? null : block.key)}
              >
                <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
                  <span className="digits font-bold">
                    {block.start === null ? "Time not known" : `${clockTime(block.start)} to ${block.end === null ? "not known" : clockTime(block.end)}`}
                  </span>
                  <span className="text-sm text-soft">{blockCount(block)}</span>
                </span>
                <span className="flex w-full flex-wrap items-center gap-2">
                  <span className="min-w-0 break-words font-semibold">
                    {block.division}, {block.label}
                  </span>
                  {block.onNow && <Badge tone="info">On now</Badge>}
                </span>
                <span className="text-sm text-soft underline underline-offset-4">{open ? "Hide its matches" : "Show its matches"}</span>
              </button>
              {open && <BlockMatches matches={block.matches} ringNumber={ring.number} rings={rings} busy={busy} act={act} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// An opened block's matches, a page at a time, each with its More menu.
function BlockMatches({ matches, ringNumber, rings, busy, act }: { matches: PlannerMatch[]; ringNumber: number; rings: number[]; busy: boolean; act: Act }) {
  const page = usePaged(matches, 10);
  return (
    <div className="flex flex-col gap-2 border-t border-line p-2">
      <ol className="flex flex-col gap-2">
        {page.shown.map((match) => (
          <MatchCard key={match.key} match={match} ringNumber={ringNumber} rings={rings} busy={busy} act={act} />
        ))}
      </ol>
      <ShowMore {...page.more} />
    </div>
  );
}

function MatchCard({ match, ringNumber, rings, busy, act }: { match: PlannerMatch; ringNumber: number; rings: number[]; busy: boolean; act: Act }) {
  const pair = `${match.red.name} against ${match.blue.name}`;
  const label =
    match.status === "on now" ? "On now" : match.status === "next" ? "Next" : match.status === "predicted" ? "Predicted" : null;
  return (
    <li
      className={`rounded-xl border px-3 py-2 ${match.predicted ? "border-dashed border-line bg-ink/40" : "border-line"}`}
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
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="digits font-bold">{match.start === null ? "Time not known" : clockTime(match.start)}</span>
            {label && <span className={`text-sm font-semibold ${match.status === "on now" || match.status === "next" ? "text-white" : "text-soft"}`}>{label}</span>}
            {match.stage && !match.stage.startsWith("Pool") && <span className="text-sm text-soft">{match.stage}</span>}
          </p>
          <p className="break-words">{pair}</p>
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
