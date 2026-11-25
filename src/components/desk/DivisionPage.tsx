"use client";

// One division on the organiser's desk, from the draw to the final: its
// format, the pools and who is in them, each pool's table, who advances, the
// bracket and the placings.
//
// This page only shows what the server sends and asks the server to make
// each change. The draw, the tables, the seeding and the bracket are all
// worked out on the server by the plain functions in src/lib/tournament.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { GEAR_AT_RING_CHOICES } from "@/lib/gear-at-ring";
import { StillWorking } from "@/lib/client/still-working";
import type { DivisionView, DrawPreview } from "@/lib/server/divisions";
import { ADVANCE_MODES } from "@/lib/tournament/formats";
import { lookStyle } from "@/lib/look";
import { Logo } from "../Logo";
import { Badge, ButtonLink, Disclosure, EmptyState, HowThisWorks } from "../ui/parts";
import { BracketParts } from "../division/Bracket";
import { DeskShell } from "./DeskShell";
import { Placings } from "../division/Placings";
import { PoolTable, poolProgress } from "../division/PoolTable";

type Message = { tone: "good" | "warn"; text: string };
type Act = (body: Record<string, unknown>, options?: { confirm?: string }) => Promise<boolean>;
interface Answer {
  message: string | null;
  preview: DrawPreview | null;
  view: DivisionView;
}

// The one thing to do next, in a sentence.
function nextStep(view: DivisionView): string {
  if (view.final) return "This division is final. Download the results below.";
  if (view.placings) return "Every match has a result. Check the placings, then mark the division final.";
  if (view.advanced) return "The bracket is under way. Each winner moves on when the result is confirmed at the ring.";
  if (view.format === "eliminationOnly") return "Check the seeding below, then confirm it to make the bracket.";
  if (!view.poolsDrawn) return "Draw the pools.";
  if (!view.poolMatchesMade) return "Check the pools and their rings, then put the pool matches on the rings.";
  if (!view.poolsComplete) return view.tieBreaksOpen > 0 ? "Tie-break matches are waiting to be fought." : "The pool matches are being fought. The tables below follow as results are confirmed.";
  if (view.format === "poolsOnly") return "Every pool match has a result. Check the placings, then mark the division final.";
  return "Every pool match has a result. Check who advances, then confirm to make the bracket.";
}

export function DivisionPage({ initial }: { initial: DivisionView }) {
  const [view, setView] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [preview, setPreview] = useState<DrawPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const router = useRouter();
  const address = `/api/desk/divisions/${view.id}`;

  // Keep the tables and the bracket fresh while matches are fought.
  useEffect(() => {
    const timer = setInterval(async () => {
      if (busyRef.current || document.hidden) return;
      try {
        const fresh = await api<DivisionView>(address, { timeoutMs: 5000 });
        if (!busyRef.current) setView(fresh);
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) router.replace("/sign-in");
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [address, router]);

  const act: Act = useCallback(
    async (body, options) => {
      if (options?.confirm && !window.confirm(options.confirm)) return false;
      busyRef.current = true;
      setBusy(true);
      try {
        const answer = await api<Answer>(address, { body, heavy: true });
        setView(answer.view);
        if (body.action === "previewDraw") setPreview(answer.preview);
        else if (body.action === "acceptDraw" || body.action === "discardPools") setPreview(null);
        setMessage(answer.message ? { tone: "good", text: answer.message } : null);
        return true;
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) {
          router.replace("/sign-in");
          return false;
        }
        setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
        return false;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [address, router],
  );

  const pooled = view.format !== "eliminationOnly";
  // Once pools are drawn or the bracket is made, the page leads with what
  // is happening, and the settings fold away at the end.
  const running = view.poolsDrawn || view.bracket !== null;
  const settings = (
    <>
      <EditCard view={view} act={act} busy={busy} />
      <FormatCard view={view} act={act} busy={busy} />
      <RulesCard view={view} act={act} busy={busy} />
      <CheckInCard view={view} act={act} busy={busy} />
    </>
  );
  useOpenFoldForHash();
  const rings = Array.from({ length: view.ringCount }, (_, index) => index + 1);
  const ringsInUse = [...new Set(view.matches.filter((match) => match.status !== "finished").map((match) => match.ringNumber))].sort((a, b) => a - b);

  return (
    <DeskShell page="divisions" eventName={view.tournamentName} organiser={view.organiser} crumb={view.name}>
    <div className="flex flex-col gap-6" style={lookStyle(view.look)}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {view.look.logo && <Logo src={view.look.logo} className="h-12 max-w-20" />}
          <h1 className="min-w-0 break-words text-3xl font-bold sm:text-4xl">{view.name}</h1>
          {view.isDemo && <Badge>Made up</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink small href="#edit">
            Rename or edit
          </ButtonLink>
          <ButtonLink small href={`/desk/check-in?division=${view.id}`}>
            Its check-in
          </ButtonLink>
          <ButtonLink small href="/desk/divisions">
            All divisions
          </ButtonLink>
        </div>
      </header>

      <p className="notice border-accent text-lg" role="status" data-next-step>
        <span className="font-bold text-soft">Next: </span>
        {nextStep(view)}
      </p>

      <StillWorking busy={busy} />

      {message && (
        <div
          className={`notice sticky top-2 z-10 flex items-start justify-between gap-3 bg-panel ${message.tone === "good" ? "notice-good" : "notice-warn"}`}
          role={message.tone === "warn" ? "alert" : "status"}
        >
          <p>{message.text}</p>
          <button type="button" className="btn btn-small shrink-0" onClick={() => setMessage(null)}>
            OK
          </button>
        </div>
      )}

      {view.notes.map((note) => (
        <p key={note} className="notice notice-warn" role="alert">
          {note}
        </p>
      ))}

      <JumpLinks view={view} />
      {/* Once made, the bracket is what most people want to see: it comes first. */}
      {view.bracket && <BracketCard view={view} act={act} busy={busy} rings={rings} />}
      {view.placings && <ResultsCard view={view} act={act} busy={busy} />}
      {!running && settings}
      {(pooled ? !view.poolsDrawn : !view.advanced) && <PeopleCard view={view} act={act} busy={busy} />}
      {pooled && <PoolsCard view={view} act={act} busy={busy} preview={preview} clearPreview={() => setPreview(null)} rings={rings} />}
      {view.advance && <AdvanceCard view={view} act={act} busy={busy} rings={rings} />}
      {!view.advance && view.ties.length > 0 && <TiesCard view={view} act={act} busy={busy} />}
      {!view.bracket && view.format !== "poolsOnly" && <BracketToCome view={view} />}
      {!view.placings && <ResultsCard view={view} act={act} busy={busy} />}
      {view.matches.length > 0 && <MatchesCard view={view} act={act} busy={busy} ringsInUse={ringsInUse} />}
      <WithdrawCard view={view} act={act} busy={busy} />
      {running && (
        <Disclosure id="settings" title="Division settings: name, format, rules, check-in and gear" big bodyClassName="flex flex-col gap-6 px-2 pb-4 sm:px-4" data-division-settings>
          {settings}
        </Disclosure>
      )}
    </div>
    </DeskShell>
  );
}

// ---------------------------------------------------------------------------
// Getting around the page, renaming, and what can still change
// ---------------------------------------------------------------------------

// A link to a part of the page inside a folded section opens the fold, so
// "Rename or edit" and the jump links still land on what they name.
function useOpenFoldForHash() {
  useEffect(() => {
    const open = () => {
      const id = window.location.hash.slice(1);
      if (!id) return;
      const target = document.getElementById(id);
      const fold = target?.closest("details");
      if (target && fold && !fold.open) {
        fold.open = true;
        target.scrollIntoView();
      }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
}

// Links to each part of this long page, in the order the page shows them,
// with the part that matters now marked. One row that scrolls sideways on a
// phone, so it never takes the first screen.
function JumpLinks({ view }: { view: DivisionView }) {
  const pooled = view.format !== "eliminationOnly";
  const running = view.poolsDrawn || view.bracket !== null;
  const now = view.placings ? "#results" : view.bracket ? "#bracket" : view.poolsDrawn ? "#pools" : "#edit";
  const settings = [
    { href: "#edit", label: "Edit" },
    { href: "#rules", label: "Rules" },
    { href: "#check-in", label: "Check-in and gear" },
  ];
  const links = [
    ...(view.bracket ? [{ href: "#bracket", label: "Bracket" }] : []),
    ...(view.placings ? [{ href: "#results", label: "Placings" }] : []),
    ...(running ? [] : settings),
    ...(pooled ? [{ href: "#pools", label: "Pools" }] : []),
    ...(!view.bracket && view.format !== "poolsOnly" ? [{ href: "#bracket", label: "Bracket" }] : []),
    ...(!view.placings ? [{ href: "#results", label: "Placings" }] : []),
    ...(view.matches.length > 0 ? [{ href: "#matches", label: "Matches" }] : []),
    { href: "#withdrawals", label: "Withdrawals" },
    ...(running ? settings : []),
  ];
  return (
    <nav aria-label="On this page" className="-mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" data-jump-links>
      <span className="shrink-0 text-sm font-semibold uppercase tracking-label text-faint">On this page</span>
      {links.map((link) => (
        <ButtonLink key={link.href} small className={`shrink-0 ${link.href === now ? "btn-on" : ""}`} aria-current={link.href === now ? "location" : undefined} href={link.href}>
          {link.label}
        </ButtonLink>
      ))}
      <ButtonLink small className="shrink-0" href={`/desk/brackets?division=${view.id}`}>
        Pools and brackets page
      </ButtonLink>
    </nav>
  );
}

// Where the bracket will be, before it is made.
function BracketToCome({ view }: { view: DivisionView }) {
  return (
    <section className="card" data-card="bracket" id="bracket">
      <h2 className="text-2xl font-bold">Bracket</h2>
      <div className="mt-3">
        <EmptyState title="No bracket yet" icon="bracket">
          {view.format === "eliminationOnly"
            ? "It appears here once the seeding is confirmed."
            : "It appears here once the pools are finished and who advances is confirmed."}{" "}
          {view.bracketType === "double" ? "It is double elimination: a winners bracket, a losers bracket and a grand final." : ""}
        </EmptyState>
      </div>
    </section>
  );
}

// Rename the division at any time, and see what else can still change and
// why the rest cannot.
function EditCard({ view, act, busy }: CardProps) {
  const [name, setName] = useState(view.name);
  const tidy = name.replace(/\s+/g, " ").trim();
  const fixed = (why: string | null) => (why ? `Fixed: ${why}` : "Can change now.");
  const rows: { label: string; text: string; href: string; open: boolean }[] = [
    { label: "Name", text: "Can change at any time. Every screen shows the new name within a few seconds.", href: "#edit", open: true },
    { label: "Rule set", text: "Can change at any time. Matches already started keep the rules they were fought under.", href: "#rules", open: true },
    { label: "What the scorekeeper taps", text: "Can change at any time. It does not change what a hit scores.", href: "#rules", open: true },
    { label: "Format", text: view.locks.format ? `Fixed: ${view.locks.format}` : "Can change until the pools are drawn (or, with no pools, the bracket is made).", href: "#format", open: view.locks.format === null },
    ...(view.format !== "poolsOnly"
      ? [
          { label: "Kind of bracket", text: view.locks.bracketType ? `Fixed: ${view.locks.bracketType}` : "Can change until the bracket is made.", href: "#format", open: view.locks.bracketType === null },
          ...(view.format !== "eliminationOnly" ? [{ label: "Who advances", text: fixed(view.locks.advance), href: "#format", open: view.locks.advance === null }] : []),
        ]
      : []),
    { label: "Seed numbers", text: fixed(view.locks.seeds), href: "#people", open: view.locks.seeds === null },
    { label: "Gear check and checklist", text: "Can change at any time.", href: "#check-in", open: true },
  ];
  return (
    <section className="card" data-card="edit" id="edit">
      <h2 className="text-2xl font-bold">Edit this division</h2>
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void act({ action: "rename", name: tidy });
        }}
      >
        <div className="min-w-0 flex-1 basis-64">
          <label className="label" htmlFor="divisionName">
            Name
          </label>
          <input id="divisionName" className="field" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} required data-rename />
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy || tidy === "" || tidy === view.name}>
          Save the name
        </button>
      </form>
      <p className="hint">Renaming changes only what is shown. Scores, people, screens and the website link all stay as they are.</p>
      <h3 className="mt-4 text-lg font-bold">What can still change</h3>
      <ul className="mt-2 flex flex-col gap-2" data-edit-locks>
        {rows.map((row) => (
          <li key={row.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line px-3 py-2">
            <Badge tone={row.open ? "good" : "neutral"}>{row.open ? "Can change" : "Fixed"}</Badge>
            <span className="font-semibold">{row.label}</span>
            <span className="min-w-0 flex-1 basis-56 text-sm text-soft">{row.text}</span>
            {row.href !== "#edit" && (
              <a className="inline-flex min-h-12 items-center text-sm underline" href={row.href}>
                Go there
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Rule set and what the scorekeeper records
// ---------------------------------------------------------------------------

function RulesCard({ view, act, busy }: CardProps) {
  return (
    <section className="card" data-card="rules" id="rules">
      <h2 className="text-2xl font-bold">Rules and scoring</h2>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <label className="label" htmlFor="divisionRuleSet">
            Rule set
          </label>
          <select
            id="divisionRuleSet"
            className="field"
            value={view.ruleSetId}
            disabled={busy}
            onChange={(event) => act({ action: "setRuleSet", ruleSetId: event.target.value })}
          >
            {view.ruleSets.map((rules) => (
              <option key={rules.id} value={rules.id}>
                {rules.label}
              </option>
            ))}
          </select>
        </div>
        <ButtonLink href={`/desk/rulesets/${view.ruleSetId}`} data-read-rules>
          Read this rule set
        </ButtonLink>
      </div>
      <p className="hint">
        What each hit scores and how a match ends. Matches that have not started follow a change. Matches started or finished keep the rules they
        were fought under.
      </p>

      <fieldset className="mt-5" data-recording>
        <legend className="label">What the scorekeeper taps for a hit</legend>
        <p className="hint mb-2">To suit how the referees call. The points are the same whichever you choose: only how much is written down changes.</p>
        <div className="grid gap-3 lg:grid-cols-3">
          {view.recordingChoices.map((choice) => {
            const on = view.recordingLevel === choice.level;
            return (
              <label
                key={choice.level}
                className={`flex min-h-12 flex-col gap-2 rounded-xl border p-3 ${choice.available ? "cursor-pointer" : "opacity-60"} ${on ? "border-accent bg-raised" : "border-line"}`}
                data-recording-choice={choice.level}
              >
                <span className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="recordingLevel"
                    className="mt-1 h-6 w-6 shrink-0"
                    checked={on}
                    disabled={busy || !choice.available}
                    onChange={() => act({ action: "setRecording", level: choice.level })}
                  />
                  <span>
                    <span className="block font-semibold">{choice.label}</span>
                    <span className="block text-sm text-soft">{choice.explain}</span>
                  </span>
                </span>
                {choice.available ? (
                  <span className="block" aria-label={`The scorekeeper's buttons: ${choice.buttons.join(", ")}`}>
                    <span className="block text-sm font-semibold text-faint">The scorekeeper sees</span>
                    <span className="mt-1 flex flex-wrap gap-1.5" aria-hidden="true">
                      {choice.buttons.map((button) => (
                        <span key={button} className="rounded-lg border border-line bg-ink px-2 py-1 text-sm font-semibold">
                          {button}
                        </span>
                      ))}
                      {choice.more > 0 && <span className="px-1 py-1 text-sm text-soft">and {choice.more} more</span>}
                    </span>
                    {choice.example && <span className="mt-1 block text-sm text-soft">Scoreboard: &quot;{choice.example}&quot;</span>}
                  </span>
                ) : (
                  <span className="block text-sm text-soft">This rule set lists no targets, so this cannot be chosen.</span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}

interface CardProps {
  view: DivisionView;
  act: Act;
  busy: boolean;
}

const withdrawnIds = (view: DivisionView) => new Set(view.people.filter((person) => person.status === "withdrawn").map((person) => person.id));

// ---------------------------------------------------------------------------
// Format
// ---------------------------------------------------------------------------

function FormatCard({ view, act, busy }: CardProps) {
  const [count, setCount] = useState(String(view.advanceCount));
  const format = view.formats.find((item) => item.id === view.format);
  const knockout = view.format !== "poolsOnly";
  const pooled = view.format !== "eliminationOnly";
  return (
    <section className="card" data-card="format" id="format">
      <h2 className="text-2xl font-bold">Format</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="divisionFormat">
            How this division runs
          </label>
          <select
            id="divisionFormat"
            className="field"
            value={view.format}
            disabled={busy || view.locks.format !== null}
            onChange={(event) => act({ action: "setFormat", format: event.target.value })}
          >
            {view.formats.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="hint">{format?.description}</p>
          {view.locks.format && <p className="hint">This cannot change now. {view.locks.format}</p>}
        </div>

        {knockout && (
          <div>
            <label className="label" htmlFor="bracketType">
              Kind of bracket
            </label>
            <select
              id="bracketType"
              className="field"
              value={view.bracketType}
              disabled={busy || view.locks.bracketType !== null}
              onChange={(event) => act({ action: "setFormat", bracketType: event.target.value })}
              data-bracket-type
            >
              {view.bracketTypes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <p className="hint">{view.bracketTypes.find((item) => item.id === view.bracketType)?.description}</p>
            {view.locks.bracketType && <p className="hint">This cannot change now. {view.locks.bracketType}</p>}
          </div>
        )}

        {knockout && view.isDemo && view.bracketType === "single" && view.locks.bracketType === null && (
          <div className="notice sm:col-span-2" data-try-double>
            <p>This is a made-up division. Switch it to double elimination to try a losers bracket and a grand final. You can switch back until the bracket is made.</p>
            <button type="button" className="btn mt-2" disabled={busy} onClick={() => act({ action: "setFormat", bracketType: "double" })}>
              Try double elimination
            </button>
          </div>
        )}

        {knockout && (
          <div>
            {view.bracketType === "double" ? (
              <>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base font-semibold">
                  <input
                    type="checkbox"
                    className="h-6 w-6 accent-[var(--color-accent)]"
                    checked={view.bracketReset}
                    disabled={busy || view.locks.reset !== null}
                    onChange={(event) => act({ action: "setFormat", bracketReset: event.target.checked })}
                    data-bracket-reset
                  />
                  Bracket reset
                </label>
                <p className="hint">
                  {view.bracketReset
                    ? "If the winner of the losers bracket wins the grand final, both have lost once, so a second match decides it."
                    : "The grand final decides it, whoever wins it."}{" "}
                  There is no bronze match: third is the loser of the losers final.
                </p>
                {view.locks.reset && <p className="hint">This cannot change now. {view.locks.reset}</p>}
              </>
            ) : (
              <>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base font-semibold">
                  <input
                    type="checkbox"
                    className="h-6 w-6 accent-[var(--color-accent)]"
                    checked={view.bronzeMatch}
                    disabled={busy || view.locks.bronze !== null}
                    onChange={(event) => act({ action: "setFormat", bronzeMatch: event.target.checked })}
                  />
                  Bronze match
                </label>
                <p className="hint">
                  {view.bronzeMatch
                    ? "The two people who lose the semi-finals fight for third place."
                    : "No match for third place: both people who lose the semi-finals are third."}
                </p>
                {view.locks.bronze && <p className="hint">This cannot change now. {view.locks.bronze}</p>}
              </>
            )}
            <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 text-base font-semibold">
              <input
                type="checkbox"
                className="h-6 w-6 accent-[var(--color-accent)]"
                checked={view.separatePools}
                disabled={busy || view.final}
                onChange={(event) => act({ action: "setFormat", separatePools: event.target.checked })}
                data-separate-pools
              />
              Keep people from the same pool apart in the bracket&apos;s first round
            </label>
            <p className="hint">Where the seeding allows. It never stops the bracket being made. A change affects the next bracket, not one already made.</p>
          </div>
        )}

        {knockout && pooled && (
          <form
            className="sm:col-span-2"
            onSubmit={(event) => {
              event.preventDefault();
              void act({ action: "setFormat", advanceCount: Number(count) });
            }}
          >
            <p className="label">How many go from the pools to the bracket</p>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="sr-only" htmlFor="advanceCount">
                  Number that advance
                </label>
                <input
                  id="advanceCount"
                  className="field w-24"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={128}
                  value={count}
                  disabled={busy || view.locks.advance !== null}
                  onChange={(event) => setCount(event.target.value)}
                  required
                />
              </div>
              <div className="min-w-56 flex-1">
                <label className="sr-only" htmlFor="advanceMode">
                  Overall, or from each pool
                </label>
                <select
                  id="advanceMode"
                  className="field"
                  value={view.advanceMode}
                  disabled={busy || view.locks.advance !== null}
                  onChange={(event) => act({ action: "setFormat", advanceMode: event.target.value })}
                >
                  {ADVANCE_MODES.map((mode) => (
                    <option key={mode.id} value={mode.id}>
                      {mode.id === "overall" ? "overall, the best across every pool" : "from each pool"}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn" disabled={busy || view.locks.advance !== null || Number(count) === view.advanceCount}>
                Save the number
              </button>
            </div>
            <p className="hint">
              {view.advanceText}. {view.locks.advance ? `This cannot change now. ${view.locks.advance}` : "This can change until the bracket is made."}
            </p>
          </form>
        )}
      </div>

      <dl className="mt-4 rounded-xl border border-line p-4">
        <dt className="text-sm font-semibold text-soft">Rule set</dt>
        <dd className="font-semibold">{view.ruleSetName}</dd>
        {pooled && (
          <>
            <dt className="mt-2 text-sm font-semibold text-soft">How pools are ranked</dt>
            <dd data-ranking>{view.rankingText}</dd>
          </>
        )}
        <dd className="hint">
          The ranking comes from the rule set, chosen under Rules and scoring.{" "}
          <a className="inline-flex min-h-12 items-center underline" href={`/desk/rulesets/${view.ruleSetId}`}>
            Read this rule set
          </a>
        </dd>
      </dl>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Check-in and gear, and the planner's minutes per match
// ---------------------------------------------------------------------------

function CheckInCard({ view, act, busy }: CardProps) {
  const [lines, setLines] = useState(view.checkIn.checklist.join("\n"));
  const [minutes, setMinutes] = useState(String(view.checkIn.matchMinutes));
  const saved = view.checkIn.checklist.join("\n");
  const drawMade = view.format === "eliminationOnly" ? view.advanced : view.poolsDrawn;
  return (
    <section className="card" data-card="check-in" id="check-in">
      <h2 className="text-2xl font-bold">Check-in and gear</h2>
      <fieldset className="mt-3" data-gear-at-ring>
        <legend className="label">Gear at the ring</legend>
        <div className="grid gap-2 md:grid-cols-3">
          {GEAR_AT_RING_CHOICES.map((choice) => (
            <label
              key={choice.id}
              className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 ${view.checkIn.gearAtRing === choice.id ? "border-accent bg-raised" : "border-line"}`}
            >
              <input
                type="radio"
                name="gearAtRing"
                className="mt-1 h-6 w-6 shrink-0"
                checked={view.checkIn.gearAtRing === choice.id}
                disabled={busy}
                onChange={() => act({ action: "setCheckIn", gearAtRing: choice.id })}
              />
              <span>
                <span className="block font-semibold">{choice.label}</span>
                <span className="block text-sm text-soft">{choice.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3">
        <HowThisWorks title="How gear at the ring works">
          <p>
            With a gear check at the ring, the scorekeeper&apos;s screen opens a gear check list before the ring&apos;s first match in this
            division: everyone due to fight there, checked once each, in any order. A match can start as soon as both of its fighters are
            checked, so the ring does not have to finish the list first. No sticker, or a failed check, sends the fighter to the gear table:
            their matches wait, the desk shows an alert, and the person&apos;s gear goes back to needing a check. Once their gear is passed
            again (on the check-in page or the desk), the ring checks them again and their matches go ahead.
          </p>
          <p>
            The draw: because the ring checks everyone&apos;s gear before they fight, the draw does not wait for a gear check at the table. With the switch
            below on, it takes everyone who is checked in. With gear at the ring set to None, it takes only people checked in with their gear
            passed.
          </p>
          <p>A passed check at the ring counts as passed, as if checked at the table, and every check is kept with who made it and where.</p>
        </HowThisWorks>
      </div>
      <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="h-6 w-6 shrink-0"
          checked={view.checkIn.drawNeedsCheckIn}
          disabled={busy}
          onChange={(event) => act({ action: "setCheckIn", drawNeedsCheckIn: event.target.checked })}
        />
        <span className="text-base">
          {view.checkIn.gearAtRing === "none"
            ? `Only people who are checked in with their gear passed go into the ${view.format === "eliminationOnly" ? "bracket" : "draw"}`
            : `Only people who are checked in go into the ${view.format === "eliminationOnly" ? "bracket" : "draw"} (their gear is checked at the ring)`}
        </span>
      </label>
      <p className="hint">
        Switched off, everyone entered goes in, checked in or not. It only changes the next {view.format === "eliminationOnly" ? "bracket" : "draw"}.{" "}
        <a className="inline-flex min-h-12 items-center underline" href={`/desk/check-in?division=${view.id}`}>
          Open the check-in page
        </a>
      </p>
      {!drawMade && view.checkIn.leftOut.length > 0 && (
        <div className="notice notice-warn mt-3" data-left-out>
          <p className="font-semibold">Left out for now:</p>
          <ul className="mt-1 flex flex-col gap-1">
            {view.checkIn.leftOut.map((item) => (
              <li key={item.id}>
                {item.name}: {item.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      <form
        className="mt-4 flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void act({ action: "setCheckIn", gearChecklist: lines.split(/\r?\n/) });
        }}
      >
        <label className="label" htmlFor="gearChecklist">
          Gear checklist for this division, one line each
        </label>
        <textarea id="gearChecklist" className="field min-h-48" value={lines} onChange={(event) => setLines(event.target.value)} />
        <p className="hint">Shown at the check-in desk for each person entered here. Leave it empty to go back to the standard list.</p>
        <button type="submit" className="btn self-start" disabled={busy || lines.trim() === saved.trim()}>
          Save the checklist
        </button>
      </form>
      <form
        className="mt-4 flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void act({ action: "setCheckIn", matchMinutes: Number(minutes) });
        }}
      >
        <label className="label" htmlFor="matchMinutes">
          Minutes per match, for the day planner
        </label>
        <input
          id="matchMinutes"
          className="field w-32"
          type="number"
          inputMode="numeric"
          min={1}
          max={30}
          value={minutes}
          onChange={(event) => setMinutes(event.target.value)}
          required
        />
        <p className="hint">A first guess, including getting the next pair on. The planner learns from this division&apos;s finished matches.</p>
        <button type="submit" className="btn self-start" disabled={busy || Number(minutes) === view.checkIn.matchMinutes}>
          Save the minutes per match
        </button>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Withdrawals
// ---------------------------------------------------------------------------

const REASONS = [
  { id: "injury", label: "Injury" },
  { id: "left", label: "Left the event" },
  { id: "disqualified", label: "Disqualified" },
  { id: "other", label: "Other" },
] as const;

function WithdrawCard({ view, act, busy }: CardProps) {
  const [personId, setPersonId] = useState("");
  const entered = view.people.filter((person) => person.status === "entered");
  const withdrawn = view.people.filter((person) => person.status === "withdrawn");
  const chosen = entered.find((person) => person.id === personId) ?? null;
  return (
    <section className="card" data-card="withdrawals" id="withdrawals">
      <h2 className="text-2xl font-bold">Withdrawals</h2>
      <p className="mt-2 text-base text-soft">
        For injury, someone leaving, or a disqualification. Nothing is given as a forfeit until you confirm here. The reason and the note
        are only for the organiser: screens for everyone just say &quot;Withdrawn&quot;.
      </p>
      {entered.length > 0 && (
        <div className="mt-3">
          <label className="label" htmlFor="withdrawWho">
            Withdraw a person
          </label>
          <select id="withdrawWho" className="field" value={personId} onChange={(event) => setPersonId(event.target.value)}>
            <option value="">Choose a person</option>
            {entered.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
                {person.club ? ` (${person.club})` : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      {chosen && chosen.withdraw && (
        <WithdrawForm key={chosen.id} person={chosen} options={chosen.withdraw} act={act} busy={busy} onDone={() => setPersonId("")} />
      )}
      {withdrawn.length > 0 && (
        <>
          <h3 className="mt-5 text-xl font-bold">Withdrawn</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {withdrawn.map((person) => (
              <li key={person.id} className="rounded-xl border border-line p-3" data-withdrawn={person.id}>
                <p className="font-semibold">{person.name}</p>
                <p className="text-sm text-soft">
                  {person.withdrawal?.reason}
                  {person.withdrawal?.note ? `: ${person.withdrawal.note}` : ""}
                  {person.withdrawal?.pools === "setAside" ? ". Pool results set aside" : ""}
                  {person.withdrawal && person.withdrawal.changed > 0
                    ? `. ${person.withdrawal.changed === 1 ? "1 match" : `${person.withdrawal.changed} matches`} changed`
                    : ""}
                  .
                </p>
                <button
                  type="button"
                  className="btn btn-small mt-2"
                  disabled={busy || person.withdrawal?.undoBlocked !== null}
                  onClick={() =>
                    act(
                      { action: "undoWithdraw", personId: person.id },
                      { confirm: `Take back ${person.name}'s withdrawal? Any match given as a forfeit is reopened, and any match taken off is put back.` },
                    )
                  }
                >
                  Take back the withdrawal
                </button>
                {person.withdrawal?.undoBlocked && <p className="hint">{person.withdrawal.undoBlocked}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function WithdrawForm({
  person,
  options,
  act,
  busy,
  onDone,
}: {
  person: DivisionView["people"][number];
  options: NonNullable<DivisionView["people"][number]["withdraw"]>;
  act: Act;
  busy: boolean;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [pools, setPools] = useState<"forfeit" | "setAside">("forfeit");
  const [bracket, setBracket] = useState<"remake" | "forfeit">(options.canRemakeBracket ? "remake" : "forfeit");
  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-xl border-2 border-warn p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const done = await act(
          {
            action: "withdraw",
            personId: person.id,
            reason,
            note,
            ...(options.choosePools ? { pools } : {}),
            ...(options.stage === "bracket" ? { bracket: options.canRemakeBracket ? bracket : "forfeit" } : {}),
          },
          { confirm: `Withdraw ${person.name} from this division? You can take it back while nothing it changed has been fought.` },
        );
        if (done) onDone();
      }}
    >
      <p className="text-base">{options.text}</p>
      {options.blocked && <p className="notice notice-warn">{options.blocked}</p>}
      <fieldset className="flex flex-col gap-1">
        <legend className="label">Why</legend>
        {REASONS.map((item) => (
          <label key={item.id} className="flex min-h-12 cursor-pointer items-center gap-3">
            <input type="radio" name="withdrawReason" className="h-6 w-6" value={item.id} checked={reason === item.id} onChange={() => setReason(item.id)} />
            <span>{item.label}</span>
          </label>
        ))}
      </fieldset>
      <div>
        <label className="label" htmlFor="withdrawNote">
          Note, for the organiser only (optional)
        </label>
        <input id="withdrawNote" className="field" value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} />
      </div>
      {options.choosePools && (
        <fieldset className="flex flex-col gap-1">
          <legend className="label">Their pool matches</legend>
          {(
            [
              ["forfeit", "Forfeit their remaining pool matches", "Each opponent is given the win. Results already fought stay in the tables. The usual choice."],
              ["setAside", "Set aside all their pool results", "Their matches are left out of every table, as if they had never been in the pool."],
            ] as const
          ).map(([value, label, hint]) => (
            <label key={value} className="flex min-h-12 cursor-pointer items-start gap-3 py-1">
              <input type="radio" name="withdrawPools" className="mt-1 h-6 w-6 shrink-0" checked={pools === value} onChange={() => setPools(value)} />
              <span>
                <span className="block font-semibold">{label}</span>
                <span className="block text-sm text-soft">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {options.stage === "bracket" && options.canRemakeBracket && (
        <fieldset className="flex flex-col gap-1">
          <legend className="label">The bracket</legend>
          {(
            [
              ["remake", "Take the bracket back", "The next person in the standings moves up. You then confirm the bracket again."],
              ["forfeit", "Keep the bracket", "Their opponent goes through by forfeit."],
            ] as const
          ).map(([value, label, hint]) => (
            <label key={value} className="flex min-h-12 cursor-pointer items-start gap-3 py-1">
              <input type="radio" name="withdrawBracket" className="mt-1 h-6 w-6 shrink-0" checked={bracket === value} onChange={() => setBracket(value)} />
              <span>
                <span className="block font-semibold">{label}</span>
                <span className="block text-sm text-soft">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-danger" disabled={busy || reason === "" || options.blocked !== null}>
          Withdraw {person.name}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// People and seed numbers
// ---------------------------------------------------------------------------

function PeopleCard({ view, act, busy }: CardProps) {
  return (
    <section className="card" data-card="people" id="people">
      <h2 className="text-2xl font-bold">People in this division</h2>
      <p className="mt-2 text-base text-soft">
        {view.entrants.length === 1 ? "1 person is" : `${view.entrants.length} people are`} entered. Add people on the organiser desk, under Fighters, and withdraw them under Withdrawals below.
        A seed number is optional: 1 is the strongest. Seeded people are kept apart, and everyone else is drawn at random.
      </p>
      {view.entrants.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {view.entrants.map((person) => (
            <li key={person.id} className="flex items-center gap-3 rounded-xl border border-line p-2 pl-3">
              <p className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{person.name}</span>
                <span className="block truncate text-sm text-soft">{person.club}</span>
              </p>
              <SeedInput key={`${person.id}-${person.seed ?? ""}`} person={person} act={act} busy={busy || view.locks.seeds !== null} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SeedInput({ person, act, busy }: { person: DivisionView["entrants"][number]; act: Act; busy: boolean }) {
  const [value, setValue] = useState(person.seed === null ? "" : String(person.seed));
  const save = () => {
    const seed = value.trim() === "" ? null : Number(value);
    if (seed !== person.seed) void act({ action: "setSeed", personId: person.id, seed });
  };
  return (
    <>
      <label className="sr-only" htmlFor={`seed-${person.id}`}>
        Seed number for {person.name}
      </label>
      <input
        id={`seed-${person.id}`}
        className="field w-24"
        type="number"
        inputMode="numeric"
        min={1}
        max={999}
        placeholder="Seed"
        value={value}
        disabled={busy}
        onChange={(event) => setValue(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") save();
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Pools
// ---------------------------------------------------------------------------

function PoolsCard({
  view,
  act,
  busy,
  preview,
  clearPreview,
  rings,
}: CardProps & { preview: DrawPreview | null; clearPreview: () => void; rings: number[] }) {
  const [by, setBy] = useState<"count" | "size">("count");
  const [number, setNumber] = useState("2");
  const [drawNumber, setDrawNumber] = useState("");
  const [drawing, setDrawing] = useState(false);
  const locked = view.locks.pools;
  const showDrawForm = !view.poolsDrawn || drawing;
  const ask = (extra: Record<string, unknown> = {}) =>
    act({ action: "previewDraw", ...(by === "count" ? { poolCount: Number(number) } : { poolSize: Number(number) }), ...extra });

  return (
    <section className="card" data-card="pools" id="pools">
      <h2 className="text-2xl font-bold">Pools</h2>

      {locked && view.poolsDrawn && (
        <p className="notice mt-3 border-line text-base" role="status" data-pools-locked>
          {locked}
        </p>
      )}

      {showDrawForm && !locked && (
        <>
          <p className="mt-2 text-base text-soft">
            {view.spreadClubs
              ? "The draw spreads people from the same club across the pools as evenly as it can, keeps seeded people apart, and is otherwise random."
              : "The draw keeps seeded people apart and is otherwise random. Clubs are not looked at."}{" "}
            You see the draw before anything is saved.
          </p>
          <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 text-base font-semibold">
            <input
              type="checkbox"
              className="h-6 w-6 accent-[var(--color-accent)]"
              checked={view.spreadClubs}
              disabled={busy}
              onChange={(event) => {
                clearPreview();
                void act({ action: "setFormat", spreadClubs: event.target.checked });
              }}
              data-spread-clubs
            />
            Spread clubmates across pools where possible
          </label>
          <p className="hint">It never stops a draw. A change affects the next draw, not pools already accepted.</p>
          <form
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void ask();
            }}
          >
            <div className="min-w-52 flex-1">
              <label className="label" htmlFor="drawBy">
                Choose
              </label>
              <select id="drawBy" className="field" value={by} onChange={(event) => setBy(event.target.value === "size" ? "size" : "count")}>
                <option value="count">the number of pools</option>
                <option value="size">about how many people in each pool</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="drawNumberOf">
                {by === "count" ? "Pools" : "People in a pool"}
              </label>
              <input
                id="drawNumberOf"
                className="field w-24"
                type="number"
                inputMode="numeric"
                min={by === "count" ? 1 : 2}
                max={200}
                value={number}
                onChange={(event) => setNumber(event.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy || view.entrants.length < 2}>
              {preview ? "Draw again" : "Show the draw"}
            </button>
          </form>
          {view.entrants.length < 2 && <p className="hint">A pool needs at least two people. Enter more people in this division first.</p>}

          {preview && (
            <div className="mt-4 rounded-xl border-2 border-accent p-4" data-draw-preview>
              <h3 className="text-xl font-bold">The draw, not saved yet</h3>
              <p className="mt-1 text-base">
                {preview.sizes}. Draw number <span className="digits font-bold">{preview.drawNumber}</span>.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {preview.pools.map((pool) => (
                  <div key={pool.number} className="rounded-xl border border-line p-3">
                    <h4 className="text-lg font-bold">{pool.name}</h4>
                    <ol className="mt-1 flex flex-col gap-1">
                      {pool.members.map((member) => (
                        <li key={member.id} className="min-w-0">
                          <span className="block truncate font-semibold">
                            {member.name}
                            {member.seed !== null && <span className="ml-2 text-sm font-normal text-soft">seed {member.seed}</span>}
                          </span>
                          <span className="block truncate text-sm text-soft">{member.club}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
              {preview.leftOut.length > 0 && (
                <div className="mt-3 text-base" data-draw-left-out>
                  <p className="font-semibold text-warn">Not in this draw:</p>
                  <ul className="mt-1 flex flex-col gap-1">
                    {preview.leftOut.map((item) => (
                      <li key={item.id}>
                        {item.name}: {item.reason}
                      </li>
                    ))}
                  </ul>
                  <p className="hint">Check them in on the check-in page and show the draw again to put them in.</p>
                </div>
              )}
              {preview.notes.length > 0 ? (
                <ul className="mt-3 text-base text-warn">
                  {preview.notes.map((note) => (
                    <li key={note}>{note} There were too many clubmates to keep them all apart.</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-base text-soft">
                  {view.spreadClubs ? "No pool has two people from the same club." : "Clubmates were not spread, as chosen above."}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={async () => {
                    const done = await act(
                      {
                        action: "acceptDraw",
                        poolCount: preview.poolCount,
                        drawNumber: preview.drawNumber,
                        expect: preview.pools.map((pool) => pool.members.map((member) => member.id)),
                      },
                      view.poolsDrawn ? { confirm: "Replace the pools that are saved now with this draw?" } : undefined,
                    );
                    if (done) setDrawing(false);
                  }}
                >
                  Accept this draw
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => ask()}>
                  Draw again
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    clearPreview();
                    setDrawing(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <form
            className="mt-4 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void ask({ drawNumber: Number(drawNumber) });
            }}
          >
            <div>
              <label className="label" htmlFor="drawAgainNumber">
                Show a draw again by its draw number
              </label>
              <input
                id="drawAgainNumber"
                className="field w-40"
                type="number"
                inputMode="numeric"
                min={0}
                value={drawNumber}
                onChange={(event) => setDrawNumber(event.target.value)}
                placeholder={view.drawNumber === null ? "" : String(view.drawNumber)}
                required
              />
            </div>
            <button type="submit" className="btn" disabled={busy || drawNumber.trim() === "" || view.entrants.length < 2}>
              Show that draw
            </button>
          </form>
          <p className="hint">The same people, the same number of pools and the same draw number always give the same draw.</p>
        </>
      )}

      {view.poolsDrawn && (
        <>
          {!drawing && (
            <p className="mt-2 text-base text-soft">
              {view.pools.length === 1 ? "1 pool" : `${view.pools.length} pools`}
              {view.drawNumber !== null && (
                <>
                  , draw number <span className="digits font-semibold text-white">{view.drawNumber}</span>
                </>
              )}
              .{" "}
              {view.poolMatchesMade
                ? "The pool matches are on the rings."
                : "The pool matches are not on the rings yet: check the pools and each pool's ring first."}
            </p>
          )}

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {view.pools.map((pool) => (
              <div key={pool.number} className="min-w-0 rounded-xl border border-line px-2 py-3 sm:p-3" data-pool={pool.number}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xl font-bold">{pool.name}</h3>
                  <div className="flex items-center gap-2">
                    <label className="text-sm text-soft" htmlFor={`pool-ring-${pool.number}`}>
                      Fought on
                    </label>
                    <select
                      id={`pool-ring-${pool.number}`}
                      className="field w-32"
                      value={pool.ringNumber}
                      disabled={busy || view.advanced}
                      onChange={(event) => act({ action: "setPoolRing", poolNumber: pool.number, ringNumber: Number(event.target.value) })}
                    >
                      {rings.map((ring) => (
                        <option key={ring} value={ring}>
                          Ring {ring}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {view.poolMatchesMade && <p className="mt-1 text-sm text-soft">{poolProgress(pool)}</p>}

                <div className="mt-2">
                  <PoolTable rows={pool.rows} columns={view.columns} withdrawn={withdrawnIds(view)} caption={`${pool.name} table`} />
                </div>
                {pool.setAside.length > 0 && (
                  <p className="mt-1 text-sm text-soft">Withdrawn, results set aside: {pool.setAside.join(", ")}</p>
                )}

                {!locked && view.pools.length > 1 && (
                  <ul className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
                    {pool.members.map((member) => (
                      <li key={member.id} className="flex items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-sm">{member.name}</p>
                        <label className="sr-only" htmlFor={`move-${member.id}`}>
                          Move {member.name} to another pool
                        </label>
                        <select
                          id={`move-${member.id}`}
                          className="field w-40"
                          value=""
                          disabled={busy}
                          onChange={(event) => {
                            if (event.target.value) void act({ action: "movePerson", personId: member.id, poolNumber: Number(event.target.value) });
                          }}
                        >
                          <option value="">Move to</option>
                          {view.pools
                            .filter((other) => other.number !== pool.number)
                            .map((other) => (
                              <option key={other.number} value={other.number}>
                                {other.name}
                              </option>
                            ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                )}

                {view.isDemo && view.poolMatchesMade && pool.done < pool.total && !view.advanced && (
                  <div className="mt-3 rounded-xl border border-dashed border-accent p-3">
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => act({ action: "fillPool", poolNumber: pool.number })}
                      data-fill-pool={pool.number}
                    >
                      Fill in the rest of this pool with made-up results
                    </button>
                    <p className="hint">
                      Only in the made-up tournament, so you can reach the bracket without scoring every match. The results are invented.
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>

          {view.overall && view.pools.length > 1 && view.poolMatchesMade && (
            <Disclosure className="mt-4" title="Everyone ranked together" open={view.poolsComplete && !view.advanced} bodyClassName="px-2 pb-3 sm:px-4">
              <PoolTable rows={view.overall} columns={view.columns} withdrawn={withdrawnIds(view)} caption="Overall standings" />
            </Disclosure>
          )}

          <div className="mt-4 flex flex-wrap gap-3">
            {!view.poolMatchesMade && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act({ action: "makePoolMatches" })}>
                Put the pool matches on the rings
              </button>
            )}
            {!locked && !drawing && (
              <>
                <button type="button" className="btn" disabled={busy} onClick={() => setDrawing(true)}>
                  Draw the pools again
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() =>
                    act(
                      { action: "discardPools" },
                      { confirm: "Discard the pools? The pools and any pool matches that are on the rings are removed. No pool match has started, so no result is lost." },
                    )
                  }
                >
                  Discard the pools
                </button>
              </>
            )}
          </div>
          {!locked && (
            <p className="hint">
              Until the first pool match starts you can move a person, draw again or discard the pools. If the matches are already on the rings they are
              made again, at the end of each ring&apos;s list.
            </p>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Ties, in a division with pools only
// ---------------------------------------------------------------------------

function TieButtons({ view, act, busy }: CardProps) {
  // Tie-break matches are sudden death unless the organiser says otherwise.
  const [suddenDeath, setSuddenDeath] = useState(true);
  const lots = (
    <button
      key="lots"
      type="button"
      className={`btn ${view.lastResort === "lots" ? "btn-primary" : ""}`}
      disabled={busy}
      onClick={() => act({ action: "drawLots" }, { confirm: "Draw lots for every tie listed? The order they give is kept, and the tables will say the place came from drawing lots." })}
    >
      Draw lots
    </button>
  );
  const matches = (
    <button
      key="matches"
      type="button"
      className={`btn ${view.lastResort === "tieBreakMatch" ? "btn-primary" : ""}`}
      disabled={busy}
      onClick={() => act({ action: "addTieBreaks", suddenDeath })}
    >
      Add tie-break matches
    </button>
  );
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-3">{view.lastResort === "lots" ? [lots, matches] : [matches, lots]}</div>
      <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 text-base">
        <input type="checkbox" className="h-6 w-6 accent-[var(--color-accent)]" checked={suddenDeath} onChange={(event) => setSuddenDeath(event.target.checked)} />
        <span>Tie-break matches are sudden death: the first clean exchange wins. Untick for full matches.</span>
      </label>
      <p className="hint">
        This rule set&apos;s last resort is {view.lastResort === "lots" ? "drawing lots" : "a tie-break match"}. The other is offered in case it is needed.
        Whichever is used is written on the pool table.
      </p>
    </>
  );
}

function TiesCard({ view, act, busy }: CardProps) {
  return (
    <section className="card" data-card="ties">
      <h2 className="text-2xl font-bold">People who are level</h2>
      <p className="mt-2 text-base text-soft">Nothing in the ranking separates these people. They share a place unless you settle it.</p>
      <ul className="mt-3 flex flex-col gap-1">
        {view.ties.map((tie) => (
          <li key={tie}>{tie}</li>
        ))}
      </ul>
      <TieButtons view={view} act={act} busy={busy} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Who advances
// ---------------------------------------------------------------------------

function AdvanceCard({ view, act, busy, rings }: CardProps & { rings: number[] }) {
  const advance = view.advance;
  const [drawNumber, setDrawNumber] = useState("");
  if (!advance) return null;
  const direct = advance.kind === "direct";
  const resultsIn = direct || (view.poolMatchesMade && view.pools.every((pool) => pool.done >= pool.total));

  return (
    <section className="card" data-card="advance">
      <h2 className="text-2xl font-bold">{direct ? "Seeding" : "Who advances"}</h2>
      <p className="mt-2 text-base text-soft">
        {direct
          ? "People with a seed number come first, strongest first. Everyone else is in an order drawn at random. Nothing is made until you confirm."
          : `${view.advanceText}. Nobody advances until you confirm.`}
      </p>

      {!advance.ready && (
        <ul className="notice notice-warn mt-3 flex flex-col gap-1" role="status" data-advance-waiting>
          {advance.waitingFor.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}

      {advance.openTies.length > 0 && (
        <div className="mt-4 rounded-xl border-2 border-warn p-4" data-open-ties>
          <h3 className="text-xl font-bold">Ties to settle</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {advance.openTies.map((tie) => (
              <li key={tie}>{tie}</li>
            ))}
          </ul>
          <TieButtons view={view} act={act} busy={busy} />
        </div>
      )}

      {resultsIn && advance.advancers.length > 0 && (
        <>
          <h3 className="mt-5 text-xl font-bold">{direct ? "Seeds" : "Through to the bracket, in seeding order"}</h3>
          <ol className="mt-2 grid gap-2 sm:grid-cols-2" data-advancers>
            {advance.advancers.map((person) => (
              <li key={person.id} className="flex items-center gap-3 rounded-xl border border-line p-2 pl-3">
                <span className="digits w-8 shrink-0 text-xl font-black text-soft">{person.seed}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{person.name}</span>
                  <span className="block truncate text-sm text-soft">{[person.from, person.club].filter(Boolean).join(". ")}</span>
                </span>
              </li>
            ))}
          </ol>

          {advance.staying.length > 0 && (
            <p className="mt-3 text-base">
              <span className="text-soft">Not through: </span>
              {advance.staying.map((person) => person.name).join(", ")}.
            </p>
          )}

          {advance.cutNotes.length > 0 && (
            <div className="mt-4" data-cut-notes>
              <h3 className="text-lg font-bold">How the cut was made</h3>
              <ul className="mt-1 flex flex-col gap-1">
                {advance.cutNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4">
            <h3 className="text-lg font-bold">The bracket this makes</h3>
            <p className="mt-1">{advance.bracketSummary}</p>
            <ul className="mt-2 flex flex-col gap-1 text-base">
              {advance.firstRound.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {advance.layoutNotes.map((note) => (
              <p key={note} className="mt-2 text-base text-warn">
                {note}
              </p>
            ))}
          </div>

          {direct && (
            <form
              className="mt-4 flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void act({ action: "redrawSeeding", drawNumber: Number(drawNumber) });
              }}
            >
              <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "redrawSeeding" })}>
                Draw the unseeded places again
              </button>
              <div>
                <label className="label" htmlFor="seedingDrawNumber">
                  Or show a draw by its number (now {advance.drawNumber})
                </label>
                <input
                  id="seedingDrawNumber"
                  className="field w-40"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={drawNumber}
                  onChange={(event) => setDrawNumber(event.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn" disabled={busy || drawNumber.trim() === ""}>
                Show that draw
              </button>
            </form>
          )}

          <div className="mt-5 flex flex-col gap-4 rounded-xl border border-line p-4">
            <BracketRingsPicker view={view} act={act} busy={busy} rings={rings} />
            <button
              type="button"
              className="btn btn-primary self-start"
              disabled={busy || !advance.ready}
              onClick={() =>
                act(
                  { action: "confirmAdvance", expect: advance.expect, rings: view.bracketRings.rings, closingRing: view.bracketRings.closingRing },
                  {
                    confirm: `Make the bracket with these ${advance.advancers.length} people, in this seeding order? ${view.bracketRingsText} You can take the bracket back until one of its matches starts.`,
                  },
                )
              }
              data-confirm-advance
            >
              {direct ? "Confirm the seeding and make the bracket" : "Confirm who advances and make the bracket"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

// The rings for the bracket: one or more for its early rounds, which share
// them top to bottom, and one for the closing matches. Each change is saved
// at once. Once the bracket is made, only matches made later follow it.
function BracketRingsPicker({ view, act, busy, rings, later = false }: CardProps & { rings: number[]; later?: boolean }) {
  const plan = view.bracketRings;
  const toggle = (number: number) => {
    const chosen = plan.rings.includes(number) ? plan.rings.filter((item) => item !== number) : [...plan.rings, number].sort((a, b) => a - b);
    if (chosen.length === 0) return;
    // The closing ring follows the first chosen ring unless the organiser
    // picked another one.
    const closingRing = plan.closingRing === plan.rings[0] ? chosen[0] : plan.closingRing;
    void act({ action: "setBracketRings", rings: chosen, closingRing });
  };
  return (
    <div data-bracket-rings>
      <p className="label">{later ? "Rings for the bracket matches still to be made" : "Rings for the bracket"}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Rings for the bracket">
        {rings.map((number) => {
          const on = plan.rings.includes(number);
          return (
            <button
              key={number}
              type="button"
              aria-pressed={on}
              className={`btn min-w-24 ${on ? "btn-on" : ""}`}
              disabled={busy || (on && plan.rings.length === 1)}
              onClick={() => toggle(number)}
            >
              Ring {number}
            </button>
          );
        })}
      </div>
      <p className="hint">
        Pick one ring, or several to share the early rounds: each ring runs its own part of the bracket, top to bottom.
        {view.bracketRingsSuggested ? " Until you choose, the ring or rings with the shortest queue just now are picked." : ""}
      </p>
      <div className="mt-3">
        <label className="label" htmlFor={later ? "laterClosingRing" : "closingRing"}>
          {view.bracketType === "double"
            ? "Ring for the closing matches (where parts meet, the late losers rounds and the grand final)"
            : "Ring for the closing matches (where parts meet, the final and the bronze match)"}
        </label>
        <select
          id={later ? "laterClosingRing" : "closingRing"}
          className="field w-40"
          value={plan.closingRing}
          disabled={busy}
          onChange={(event) => act({ action: "setBracketRings", rings: plan.rings, closingRing: Number(event.target.value) })}
        >
          {rings.map((number) => (
            <option key={number} value={number}>
              Ring {number}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-2 text-base" data-bracket-rings-text>
        {view.bracketRingsText}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The bracket
// ---------------------------------------------------------------------------

function BracketCard({ view, act, busy, rings }: CardProps & { rings: number[] }) {
  const bracket = view.bracket;
  if (!bracket) return null;
  return (
    <section className="card" data-card="bracket" id="bracket">
      <h2 className="text-2xl font-bold">Bracket</h2>
      {view.bracketNotes.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 text-base text-soft" data-bracket-notes>
          {view.bracketNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {/* The diagram needs room side by side. On a narrow screen the rounds are listed instead. */}
      <div className="mt-4 hidden text-sm md:block" data-bracket-diagram>
        <BracketParts bracket={bracket} diagram />
      </div>
      <div className="mt-4 text-base md:hidden" data-bracket-list>
        <BracketParts bracket={bracket} diagram={false} />
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        {!view.final && (
          <div className="w-full">
            <BracketRingsPicker view={view} act={act} busy={busy} rings={rings} later />
          </div>
        )}
        {view.canUndoBracket && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() =>
              act(
                { action: "undoAdvance" },
                { confirm: "Take the bracket back? Its matches are removed and nobody has advanced. No bracket match has started, so no result is lost. The pool results stay." },
              )
            }
          >
            Take the bracket back
          </button>
        )}
      </div>
      <p className="hint">
        When a bracket result is confirmed at the ring, the winner moves on
        {bracket.kind === "double" ? ", the loser drops to the losers bracket (or is out after a second loss)," : ""} and the next match is added to its ring by
        itself. A match already listed can be moved to another ring on the organiser desk, under Matches.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Placings and the results file
// ---------------------------------------------------------------------------

function ResultsCard({ view, act, busy }: CardProps) {
  return (
    <section className="card" data-card="results" id="results">
      <h2 className="text-2xl font-bold">Placings and results</h2>
      {view.placings ? (
        <div className="mt-3 text-base" data-placings>
          <Placings placings={view.placings} final={view.final} />
        </div>
      ) : (
        <div className="mt-3">
          <EmptyState title="No placings yet" icon="winner">
            They appear here once the division&apos;s last match has a confirmed result.
          </EmptyState>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {view.placings && !view.final && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => act({ action: "markFinal", final: true }, { confirm: "Mark this division final? Its placings are then shown as final on the live page. You can take this back." })}
            data-mark-final
          >
            Mark this division final
          </button>
        )}
        {view.final && (
          <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "markFinal", final: false })}>
            Not final after all
          </button>
        )}
        <a className="btn" href={`/api/desk/divisions/${view.id}/results`} data-results-file>
          Download the results (.csv)
        </a>
      </div>
      <p className="hint">The file has the placings, the pool tables, and every pool and bracket match with its score and how it ended. It opens in any spreadsheet program.</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// The division's matches
// ---------------------------------------------------------------------------

function MatchesCard({ view, act, busy, ringsInUse }: CardProps & { ringsInUse: number[] }) {
  const [all, setAll] = useState(false);
  const open = view.matches.filter((match) => match.status !== "finished");
  const done = view.matches.filter((match) => match.status === "finished");
  const shown = all ? view.matches : [...open, ...done.slice(-6)];
  return (
    <section className="card" data-card="matches" id="matches">
      <h2 className="text-2xl font-bold">Matches in this division</h2>
      <p className="mt-2 text-base text-soft">
        {open.length === 1 ? "1 match is" : `${open.length} matches are`} still to be decided, and {done.length === 1 ? "1 has" : `${done.length} have`} a
        confirmed result. Matches are scored at the rings. Their order on each ring is set on the organiser desk, under Matches.
      </p>
      {ringsInUse.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {ringsInUse.map((number) => (
            <a key={number} className="btn btn-small" href={`/start?ring=${number}`} target="_blank" rel="noreferrer">
              Scorekeeper for ring {number}
            </a>
          ))}
        </div>
      )}
      <ul className="mt-3 flex flex-col gap-2">
        {shown.map((match) => (
          <li key={match.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line p-3" data-division-match={match.id}>
            <p className="w-32 text-sm font-semibold text-soft">{match.stage}</p>
            <p className="min-w-52 flex-1">
              <span className="font-semibold">{match.red}</span> <span className="text-soft">against</span> <span className="font-semibold">{match.blue}</span>
            </p>
            <p className="digits w-20 font-semibold">{match.score ? `${match.score.red} to ${match.score.blue}` : ""}</p>
            <p className={`w-36 text-sm ${match.status === "on now" ? "font-bold text-white" : "text-soft"}`}>
              {match.status === "finished" ? "Finished" : match.status === "on now" ? `On now, ring ${match.ringNumber}` : `Waiting, ring ${match.ringNumber}`}
            </p>
            {match.canReopen ? (
              <button
                type="button"
                className="btn btn-small"
                disabled={busy}
                onClick={() =>
                  act(
                    { action: "reopenMatch", matchId: match.id },
                    {
                      confirm:
                        "Reopen this match? Its result is set aside and it goes back on its ring's scorekeeper screen, so it can be carried on and confirmed again. If its winner had moved on in the bracket, they are taken back out of the next match.",
                    },
                  )
                }
              >
                Reopen
              </button>
            ) : (
              <span className="w-[5.5rem]" />
            )}
            {match.ending && <p className="w-full text-sm text-soft">{match.ending}.</p>}
          </li>
        ))}
      </ul>
      {view.matches.length > shown.length || all ? (
        <button type="button" className="btn mt-3" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${view.matches.length} matches`}
        </button>
      ) : null}
    </section>
  );
}
