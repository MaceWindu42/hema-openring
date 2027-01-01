"use client";

// One division on the organiser's desk, as a step tracker rather than a
// page of settings:
//
//   the steps       a vertical list of the division's life, from set up to
//                   marked final (src/lib/division-steps.ts). Done steps
//                   are one line each, the current step is open with what
//                   it means, why it matters, what to do now and one main
//                   button, and later steps are one grey line each. A step
//                   that cannot be done yet says why and links to the fix.
//   working areas   below the steps, only what the division has got to:
//                   its people before the draw, the pools, the bracket, the
//                   placings and a short list of its matches.
//   All settings    folded at the end: name and day, rules, format, gear,
//                   people and seeds, withdrawals. Each setting can be
//                   changed in place or says in a line why it is fixed now.
//
// This page only shows what the server sends and asks the server to make
// each change. The draw, the tables, the seeding and the bracket are all
// worked out on the server by the plain functions in src/lib/tournament.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, api, poll } from "@/lib/client/api";
import { StillWorking } from "@/lib/client/still-working";
import { WORDS, formatSentence, gearChoiceOf, gearSentence } from "@/lib/division-setup";
import { checkInPage, currentStep, divisionSteps, type DivisionFacts, type DivisionStep } from "@/lib/division-steps";
import { GEAR_AT_RING_CHOICES } from "@/lib/gear-at-ring";
import { lookStyle } from "@/lib/look";
import { aboutTime, choiceDetail, choiceTitle, evenRings, poolChoice, poolChoices, ringLoads } from "@/lib/pool-choices";
import { sharedMedals } from "@/lib/shared-medals";
import type { DivisionView, DrawPreview } from "@/lib/server/divisions";
import { ADVANCE_MODES, advancesFromPools, hasBracket, hasFinalPool, hasPools, isRoundRobin } from "@/lib/tournament/formats";
import { POOL_SIZE, ROUND_ROBIN, maxPools, poolCountForSize, poolSizeWords, roundRobinWords } from "@/lib/tournament/pools";
import { Logo } from "../Logo";
import { BracketParts } from "../division/Bracket";
import { Placings } from "../division/Placings";
import { PoolTable } from "../division/PoolTable";
import { Icon } from "../ui/icons";
import { Tabs } from "../ui/menus";
import { ShowMore, usePaged } from "../ui/paging";
import { Badge, Button, ButtonLink, Disclosure, EmptyState, HowThisWorks, SaveRow } from "../ui/parts";
import { AddPeople, NO_PEOPLE, choiceCount, type PeopleChoice } from "./AddPeople";
import { DeskShell } from "./DeskShell";
import { MoveMenu } from "./MoveMenu";
import { PoolGrid } from "./PoolGrid";

type Message = { tone: "good" | "warn"; text: string };
type Act = (body: Record<string, unknown>, options?: { confirm?: string }) => Promise<boolean>;
interface Answer {
  message: string | null;
  preview: DrawPreview | null;
  view: DivisionView;
}

interface CardProps {
  view: DivisionView;
  act: Act;
  busy: boolean;
}

// What the steps are worked out from, from this page's view.
export function factsFromView(view: DivisionView, goOnWithoutAll = false): DivisionFacts {
  const notCheckedIn = view.checkIn.leftOut.filter((item) => item.reason === "Not checked in").length;
  return {
    id: view.id,
    format: view.format,
    entered: view.entrants.length,
    drawNeedsCheckIn: view.checkIn.drawNeedsCheckIn,
    gearAtDoor: view.checkIn.gearAtRing === "none",
    ready: view.drawReady,
    notCheckedIn,
    gearToPass: view.checkIn.leftOut.length - notCheckedIn,
    poolsDrawn: view.poolsDrawn,
    poolMatchesMade: view.poolMatchesMade,
    poolsComplete: view.poolsComplete,
    tieBreaksOpen: view.tieBreaksOpen,
    advanced: view.advanced,
    complete: view.placings !== null,
    final: view.final,
    poolDone: view.pools.reduce((sum, pool) => sum + pool.done, 0),
    poolTotal: view.pools.reduce((sum, pool) => sum + pool.total, 0),
    goOnWithoutAll,
    finalDone: view.finalPool?.done ?? 0,
    finalTotal: view.finalPool?.total ?? 0,
    finalTieBreaksOpen: view.finalPool?.tieBreaksOpen ?? 0,
  };
}

// A round robin: how many people and matches it means, from who is in it
// (or who would go into the draw), with a warning when it is long.
function RoundRobinNote({ view }: { view: DivisionView }) {
  const people = view.poolsDrawn ? (view.pools[0]?.members.length ?? 0) : view.drawReady;
  if (people < 2) return null;
  const words = roundRobinWords(people, { minutes: view.matchMinutes });
  return (
    <p className={`text-base ${words.warn ? "notice notice-warn" : "text-soft"}`} role="status" data-round-robin-count>
      {words.text}
    </p>
  );
}

export function DivisionPage({ initial }: { initial: DivisionView }) {
  const [view, setView] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [preview, setPreview] = useState<DrawPreview | null>(null);
  const [busy, setBusy] = useState(false);
  // The organiser chose to go on to the draw without everyone checked in.
  const [goOn, setGoOn] = useState(false);
  const busyRef = useRef(false);
  const router = useRouter();
  const address = `/api/desk/divisions/${view.id}`;

  // Keep the tables and the bracket fresh while matches are fought. An
  // unchanged division is a short "nothing new" answer.
  useEffect(() => {
    let etag: string | null = null;
    const timer = setInterval(async () => {
      if (busyRef.current || document.hidden) return;
      try {
        const answer = await poll<DivisionView>(address, etag, { timeoutMs: 5000 });
        etag = answer.etag;
        if (!busyRef.current && answer.changed) setView(answer.data);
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

  useOpenFoldForHash();
  const pooled = hasPools(view.format);
  const drawMade = pooled ? view.poolsDrawn : view.advanced;
  const steps = divisionSteps(factsFromView(view, goOn));
  const rings = Array.from({ length: view.ringCount }, (_, index) => index + 1);
  const props = { view, act, busy };

  return (
    <DeskShell page="divisions" eventName={view.tournamentName} organiser={view.organiser} crumb={view.name}>
      <div className="flex flex-col gap-5" style={lookStyle(view.look)}>
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {view.look.logo && <Logo src={view.look.logo} className="h-12 max-w-20" />}
            <h1 className="min-w-0 break-words text-3xl font-bold tracking-tight sm:text-4xl">{view.name}</h1>
            {view.isDemo && <Badge>Made up</Badge>}
            {view.final && (
              <Badge tone="good" icon="done">
                Final
              </Badge>
            )}
          </div>
          <p className="text-base text-soft" data-page-what>
            {formatSentence(view)}
          </p>
          {/* Before the draw, the draw step says it. */}
          {isRoundRobin(view.format) && view.poolsDrawn && <RoundRobinNote view={view} />}
          <nav aria-label="Other places for this division" className="flex flex-wrap gap-x-4 gap-y-1 text-base">
            <QuietLink href={checkInPage(view.id)}>Check-in for this division</QuietLink>
            <QuietLink href="#settings">All settings</QuietLink>
          </nav>
        </header>

        <StillWorking busy={busy} />

        {message && (
          <div
            className={`notice sticky top-20 z-10 flex items-start justify-between gap-3 bg-panel shadow-overlay ${message.tone === "good" ? "notice-good" : "notice-warn"}`}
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

        {!view.final && view.checkIn.outsideDraw.arrived.length > 0 && <ArrivedAfterDraw view={view} />}

        <Stepper steps={steps} view={view}>
          {(step) => <StepWork step={step} {...props} preview={preview} clearPreview={() => setPreview(null)} rings={rings} onGoOn={() => setGoOn(true)} />}
        </Stepper>

        {/* What the division has reached, latest first: the placings, then
            the bracket, then the pools. */}
        {!drawMade && view.entrants.length > 0 && <PeopleArea {...props} />}
        {view.placings && <ResultsArea {...props} />}
        {view.finalPool && <FinalPoolArea {...props} />}
        {view.bracket && <BracketArea {...props} rings={rings} />}
        {pooled && view.poolsDrawn && <PoolsArea {...props} rings={rings} />}
        {view.matches.length > 0 && <MatchesArea {...props} />}

        <Disclosure id="settings" title="All settings" big bodyClassName="flex flex-col gap-4 px-2 pb-4 sm:px-4" data-division-settings>
          <p className="px-2 text-base text-soft">
            Everything about this division. Each setting can be changed here, or says why it is fixed now.
          </p>
          <SettingsGroup id="name" title="Name and day">
            <RenameForm {...props} />
            <p className="text-base">
              {view.dayText ?? "A one-day event: every division is on the same day."}{" "}
              {view.dayText && <QuietLink href="/desk/divisions">Change the day on Divisions</QuietLink>}
            </p>
          </SettingsGroup>
          <SettingsGroup id="rules" title="Rules">
            <RulesSettings {...props} />
          </SettingsGroup>
          <SettingsGroup id="format" title="Format">
            <FormatSettings {...props} />
          </SettingsGroup>
          <SettingsGroup id="check-in" title="Gear and check-in">
            <GearSettings {...props} />
          </SettingsGroup>
          <SettingsGroup id="seeds" title="People and seeds">
            <PeopleSettings {...props} />
          </SettingsGroup>
          <SettingsGroup id="withdrawals" title="Withdrawals">
            <Withdrawals {...props} />
          </SettingsGroup>
        </Disclosure>
      </div>
    </DeskShell>
  );
}

function QuietLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="inline-flex min-h-12 items-center text-soft underline underline-offset-4 hover:text-white">
      {children}
    </a>
  );
}

// A link to a part of the page inside a folded section opens every fold
// around it, so "All settings" and "Withdraw a person" land on what they
// name.
function useOpenFoldForHash() {
  useEffect(() => {
    const open = () => {
      const id = window.location.hash.slice(1);
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;
      let changed = false;
      for (let fold = target.closest("details"); fold; fold = fold.parentElement?.closest("details") ?? null) {
        if (!fold.open) {
          fold.open = true;
          changed = true;
        }
      }
      if (target instanceof HTMLDetailsElement && !target.open) {
        target.open = true;
        changed = true;
      }
      if (changed) target.scrollIntoView();
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
}

// ---------------------------------------------------------------------------
// The steps
// ---------------------------------------------------------------------------

function Stepper({ steps, view, children }: { steps: DivisionStep[]; view: DivisionView; children: (step: DivisionStep) => ReactNode }) {
  const current = currentStep(steps);
  const done = steps.filter((step) => step.state === "done");
  const later = steps.filter((step) => step.state === "later");
  // Done steps, except the last one, fold into one line, so the current
  // step and its button stay near the top.
  const folded = current ? done.slice(0, -1) : done;
  const shown = current ? done.slice(-1) : [];
  const doneRow = (step: DivisionStep) => <DoneRow key={step.id} step={step} view={view} />;
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="stepsHeading" id="steps" data-stepper>
      <h2 id="stepsHeading" className="text-xl font-bold">
        {current ? `Step ${current.number} of ${steps.length}` : "Every step is done"}
      </h2>
      {folded.length > 0 && (
        <Disclosure title={!current ? `All ${steps.length} steps done` : folded.length === 1 ? "Step 1 done" : `Steps 1 to ${folded.length} done`} icon="done" bodyClassName="px-2 pb-2">
          <ol className="flex flex-col gap-1">{folded.map(doneRow)}</ol>
        </Disclosure>
      )}
      <ol className="flex flex-col gap-1">
        {shown.map(doneRow)}
        {current && (
          <li id="now" className="rounded-2xl border-2 border-accent bg-ink/40 p-3 sm:p-4" data-step={current.id} data-state="current">
            <div className="flex items-start gap-3">
              <StepDot step={current} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold uppercase tracking-label text-accent">Now</p>
                <h3 className="text-2xl font-bold">{current.label}</h3>
                {!current.blocked && <p className="mt-1 text-lg font-semibold">{current.todo}</p>}
                {current.why && <p className="mt-1 text-base text-soft">{current.why}</p>}
              </div>
            </div>
            <div className="mt-3 flex flex-col gap-3">
              {current.blocked ? (
                <div className="flex flex-col gap-3" data-step-blocked>
                  <p className="notice notice-warn">
                    <span className="font-semibold">Not yet: </span>
                    {current.blocked.reason}
                  </p>
                  <div>
                    <ButtonLink variant="primary" href={current.blocked.fix.href}>
                      {current.blocked.fix.label}
                    </ButtonLink>
                  </div>
                </div>
              ) : (
                <>
                  {children(current)}
                </>
              )}
            </div>
          </li>
        )}
        {later.map((step) => (
          <li key={step.id} className="flex items-start gap-3 rounded-xl px-1 py-2" data-step={step.id} data-state="later">
            <StepDot step={step} />
            <p className="min-w-0 flex-1 text-base text-soft">
              {step.label}
            </p>
          </li>
        ))}
      </ol>
      {!current && <FinishedWork view={view} />}
    </section>
  );
}

function StepDot({ step }: { step: DivisionStep }) {
  const look =
    step.state === "done" ? "bg-good text-black" : step.state === "current" ? "bg-accent text-on-accent" : "border-2 border-dashed border-line text-soft";
  return (
    <span className={`digits grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${look}`} aria-hidden="true">
      {step.state === "done" ? <Icon name="check" className="h-4 w-4" /> : step.number}
    </span>
  );
}

function DoneRow({ step, view }: { step: DivisionStep; view: DivisionView }) {
  // How a done step went, in a line.
  const poolCount = view.pools.length === 1 ? "1 pool" : `${view.pools.length} pools`;
  const lines: Partial<Record<DivisionStep["id"], string>> = {
    setup: `${formatSentence(view)} ${gearSentence(gearChoiceOf(view.checkIn.gearAtRing, view.checkIn.drawNeedsCheckIn))}`,
    draw: `${poolCount}.`,
    poolMatches: `${poolCount} on ${[...new Set(view.pools.map((pool) => pool.ringNumber))].length === 1 ? `ring ${view.pools[0]?.ringNumber ?? 1}` : "their rings"}.`,
    poolsDone: "Every pool match has a result.",
    advance: view.advance?.kind === "direct" ? "The bracket was made from the seeding." : `${view.advanceText}.`,
    bracket: "Every bracket match has a result.",
    finalPool: "Every final pool match has a result.",
    final: "The placings are final.",
  };
  const line = lines[step.id] ?? step.line;
  const link =
    step.id === "setup"
      ? { href: "#settings", label: "Change settings" }
      : step.id === "people"
        ? { href: "#add-people", label: "Add people" }
        : step.id === "checkIn"
          ? { href: checkInPage(view.id), label: "Check-in" }
          : null;
  return (
    <li className="flex items-start gap-3 rounded-xl px-1 py-1.5" data-step={step.id} data-state="done">
      <StepDot step={step} />
      <p className="min-w-0 flex-1 text-base">
        <span className="font-semibold">{step.label}. </span>
        <span className="text-soft">{line}</span>
      </p>
      {link && (
        <a href={link.href} className="inline-flex min-h-12 shrink-0 items-center text-sm text-soft underline underline-offset-4 hover:text-white">
          {link.label}
        </a>
      )}
    </li>
  );
}

// Every step is done: the division is final.
function FinishedWork({ view }: { view: DivisionView }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border-2 border-good p-4" id="now" data-step-finished>
      <p className="text-lg font-semibold">This division is final. Download its results to keep and to share.</p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink variant="primary" icon="done" href={`/api/desk/divisions/${view.id}/results`} data-results-file>
          Download the results (.csv)
        </ButtonLink>
      </div>
    </div>
  );
}

// The controls of the current step.
function StepWork({
  step,
  view,
  act,
  busy,
  preview,
  clearPreview,
  rings,
  onGoOn,
}: CardProps & { step: DivisionStep; preview: DrawPreview | null; clearPreview: () => void; rings: number[]; onGoOn: () => void }) {
  switch (step.id) {
    case "people":
      return <EnterPeopleForm view={view} act={act} busy={busy} idPrefix="stepPeople" primary />;
    case "checkIn":
      return (
        <>
          {view.checkIn.leftOut.length > 0 && <NotReady view={view} />}
          <div className="flex flex-wrap gap-2">
            <ButtonLink variant="primary" icon="checkIn" href={checkInPage(view.id)}>
              Open check-in for this division
            </ButtonLink>
            {view.drawReady >= 2 && (
              <Button onClick={onGoOn} data-go-on>
                Go on without them
              </Button>
            )}
          </div>
        </>
      );
    case "draw":
      return <DrawPanel view={view} act={act} busy={busy} preview={preview} clearPreview={clearPreview} onDone={() => undefined} />;
    case "poolMatches":
      return <PoolMatchesWork view={view} act={act} busy={busy} preview={preview} clearPreview={clearPreview} rings={rings} />;
    case "poolsDone":
      return (
        <>
          <div className="flex flex-wrap gap-2">
            <ButtonLink variant="primary" href="#pools">
              {isRoundRobin(view.format) ? "Follow the table" : "Follow the pool tables"}
            </ButtonLink>
          </div>
          {/* The matches are on the rings, but none has started: the pools
              can still be drawn again, for someone who arrived late. */}
          <ChangePools view={view} act={act} busy={busy} preview={preview} clearPreview={clearPreview} />
        </>
      );
    case "advance":
      return <AdvancePanel view={view} act={act} busy={busy} rings={rings} />;
    case "bracket":
      return (
        <div className="flex flex-wrap gap-2">
          <ButtonLink variant="primary" icon="bracket" href="#bracket">
            Follow the bracket
          </ButtonLink>
        </div>
      );
    case "finalPool":
      return (
        <div className="flex flex-wrap gap-2">
          <ButtonLink variant="primary" href="#final-pool">
            Follow the final pool
          </ButtonLink>
        </div>
      );
    case "final": {
      // A medal place two people share is said plainly, before and in the
      // confirm, with the tie-break match offered when one can settle it.
      const medals = sharedMedals(view.placings);
      const canSettle = view.ties.length > 0;
      return (
        <>
          {medals.length > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border-2 border-warn p-4" data-shared-medals>
              <p className="text-lg font-semibold">{medals.join(" ")}</p>
              <p className="text-base text-soft">
                {canSettle
                  ? view.finalPool
                    ? "Add tie-break matches to settle it, or mark the division final with the place shared."
                    : "Add tie-break matches or draw lots to settle it, or mark the division final with the place shared."
                  : hasBracket(view.format) && !view.bronzeMatch
                    ? "There is no bronze match, so the two beaten semi-finalists share 3rd place. That is how this division was set up."
                    : "Nothing in the ranking separates them. Mark the division final with the place shared, or reopen a match below if a result was wrong."}
              </p>
              {canSettle && <TieButtons view={view} act={act} busy={busy} />}
            </div>
          )}
          {view.ties.length > 0 && medals.length === 0 && (
            <Disclosure title={`People who are level (${view.ties.length})`} bodyClassName="flex flex-col gap-2 px-4 pb-4 text-base">
              <p className="text-soft">
                Nothing in the ranking separates these people. They share a place unless you settle it
                {view.finalPool ? " with a tie-break match. Lots are not drawn in the final pool." : "."}
              </p>
              <ul className="flex flex-col gap-1">
                {view.ties.map((tie) => (
                  <li key={tie}>{tie}</li>
                ))}
              </ul>
              <TieButtons view={view} act={act} busy={busy} />
            </Disclosure>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() =>
                act(
                  { action: "markFinal", final: true },
                  {
                    confirm: `${medals.length > 0 ? `${medals.join(" ")} ${canSettle ? "To settle it first, cancel and use the buttons above. " : ""}` : ""}Mark this division final${medals.length > 0 ? " with the place shared" : ""}? Its placings are then shown as final on the live page. You can take this back.`,
                  },
                )
              }
              data-mark-final
            >
              Mark this division final
            </Button>
            <ButtonLink href="#results">See the placings</ButtonLink>
          </div>
        </>
      );
    }
    default:
      return null;
  }
}

// Who would be left out of the draw now, and why.
function NotReady({ view }: { view: DivisionView }) {
  const { shown, more } = usePaged(view.checkIn.leftOut, 10);
  return (
    <div className="flex flex-col gap-2" data-left-out>
      <p className="font-semibold">Not ready yet ({view.checkIn.leftOut.length}):</p>
      <ul className="grid gap-1 sm:grid-cols-2">
        {shown.map((item) => (
          <li key={item.id} className="text-base">
            {item.name}: <span className="text-soft">{item.reason}</span>
          </li>
        ))}
      </ul>
      <ShowMore {...more} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

function EnterPeopleForm({ view, act, busy, idPrefix, primary = false }: CardProps & { idPrefix: string; primary?: boolean }) {
  const [choice, setChoice] = useState<PeopleChoice>(NO_PEOPLE);
  const count = choiceCount(choice);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (count === 0) return;
        const done = await act({ action: "enterPeople", personIds: choice.personIds, added: choice.added.filter((person) => person.name.trim() !== "") });
        if (done) setChoice(NO_PEOPLE);
      }}
    >
      <AddPeople others={view.others} value={choice} onChange={setChoice} idPrefix={idPrefix} />
      {/* Like a save button: there once someone is ticked or typed. */}
      {count > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant={primary ? "primary" : "secondary"} disabled={busy} data-enter-people>
            Enter {count === 1 ? "1 person" : `${count} people`}
          </Button>
          <Button variant="quiet" disabled={busy} onClick={() => setChoice(NO_PEOPLE)}>
            Undo changes
          </Button>
        </div>
      )}
    </form>
  );
}

// The people entered, before the draw, with their seed numbers.
function PeopleArea({ view, act, busy }: CardProps) {
  return (
    <section className="card" data-card="people" id="people">
      <h2 className="text-2xl font-bold">People in this division ({view.entrants.length})</h2>
      <p className="mt-1 text-base text-soft">
        {WORDS.seed} You can leave every seed box empty.
      </p>
      {view.entrants.length === 0 ? (
        <div className="mt-3">
          <EmptyState title="Nobody entered yet" icon="fighters">
            Add people with the step above, or import a spreadsheet on Fighters.
          </EmptyState>
        </div>
      ) : (
        <SeedList view={view} act={act} busy={busy} />
      )}
    </section>
  );
}

function SeedList({ view, act, busy }: CardProps) {
  const { shown, more } = usePaged(view.entrants, 24);
  return (
    <>
      {view.locks.seeds && <p className="mt-2 text-sm text-soft">Seed numbers are fixed now: {lower(view.locks.seeds)}</p>}
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((person) => (
          <li key={person.id} className="flex items-center gap-3 rounded-xl border border-line p-2 pl-3">
            <p className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{person.name}</span>
              <span className="block truncate text-sm text-soft">{person.club}</span>
            </p>
            {view.locks.seeds ? (
              <span className="digits w-20 text-right text-sm text-soft">{person.seed === null ? "" : `Seed ${person.seed}`}</span>
            ) : (
              <SeedInput key={`${person.id}-${person.seed ?? ""}`} person={person} act={act} busy={busy} />
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <ShowMore {...more} />
      </div>
    </>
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
// The draw
// ---------------------------------------------------------------------------

function DrawPanel(props: CardProps & { preview: DrawPreview | null; clearPreview: () => void; onDone: () => void }) {
  return isRoundRobin(props.view.format) ? <RoundRobinDraw {...props} /> : <PoolsDrawPanel {...props} />;
}

// A round robin is one pool of everyone: there is nothing to choose but the
// random order, so the panel only shows the draw and asks to accept it.
function RoundRobinDraw({ view, act, busy, preview, clearPreview, onDone }: CardProps & { preview: DrawPreview | null; clearPreview: () => void; onDone: () => void }) {
  const ready = view.drawReady;
  const words = roundRobinWords(ready, { minutes: view.matchMinutes });
  return (
    <div className="flex flex-col gap-4" id="draw" data-draw>
      <p className={`text-base ${words.warn ? "notice notice-warn" : ""}`} role="status" data-pool-size-words>
        {words.text}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant={preview ? "secondary" : "primary"} disabled={busy || ready < 2 || words.tooMany} onClick={() => act({ action: "previewDraw", poolCount: 1 })} data-show-draw>
          {preview ? "Shuffle again" : "Show me the draw"}
        </Button>
      </div>
      {preview && (
        <div className="rounded-xl border-2 border-accent p-3 sm:p-4" data-draw-preview>
          <h4 className="text-xl font-bold">Here is the draw</h4>
          <p className="mt-1 text-base">One pool of {preview.pools[0]?.members.length ?? 0}. Nothing is saved yet.</p>
          <ol className="mt-2 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
            {(preview.pools[0]?.members ?? []).map((member) => (
              <li key={member.id} className="min-w-0 truncate text-base" title={`${member.name}${member.club ? `, ${member.club}` : ""}`}>
                {member.name}
                {member.club && <span className="text-sm text-soft">, {member.club}</span>}
              </li>
            ))}
          </ol>
          {preview.leftOut.length > 0 && (
            <div className="mt-3 text-base" data-draw-left-out>
              <p className="font-semibold text-warn">Not in this draw ({preview.leftOut.length}):</p>
              <p>{preview.leftOut.map((item) => `${item.name} (${item.reason.toLowerCase()})`).join(", ")}.</p>
              <p className="hint">Check them in on the check-in page and show the draw again to put them in.</p>
            </div>
          )}
          <p className="mt-3 text-base text-soft">The order only decides who fights whom first. Everyone fights everyone.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button
              variant="primary"
              disabled={busy}
              onClick={async () => {
                const done = await act(
                  { action: "acceptDraw", poolCount: 1, drawNumber: preview.drawNumber, expect: preview.pools.map((pool) => pool.members.map((member) => member.id)) },
                  view.poolsDrawn ? { confirm: "Replace the round robin that is saved now with this draw?" } : undefined,
                );
                if (done) onDone();
              }}
              data-accept-draw
            >
              Use this draw
            </Button>
            <Button disabled={busy} onClick={() => clearPreview()}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PoolsDrawPanel({ view, act, busy, preview, clearPreview, onDone }: CardProps & { preview: DrawPreview | null; clearPreview: () => void; onDone: () => void }) {
  // The number of pools the organiser picked. Until they do, the best one.
  const [picked, setPicked] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  const [drawNumber, setDrawNumber] = useState("");
  const ready = view.drawReady;
  // A size chosen when the division was set up is offered and picked first.
  const setUpFor = view.poolSize === POOL_SIZE.usual ? undefined : poolCountForSize(ready, view.poolSize);
  const choices = poolChoices(ready, view.ringCount, view.matchMinutes, setUpFor);
  const first = choices.find((choice) => choice.count === setUpFor) ?? choices.find((choice) => choice.best);
  const count = picked ?? first?.count ?? 0;
  const possible = Number.isInteger(count) && count >= 1 && count <= maxPools(ready);
  const chosen = possible ? poolChoice(ready, count, view.ringCount, view.matchMinutes) : null;
  const words = chosen ? poolSizeWords(chosen.sizes[0]) : null;
  const ownNumber = !choices.some((choice) => choice.count === count);
  const pick = (next: number | null) => {
    setPicked(next);
    clearPreview();
  };
  const ask = (extra: Record<string, unknown> = {}) => act({ action: "previewDraw", poolCount: count, ...extra });

  return (
    <div className="flex flex-col gap-4" id="draw" data-draw>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <p className={`text-base ${words?.warn ? "notice notice-warn" : ""}`} role="status" data-pool-size-words>
          {ready} {ready === 1 ? "person goes" : "people go"} into the draw.
          {chosen && ownNumber ? ` ${choiceTitle(chosen)}: ${choiceDetail(chosen)}.` : ""}
          {words?.warn ? ` ${words.text}` : ""}
          {ready >= 2 && !possible ? ` Choose from 1 to ${maxPools(ready)} pools.` : ""}
        </p>
        <fieldset className="grid gap-2 lg:grid-cols-2" data-pool-choices>
          <legend className="sr-only">How to split people into pools</legend>
          {choices.map((choice) => {
            const on = choice.count === count;
            return (
              <label key={choice.count} className={`flex min-h-12 min-w-0 cursor-pointer items-start gap-3 rounded-xl border-2 p-3 ${on ? "border-accent bg-raised" : "border-line"}`}>
                <input
                  type="radio"
                  name="poolChoice"
                  className="mt-1 h-6 w-6 shrink-0"
                  checked={on}
                  onChange={() => {
                    setCustom("");
                    pick(choice.count);
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold">{choiceTitle(choice)}</span>
                  <span className="block text-base text-soft">{choiceDetail(choice)}</span>
                  {choice.best && choices.length > 1 && <span className="block text-sm font-semibold text-accent">Best for most events</span>}
                  {choice.count === setUpFor && !choice.best && <span className="block text-sm font-semibold text-accent">As you set it up</span>}
                </span>
              </label>
            );
          })}
        </fieldset>
        <Disclosure title="A different number of pools">
          <div>
            <label className="label" htmlFor="drawNumberOf">
              Number of pools
            </label>
            <input
              id="drawNumberOf"
              className="field digits w-24"
              type="number"
              inputMode="numeric"
              min={1}
              max={Math.max(1, maxPools(ready))}
              value={custom}
              onChange={(event) => {
                setCustom(event.target.value);
                pick(event.target.value === "" ? null : Number(event.target.value));
              }}
            />
          </div>
        </Disclosure>
        <label className="flex min-h-12 cursor-pointer items-start gap-3 text-base">
          <input
            type="checkbox"
            className="mt-1 h-6 w-6 shrink-0 accent-[var(--color-accent)]"
            checked={view.spreadClubs}
            disabled={busy}
            onChange={(event) => {
              clearPreview();
              void act({ action: "setFormat", spreadClubs: event.target.checked });
            }}
            data-spread-clubs
          />
          <span>
            <span className="block font-semibold">Spread clubmates</span>
            <span className="block text-soft">People from the same club go in different pools where possible.</span>
          </span>
        </label>
        {!preview && (
          <div>
            <Button type="submit" variant="primary" disabled={busy || !possible} data-show-draw>
              Show me the pools
            </Button>
          </div>
        )}
      </form>

      {preview && (
        <div className="rounded-xl border-2 border-accent p-3 sm:p-4" data-draw-preview>
          <h4 className="text-xl font-bold">Here are the pools</h4>
          <p className="mt-1 text-base">{preview.sizes}. Nothing is saved yet.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {preview.pools.map((pool) => (
              <div key={pool.number} className="min-w-0 rounded-xl border border-line p-3">
                <h5 className="text-lg font-bold">{pool.name}</h5>
                <ol className="mt-1 flex flex-col gap-0.5">
                  {pool.members.map((member) => (
                    <li key={member.id} className="min-w-0 truncate text-base" title={`${member.name}${member.club ? `, ${member.club}` : ""}`}>
                      {member.name}
                      {member.club && <span className="text-sm text-soft">, {member.club}</span>}
                      {member.seed !== null && <span className="ml-1 text-sm text-soft">(seed {member.seed})</span>}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          {preview.leftOut.length > 0 && (
            <div className="mt-3 text-base" data-draw-left-out>
              <p className="font-semibold text-warn">Not in this draw ({preview.leftOut.length}):</p>
              <p>{preview.leftOut.map((item) => `${item.name} (${item.reason.toLowerCase()})`).join(", ")}.</p>
              <p className="hint">To add them, check them in and shuffle again.</p>
            </div>
          )}
          {preview.notes.length > 0 && (
            <div className="mt-3 text-base text-warn">
              <ul>
                {preview.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
              <p>There are too many to keep them all apart. That is all right.</p>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button
              variant="primary"
              disabled={busy}
              onClick={async () => {
                const done = await act(
                  { action: "acceptDraw", poolCount: preview.poolCount, drawNumber: preview.drawNumber, expect: preview.pools.map((pool) => pool.members.map((member) => member.id)) },
                  view.poolsDrawn ? { confirm: "Replace the pools that are saved now with these?" } : undefined,
                );
                if (done) onDone();
              }}
              data-accept-draw
            >
              Use these pools
            </Button>
            <Button disabled={busy || !possible} onClick={() => void ask()} data-shuffle-draw>
              Shuffle again
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => clearPreview()}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      <Disclosure title="Repeat an earlier draw">
        <p>
          Every draw has a number. The same number, people and number of pools give the same pools again.
          {preview ? ` This one is ${preview.drawNumber}.` : view.drawNumber !== null ? ` The saved one is ${view.drawNumber}.` : ""}
        </p>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void ask({ drawNumber: Number(drawNumber) });
          }}
        >
          <div>
            <label className="label" htmlFor="drawAgainNumber">
              Draw number
            </label>
            <input id="drawAgainNumber" className="field w-40" type="number" inputMode="numeric" min={0} value={drawNumber} onChange={(event) => setDrawNumber(event.target.value)} required />
          </div>
          <Button type="submit" disabled={busy || !possible || drawNumber.trim() === ""}>
            Show that draw
          </Button>
        </form>
      </Disclosure>
    </div>
  );
}

// The pools are drawn: each pool's ring, what that gives each ring to do,
// then the matches onto the rings. Until a pool match starts, the pools can
// be drawn again or discarded.
function PoolMatchesWork({ view, act, busy, preview, clearPreview, rings }: CardProps & { preview: DrawPreview | null; clearPreview: () => void; rings: number[] }) {
  const oneBig = isRoundRobin(view.format);
  const loads = ringLoads(view.pools, view.ringCount, view.matchMinutes);
  const moves = evenRings(view.pools, view.ringCount, view.matchMinutes);
  const shareOut = async () => {
    // One pool at a time, stopping at the first that is refused.
    for (const move of moves) if (!(await act({ action: "setPoolRing", poolNumber: move.number, ringNumber: move.ringNumber }))) return;
  };
  return (
    <>
      <div className="flex flex-col gap-3" data-pool-rings>
        <ul className="flex flex-col gap-1" data-ring-loads>
          {loads.map((load) => (
            <li key={load.ring} className="rounded-xl border border-line px-3 py-2 text-base">
              <span className="font-semibold">Ring {load.ring}: </span>
              {load.matches === 0 ? "nothing from this division." : `${load.pools.join(", ")}. ${load.matches} ${load.matches === 1 ? "match" : "matches"}, ${aboutTime(load.minutes)}.`}
            </li>
          ))}
        </ul>
        {rings.length > 1 && (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {view.pools.map((pool) => (
              <li key={pool.number} className="flex items-center gap-2">
                <label className="min-w-16 text-base font-semibold" htmlFor={`step-ring-${pool.number}`}>
                  {pool.name}
                </label>
                <PoolRingSelect id={`step-ring-${pool.number}`} pool={pool} view={view} act={act} busy={busy} rings={rings} />
              </li>
            ))}
          </ul>
        )}
        {moves.length > 0 && (
          <div className="notice notice-warn flex flex-col items-start gap-2" role="status">
            <p>One ring has much more to do than another.</p>
            <Button disabled={busy} onClick={() => void shareOut()} data-even-rings>
              Share them out evenly
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-col items-start gap-2">
        <Button variant="primary" icon="rings" disabled={busy} onClick={() => act({ action: "makePoolMatches" })} data-make-pool-matches>
          {oneBig ? "Put the matches on the ring" : "Put the pool matches on the rings"}
        </Button>
        <p className="text-base text-soft">Then they show on each ring&apos;s scorekeeper screen by themselves.</p>
      </div>
      <ChangePools view={view} act={act} busy={busy} preview={preview} clearPreview={clearPreview} />
    </>
  );
}

// Drawing the pools again, or discarding them, until a pool match starts:
// on the step that puts the matches on the rings and on the next one, while
// the matches wait on the rings. Open by itself when someone checked in
// after the draw.
function ChangePools({ view, act, busy, preview, clearPreview }: CardProps & { preview: DrawPreview | null; clearPreview: () => void }) {
  const [drawing, setDrawing] = useState(false);
  const oneBig = isRoundRobin(view.format);
  if (view.locks.pools) return null;
  const late = view.checkIn.outsideDraw.arrived.length > 0;
  return (
    <Disclosure title={oneBig ? "Change the draw" : "Change the pools"} open={drawing || late} data-change-pools>
      <p>
        {oneBig
          ? "Until the first match starts you can draw the order again, or discard the draw."
          : "Until the first pool match starts you can move a person (with Move in a pool's table below), draw again, or discard the pools."}
        {view.poolMatchesMade ? " The matches already on the rings are taken off and made again from the new draw." : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        {!drawing && <Button onClick={() => setDrawing(true)}>{oneBig ? "Draw again" : "Draw the pools again"}</Button>}
        <Button
          variant="danger"
          disabled={busy}
          onClick={() =>
            act({ action: "discardPools" }, { confirm: "Discard the pools? The pools and any pool matches that are on the rings are removed. No pool match has started, so no result is lost." })
          }
        >
          Discard the pools
        </Button>
      </div>
      {drawing && <DrawPanel view={view} act={act} busy={busy} preview={preview} clearPreview={clearPreview} onDone={() => setDrawing(false)} />}
    </Disclosure>
  );
}

// People who checked in after the draw was made, so are not in it, and
// what can still be done about it.
function ArrivedAfterDraw({ view }: { view: DivisionView }) {
  const arrived = view.checkIn.outsideDraw.arrived;
  const pooled = hasPools(view.format);
  const names = arrived.map((person) => person.name).join(", ");
  return (
    <div className="notice notice-warn flex flex-col gap-1" role="status" data-arrived-after-draw>
      <p className="font-semibold">
        Arrived after the draw ({arrived.length}): {names}
      </p>
      <p>
        {!pooled
          ? view.canUndoBracket
            ? `${arrived.length === 1 ? "They are" : "They are all"} checked in but not in the bracket, which was made before they arrived. While no bracket match has started you can take the bracket back (under the bracket below) and confirm the seeding again to put them in.`
            : `${arrived.length === 1 ? "They are" : "They are all"} checked in but not in the bracket. A bracket match has started, so they cannot join this division now.`
          : view.locks.pools
            ? `${arrived.length === 1 ? "They are" : "They are all"} checked in but not in the pools. A pool match has started, so the pools are fixed and they cannot join this division now.`
            : `${arrived.length === 1 ? "They are" : "They are all"} checked in but not in the pools. Until the first pool match starts you can draw the pools again to put them in, under Change the pools in the step below.`}
      </p>
    </div>
  );
}

function PoolRingSelect({ id, pool, view, act, busy, rings }: CardProps & { id: string; pool: DivisionView["pools"][number]; rings: number[] }) {
  return (
    <select
      id={id}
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
  );
}

// ---------------------------------------------------------------------------
// The pools, as a compact grid
// ---------------------------------------------------------------------------

const withdrawnIds = (view: DivisionView) => new Set(view.people.filter((person) => person.status === "withdrawn").map((person) => person.id));

function PoolsArea({ view, act, busy, rings }: CardProps & { rings: number[] }) {
  const done = view.pools.reduce((sum, pool) => sum + pool.done, 0);
  const total = view.pools.reduce((sum, pool) => sum + pool.total, 0);
  const canMove = !view.locks.pools && view.pools.length > 1;
  const withdrawn = withdrawnIds(view);
  return (
    <section className="card flex flex-col gap-3" data-card="pools" id="pools">
      <h2 className="text-2xl font-bold">{isRoundRobin(view.format) ? "Round robin" : "Pools"}</h2>
      <p className="text-base text-soft">
        {view.pools.length === 1 ? "1 pool" : `${view.pools.length} pools`}.{" "}
        {view.poolMatchesMade ? `${done} of ${total} ${isRoundRobin(view.format) ? "matches" : "pool matches"} finished.` : "The matches are not on the rings yet."}{" "}
        {canMove
          ? "Open a pool to move a person to another pool."
          : view.locks.pools
            ? view.advanced
              ? `Fixed now: the ${hasFinalPool(view.format) ? "final pool has been drawn" : "bracket has been made"} from these pools.`
              : "Fixed now: a pool match has started, so nobody can move pool."
            : ""}
      </p>
      <PoolGrid
        pools={view.pools}
        columns={view.columns}
        withdrawn={withdrawn}
        caption={view.name}
        rowActionLabel="Move to another pool"
        rowAction={
          canMove
            ? (pool, row) => <MoveMenu row={row} pools={view.pools} poolNumber={pool.number} disabled={busy} onMove={(to) => void act({ action: "movePerson", personId: row.fighter.id, poolNumber: to })} />
            : undefined
        }
        extra={(pool) => {
          const own = view.pools.find((item) => item.number === pool.number);
          return (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-base text-soft" htmlFor={`pool-ring-${pool.number}`}>
                  Fought on
                </label>
                {own && <PoolRingSelect id={`pool-ring-${pool.number}`} pool={own} view={view} act={act} busy={busy} rings={rings} />}
              </div>
              {own && own.setAside.length > 0 && <p className="text-sm text-soft">Withdrawn, results set aside: {own.setAside.join(", ")}</p>}
              {view.isDemo && view.poolMatchesMade && pool.done < pool.total && !view.advanced && (
                <div className="rounded-xl border border-dashed border-accent p-3">
                  <Button disabled={busy} onClick={() => act({ action: "fillPool", poolNumber: pool.number })} data-fill-pool={pool.number}>
                    Fill in the rest of this pool with made-up results
                  </Button>
                  <p className="hint">Only in the made-up tournament, so you can reach the bracket without scoring every match. The results are invented.</p>
                </div>
              )}
            </div>
          );
        }}
      />
      {view.overall && view.pools.length > 1 && view.poolMatchesMade && (
        <Disclosure title="Everyone ranked together" bodyClassName="px-2 pb-3 sm:px-4">
          <PoolTable rows={view.overall} columns={view.columns} withdrawn={withdrawn} caption="Overall standings" />
        </Disclosure>
      )}
      {view.isDemo && view.poolMatchesMade && !view.advanced && view.pools.some((pool) => pool.done < pool.total) && (
        <p className="hint">Made-up tournament: open a pool to fill in its results, so you can reach the bracket quickly.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Ties and who advances
// ---------------------------------------------------------------------------

function TieButtons({ view, act, busy }: CardProps) {
  // Tie-break matches are sudden death unless the organiser says otherwise.
  const [suddenDeath, setSuddenDeath] = useState(true);
  // In the final pool a tie is fought off, never drawn by lot.
  const lots = view.finalPool === null;
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-3">
        {lots && (
          <Button
            disabled={busy}
            onClick={() => act({ action: "drawLots" }, { confirm: "Draw lots for every tie listed? The order they give is kept, and the tables will say the place came from drawing lots." })}
          >
            Draw lots{view.lastResort === "lots" ? " (this rule set's choice)" : ""}
          </Button>
        )}
        <Button disabled={busy} onClick={() => act({ action: "addTieBreaks", suddenDeath })}>
          Add tie-break matches{view.lastResort === "tieBreakMatch" ? " (this rule set's choice)" : ""}
        </Button>
      </div>
      <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 text-base">
        <input type="checkbox" className="h-6 w-6 shrink-0 accent-[var(--color-accent)]" checked={suddenDeath} onChange={(event) => setSuddenDeath(event.target.checked)} />
        <span>Tie-break matches are sudden death: the first clean exchange wins. Untick for full matches.</span>
      </label>
      <p className="hint">Whichever is used is written on the pool table.</p>
    </>
  );
}

function AdvancePanel({ view, act, busy, rings }: CardProps & { rings: number[] }) {
  const advance = view.advance;
  const [drawNumber, setDrawNumber] = useState("");
  const { shown, more } = usePaged(advance?.advancers ?? [], 16);
  if (!advance) return null;
  const direct = advance.kind === "direct";
  const finalPool = hasFinalPool(view.format);
  const resultsIn = direct || (view.poolMatchesMade && view.pools.every((pool) => pool.done >= pool.total));

  return (
    <div className="flex flex-col gap-4" id="advance" data-card="advance">
      <p className="text-base text-soft">
        {direct
          ? `${WORDS.seed} People with a seed number come first, strongest first. Everyone else is in an order drawn at random. Nothing is made until you confirm.`
          : `${view.advanceText}. Nobody goes through until you confirm.`}
      </p>

      {!advance.ready && (
        <ul className="notice notice-warn flex flex-col gap-1" role="status" data-advance-waiting>
          {advance.waitingFor.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}

      {advance.openTies.length > 0 && (
        <div className="rounded-xl border-2 border-warn p-4" data-open-ties>
          <h4 className="text-xl font-bold">Ties to settle</h4>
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
          <div>
            <h4 className="text-xl font-bold">{direct ? "Seeds" : finalPool ? "Through to the final pool" : "Through to the bracket, in seeding order"}</h4>
            <ol className="mt-2 grid gap-2 sm:grid-cols-2" data-advancers>
              {shown.map((person) => (
                <li key={person.id} className="flex items-center gap-3 rounded-xl border border-line p-2 pl-3">
                  <span className="digits w-8 shrink-0 text-xl font-black text-soft">{person.seed}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{person.name}</span>
                    <span className="block truncate text-sm text-soft">{[person.from, person.club].filter(Boolean).join(". ")}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-2">
              <ShowMore {...more} />
            </div>
            {advance.staying.length > 0 && (
              <p className="mt-3 text-base">
                <span className="text-soft">Not through: </span>
                {advance.staying.map((person) => person.name).join(", ")}.
              </p>
            )}
          </div>

          {advance.cutNotes.length > 0 && (
            <div data-cut-notes>
              <h4 className="text-lg font-bold">How the cut was made</h4>
              <ul className="mt-1 flex flex-col gap-1">
                {advance.cutNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h4 className="text-lg font-bold">{finalPool ? "The final pool this makes" : "The bracket this makes"}</h4>
            <p className="mt-1">{advance.bracketSummary}</p>
            {advance.firstRound.length > 0 && (
              <Disclosure className="mt-2" title={`First round (${advance.firstRound.length})`}>
                <ul className="flex flex-col gap-1">
                  {advance.firstRound.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </Disclosure>
            )}
            {advance.layoutNotes.map((note) => (
              <p key={note} className="mt-2 text-base text-warn">
                {note}
              </p>
            ))}
          </div>

          {direct && (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void act({ action: "redrawSeeding", drawNumber: Number(drawNumber) });
              }}
            >
              <Button disabled={busy} onClick={() => act({ action: "redrawSeeding" })}>
                Draw the unseeded places again
              </Button>
              <div>
                <label className="label" htmlFor="seedingDrawNumber">
                  Or show a draw by its number (now {advance.drawNumber})
                </label>
                <input id="seedingDrawNumber" className="field w-40" type="number" inputMode="numeric" min={0} value={drawNumber} onChange={(event) => setDrawNumber(event.target.value)} required />
              </div>
              <Button type="submit" disabled={busy || drawNumber.trim() === ""}>
                Show that draw
              </Button>
            </form>
          )}

          <div className="flex flex-col gap-4 rounded-xl border border-line p-4">
            {finalPool ? <FinalPoolRingPicker view={view} act={act} busy={busy} rings={rings} /> : <BracketRingsPicker view={view} act={act} busy={busy} rings={rings} />}
            <div className="flex flex-col gap-1">
              <Button
                variant="primary"
                className="self-start"
                disabled={busy || !advance.ready}
                onClick={() =>
                  act(
                    finalPool
                      ? { action: "confirmAdvance", expect: advance.expect, ringNumber: view.bracketRings.closingRing }
                      : { action: "confirmAdvance", expect: advance.expect, rings: view.bracketRings.rings, closingRing: view.bracketRings.closingRing },
                    {
                      confirm: finalPool
                        ? `Draw the final pool with these ${advance.advancers.length} people? ${view.bracketRingsText} You can take it back until one of its matches starts.`
                        : `Make the bracket with these ${advance.advancers.length} people, in this seeding order? ${view.bracketRingsText} You can take the bracket back until one of its matches starts.`,
                    },
                  )
                }
                data-confirm-advance
              >
                {direct ? "Confirm the seeding and make the bracket" : finalPool ? "Confirm who goes through and draw the final pool" : "Confirm who goes through and make the bracket"}
              </Button>
              {!advance.ready && <p className="text-sm text-soft">Settle what is listed above first.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// The ring for the final pool: all its matches are fought on one ring.
function FinalPoolRingPicker({ view, act, busy, rings }: CardProps & { rings: number[] }) {
  if (rings.length === 1) {
    return (
      <p className="text-base" data-bracket-rings-text>
        {view.bracketRingsText}
      </p>
    );
  }
  return (
    <div data-final-pool-ring>
      <label className="label" htmlFor="finalPoolRing">
        Ring for the final pool
      </label>
      <select
        id="finalPoolRing"
        className="field w-40"
        value={view.bracketRings.closingRing}
        disabled={busy}
        onChange={(event) => act({ action: "setBracketRings", rings: [Number(event.target.value)], closingRing: Number(event.target.value) })}
      >
        {rings.map((number) => (
          <option key={number} value={number}>
            Ring {number}
          </option>
        ))}
      </select>
      <p className="hint">
        Every final pool match is fought on this ring, so everyone in the hall can follow it.
        {view.bracketRingsSuggested ? " Until you choose, the ring with the shortest queue just now is picked." : ""}
      </p>
    </div>
  );
}

// The final pool: everyone who went through, against everyone else. Its
// table decides the top placings.
function FinalPoolArea({ view, act, busy }: CardProps) {
  const final = view.finalPool;
  if (!final) return null;
  const withdrawn = withdrawnIds(view);
  return (
    <section className="card flex flex-col gap-3" data-card="final-pool" id="final-pool">
      <h2 className="text-2xl font-bold">Final pool</h2>
      <p className="text-base text-soft">
        {final.rows.length} people, everyone against everyone, on ring {final.ringNumber}. {final.done} of {final.total} matches finished.
        {final.tieBreaksOpen > 0 ? ` ${final.tieBreaksOpen === 1 ? "1 tie-break match is" : `${final.tieBreaksOpen} tie-break matches are`} still to fight.` : ""} Its table
        decides 1st, 2nd, 3rd and onwards. Everyone else is placed after them by the pool standings.
      </p>
      <PoolGrid pools={[final]} columns={view.columns} withdrawn={withdrawn} caption={view.name} />
      {view.bracketNotes.length > 0 && (
        <ul className="flex flex-col gap-1 text-base text-soft" data-bracket-notes>
          {view.bracketNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {!view.final && (
        <Disclosure title="Take the final pool back">
          {view.canUndoBracket ? (
            <div>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  act({ action: "undoAdvance" }, { confirm: "Take the final pool back? Its matches are removed and nobody has gone through. No final pool match has started, so no result is lost. The pool results stay." })
                }
              >
                Take the final pool back
              </Button>
            </div>
          ) : (
            <p>The final pool can no longer be taken back: one of its matches has started. A match can be moved to another ring under Matches.</p>
          )}
        </Disclosure>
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
  // With one ring there is nothing to choose.
  if (rings.length === 1) {
    return (
      <p className="text-base" data-bracket-rings-text>
        {view.bracketRingsText}
      </p>
    );
  }
  return (
    <div data-bracket-rings>
      <p className="label">{later ? "Rings for the bracket matches still to be made" : "Rings for the bracket"}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Rings for the bracket">
        {rings.map((number) => {
          const on = plan.rings.includes(number);
          return (
            <button key={number} type="button" aria-pressed={on} className={`btn min-w-24 ${on ? "btn-on" : ""}`} disabled={busy || (on && plan.rings.length === 1)} onClick={() => toggle(number)}>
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
// The bracket, the placings and the matches
// ---------------------------------------------------------------------------

function BracketArea({ view, act, busy, rings }: CardProps & { rings: number[] }) {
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
      <p className="hint">
        When a bracket result is confirmed at the ring, the winner moves on
        {bracket.kind === "double" ? ", the loser drops to the losers bracket (or is out after a second loss)," : ""} and the next match is added to its ring by itself.
      </p>
      {(!view.final || view.canUndoBracket) && (
        <Disclosure className="mt-3" title="Bracket rings, or take the bracket back">
          {!view.final && <BracketRingsPicker view={view} act={act} busy={busy} rings={rings} later />}
          {view.canUndoBracket ? (
            <div>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  act({ action: "undoAdvance" }, { confirm: "Take the bracket back? Its matches are removed and nobody has advanced. No bracket match has started, so no result is lost. The pool results stay." })
                }
              >
                Take the bracket back
              </Button>
            </div>
          ) : (
            <p>The bracket can no longer be taken back: one of its matches has started.</p>
          )}
        </Disclosure>
      )}
    </section>
  );
}

function ResultsArea({ view, act, busy }: CardProps) {
  if (!view.placings) return null;
  return (
    <section className="card" data-card="results" id="results">
      <h2 className="text-2xl font-bold">Placings</h2>
      <div className="mt-3 text-base" data-placings>
        <Placings placings={view.placings} final={view.final} />
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <a className="btn" href={`/api/desk/divisions/${view.id}/results`} data-results-file>
          Download the results (.csv)
        </a>
        {view.final && (
          <Button disabled={busy} onClick={() => act({ action: "markFinal", final: false })}>
            Not final after all
          </Button>
        )}
      </div>
      <p className="hint">The file has the placings, the pool tables, and every pool and bracket match with its score and how it ended. It opens in any spreadsheet program.</p>
    </section>
  );
}

type MatchFilter = "now" | "waiting" | "finished" | "all";

// The division's matches, short: by default only what matters now (on now,
// next up on each ring, the latest results), with filters and a page at a
// time for the rest.
function MatchesArea({ view, act, busy }: CardProps) {
  const [filter, setFilter] = useState<MatchFilter>("now");
  const [pool, setPool] = useState<number | "">("");
  const inPool = view.matches.filter((match) => pool === "" || match.poolNumber === pool);
  const open = inPool.filter((match) => match.status !== "finished");
  const done = inPool.filter((match) => match.status === "finished");
  // The first waiting match on each ring, in the order they were made.
  const firstWaiting = new Map<number, (typeof view.matches)[number]>();
  for (const match of open) if (match.status === "waiting" && !firstWaiting.has(match.ringNumber)) firstWaiting.set(match.ringNumber, match);
  const list =
    filter === "now"
      ? [...open.filter((match) => match.status === "on now"), ...firstWaiting.values(), ...done.slice(-5).reverse()]
      : filter === "waiting"
        ? open
        : filter === "finished"
          ? [...done].reverse()
          : inPool;
  const { shown, more } = usePaged(list, 25, `${filter}-${pool}`);
  const ringsInUse = [...new Set(view.matches.filter((match) => match.status !== "finished").map((match) => match.ringNumber))].sort((a, b) => a - b);

  return (
    <section className="card flex flex-col gap-3" data-card="matches" id="matches">
      <h2 className="text-2xl font-bold">Matches</h2>
      <p className="text-base text-soft">
        {open.length === 1 ? "1 match is" : `${open.length} matches are`} still to be decided, and {done.length === 1 ? "1 has" : `${done.length} have`} a confirmed result. Matches are scored at the
        rings; their order on each ring is set under Matches in the menu.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Tabs
          label="Which matches"
          variant="pills"
          value={filter}
          onChange={(id) => setFilter(id as MatchFilter)}
          items={[
            { id: "now", label: "Now and next" },
            { id: "waiting", label: "Waiting", badge: open.length },
            { id: "finished", label: "Finished", badge: done.length },
            { id: "all", label: "All", badge: inPool.length },
          ]}
        />
        {view.pools.length > 1 && (
          <div className="min-w-40">
            <label className="sr-only" htmlFor="matchesPool">
              Which pool
            </label>
            <select id="matchesPool" className="field" value={pool} onChange={(event) => setPool(event.target.value === "" ? "" : Number(event.target.value))}>
              <option value="">Every pool and the bracket</option>
              {view.pools.map((item) => (
                <option key={item.number} value={item.number}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="text-base text-soft">No matches here.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((match) => (
            <li key={match.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line px-3 py-2" data-division-match={match.id}>
              <p className="w-28 text-sm font-semibold text-soft">{match.stage}</p>
              <p className="min-w-0 flex-1 basis-52">
                <span className="font-semibold">{match.red}</span> <span className="text-soft">against</span> <span className="font-semibold">{match.blue}</span>
              </p>
              <p className="digits w-20 font-semibold">{match.score ? `${match.score.red} to ${match.score.blue}` : ""}</p>
              <p className={`w-36 text-sm ${match.status === "on now" ? "font-bold text-white" : "text-soft"}`}>
                {match.status === "finished" ? "Finished" : match.status === "on now" ? `On now, ring ${match.ringNumber}` : `Waiting, ring ${match.ringNumber}`}
              </p>
              {match.canReopen && (
                <Button
                  small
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
                </Button>
              )}
              {match.ending && <p className="w-full text-sm text-soft">{match.ending}.</p>}
            </li>
          ))}
        </ul>
      )}
      <ShowMore {...more} />
      {filter === "now" && list.length < inPool.length && (
        <p className="text-sm text-soft">
          Showing what is on now, what is next on each ring and the latest results. <button type="button" className="min-h-12 underline" onClick={() => setFilter("all")}>Show all ({inPool.length})</button>
        </p>
      )}
      {ringsInUse.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {ringsInUse.map((number) => (
            <a key={number} className="btn btn-small" href={`/start?ring=${number}`} target="_blank" rel="noreferrer">
              Scorekeeper for ring {number}
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// All settings
// ---------------------------------------------------------------------------

function SettingsGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-3 sm:p-4" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="text-xl font-bold">
        {title}
      </h3>
      {children}
    </section>
  );
}

// A setting that can be fixed now: the reason in one line, starting
// "Fixed now".
function Fixed({ why }: { why: string | null }) {
  if (!why) return null;
  return <p className="text-sm text-soft">Fixed now: {lower(why)}</p>;
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function RenameForm({ view, act, busy }: CardProps) {
  const [name, setName] = useState(view.name);
  const tidy = name.replace(/\s+/g, " ").trim();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (tidy !== "" && tidy !== view.name) void act({ action: "rename", name: tidy });
      }}
    >
      <label className="label" htmlFor="divisionName">
        Name
      </label>
      <input id="divisionName" className="field" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} required data-rename />
      <p className="hint">Can change at any time. Only what is shown changes: scores, people, screens and the website link stay as they are.</p>
      <SaveRow changed={tidy !== "" && tidy !== view.name} busy={busy} label="Save the name" onUndo={() => setName(view.name)} />
    </form>
  );
}

function RulesSettings({ view, act, busy }: CardProps) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <label className="label" htmlFor="divisionRuleSet">
            Rule set
          </label>
          <select id="divisionRuleSet" className="field" value={view.ruleSetId} disabled={busy} onChange={(event) => act({ action: "setRuleSet", ruleSetId: event.target.value })}>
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
      <p className="hint">What each hit scores and how a match ends. Can change at any time: matches already started keep the rules they were fought under.</p>
      {hasPools(view.format) && (
        <p className="text-base" data-ranking>
          <span className="font-semibold">How pools are ranked: </span>
          {view.rankingText}
        </p>
      )}
      <fieldset data-recording>
        <legend className="label">What the scorekeeper taps for a hit</legend>
        <p className="hint mb-2">The points are the same whichever you choose: only how much is written down changes.</p>
        <div className="grid gap-3 lg:grid-cols-3">
          {view.recordingChoices.map((choice) => {
            const on = view.recordingLevel === choice.level;
            return (
              <label
                key={choice.level}
                className={`flex min-h-12 flex-col gap-2 rounded-xl border p-3 ${choice.available ? "cursor-pointer" : "border-dashed"} ${on ? "border-accent bg-raised" : "border-line"}`}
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
                    <span className="mt-1 flex flex-wrap gap-1.5" aria-hidden="true">
                      {choice.buttons.map((button) => (
                        <span key={button} className="rounded-lg border border-line bg-ink px-2 py-1 text-sm font-semibold">
                          {button}
                        </span>
                      ))}
                      {choice.more > 0 && <span className="px-1 py-1 text-sm text-soft">and {choice.more} more</span>}
                    </span>
                  </span>
                ) : (
                  <span className="block text-sm text-soft">This rule set lists no targets, so this cannot be chosen.</span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}

function FormatSettings({ view, act, busy }: CardProps) {
  const [count, setCount] = useState(String(view.advanceCount));
  const [size, setSize] = useState(String(view.poolSize));
  const knockout = hasBracket(view.format);
  const oneBig = isRoundRobin(view.format);
  const pooled = hasPools(view.format);
  const finalPool = hasFinalPool(view.format);
  const format = view.formats.find((item) => item.id === view.format);
  const sizeWords = poolSizeWords(Number(size) || view.poolSize);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <label className="label" htmlFor="divisionFormat">
          How this division runs
        </label>
        {view.locks.format ? (
          <p className="text-base font-semibold">{format?.label}</p>
        ) : (
          <select id="divisionFormat" className="field" value={view.format} disabled={busy} onChange={(event) => act({ action: "setFormat", format: event.target.value })}>
            {view.formats.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        )}
        <p className="hint">{format?.description}</p>
        <Fixed why={view.locks.format} />
      </div>

      {oneBig && <RoundRobinNote view={view} />}

      {pooled && !oneBig && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void act({ action: "setFormat", poolSize: Number(size) });
          }}
        >
          <label className="label" htmlFor="divisionPoolSize">
            About how many people in each pool
          </label>
          <input
            id="divisionPoolSize"
            className="field digits w-24"
            type="number"
            inputMode="numeric"
            min={POOL_SIZE.min}
            max={POOL_SIZE.max}
            value={size}
            onChange={(event) => setSize(event.target.value)}
            required
          />
          <p className={`mt-2 text-base ${sizeWords.warn ? "notice notice-warn" : "text-soft"}`}>{sizeWords.text}</p>
          <p className="hint">Where the draw starts. You can still choose another number when you draw.</p>
          <SaveRow className="mt-2" changed={Number(size) !== view.poolSize} busy={busy} label="Save the pool size" onUndo={() => setSize(String(view.poolSize))} />
        </form>
      )}

      {knockout && (
        <div>
          <label className="label" htmlFor="bracketType">
            Kind of bracket
          </label>
          {view.locks.bracketType ? (
            <p className="text-base font-semibold">{view.bracketTypes.find((item) => item.id === view.bracketType)?.label}</p>
          ) : (
            <select id="bracketType" className="field" value={view.bracketType} disabled={busy} onChange={(event) => act({ action: "setFormat", bracketType: event.target.value })} data-bracket-type>
              {view.bracketTypes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          )}
          <p className="hint">{view.bracketTypes.find((item) => item.id === view.bracketType)?.description}</p>
          <Fixed why={view.locks.bracketType} />
        </div>
      )}

      {knockout && view.isDemo && view.bracketType === "single" && view.locks.bracketType === null && (
        <div className="notice" data-try-double>
          <p>This is a made-up division. Switch it to double elimination to try a losers bracket and a grand final. You can switch back until the bracket is made.</p>
          <Button className="mt-2" disabled={busy} onClick={() => act({ action: "setFormat", bracketType: "double" })}>
            Try double elimination
          </Button>
        </div>
      )}

      {knockout && view.bracketType === "double" && (
        <div>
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
            {view.bracketReset ? "If the winner of the losers bracket wins the grand final, both have lost once, so a second match decides it." : "The grand final decides it, whoever wins it."} There
            is no bronze match: third is the loser of the losers final.
          </p>
          <Fixed why={view.locks.reset} />
        </div>
      )}
      {knockout && view.bracketType === "single" && (
        <div>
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
          <p className="hint">{view.bronzeMatch ? WORDS.bronze : "No match for third place: both people who lose the semi-finals are third."}</p>
          <Fixed why={view.locks.bronze} />
        </div>
      )}
      {knockout && (
        <div>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base font-semibold">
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
      {pooled && !oneBig && (
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base font-semibold">
          <input
            type="checkbox"
            className="h-6 w-6 accent-[var(--color-accent)]"
            checked={view.spreadClubs}
            disabled={busy}
            onChange={(event) => act({ action: "setFormat", spreadClubs: event.target.checked })}
          />
          Spread clubmates across pools where possible
        </label>
      )}

      {advancesFromPools(view.format) && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void act({ action: "setFormat", advanceCount: Number(count) });
          }}
        >
          <p className="label">How many go from the pools to the {finalPool ? "final pool" : "bracket"}</p>
          {view.locks.advance ? (
            <p className="text-base font-semibold">{view.advanceText}.</p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="sr-only" htmlFor="advanceCount">
                  Number that go through
                </label>
                <input
                  id="advanceCount"
                  className="field digits w-24"
                  type="number"
                  inputMode="numeric"
                  min={finalPool ? 2 : 1}
                  max={finalPool ? ROUND_ROBIN.max : 128}
                  value={count}
                  disabled={busy}
                  onChange={(event) => setCount(event.target.value)}
                  required
                />
              </div>
              <div className="min-w-0 flex-1 basis-56">
                <label className="sr-only" htmlFor="advanceMode">
                  Overall, or from each pool
                </label>
                <select id="advanceMode" className="field" value={view.advanceMode} disabled={busy} onChange={(event) => act({ action: "setFormat", advanceMode: event.target.value })}>
                  {ADVANCE_MODES.map((mode) => (
                    <option key={mode.id} value={mode.id}>
                      {mode.id === "overall" ? "overall, the best across every pool" : "from each pool"}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {finalPool && !view.locks.advance && <p className="hint">4 to 6 is usual. Everyone in the final pool fights everyone else, all on one ring. At most {ROUND_ROBIN.max}.</p>}
          <Fixed why={view.locks.advance} />
          <SaveRow className="mt-2" changed={!view.locks.advance && Number(count) !== view.advanceCount} busy={busy} label="Save the number" onUndo={() => setCount(String(view.advanceCount))} />
        </form>
      )}
    </div>
  );
}

function GearSettings({ view, act, busy }: CardProps) {
  const [lines, setLines] = useState(view.checkIn.checklist.join("\n"));
  const [minutes, setMinutes] = useState(String(view.checkIn.matchMinutes));
  const saved = view.checkIn.checklist.join("\n");
  const drawMade = hasPools(view.format) ? view.poolsDrawn : view.advanced;
  const what = hasPools(view.format) ? "draw" : "bracket";
  return (
    <div className="flex flex-col gap-5">
      <p className="text-base">{gearSentence(gearChoiceOf(view.checkIn.gearAtRing, view.checkIn.drawNeedsCheckIn))}</p>
      <fieldset data-gear-at-ring>
        <legend className="label">Gear at the ring</legend>
        <div className="grid gap-2 md:grid-cols-3">
          {GEAR_AT_RING_CHOICES.map((choice) => (
            <label key={choice.id} className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 ${view.checkIn.gearAtRing === choice.id ? "border-accent bg-raised" : "border-line"}`}>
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
        <p className="hint">Can change at any time.</p>
      </fieldset>
      <HowThisWorks title="How gear at the ring works">
        <p>
          With a gear check at the ring, the scorekeeper&apos;s screen opens a gear check list before the ring&apos;s first match in this division: everyone due to fight there,
          checked once each, in any order. A match can start as soon as both of its fighters are checked. No sticker, or a failed check, sends the fighter to the gear
          table: their matches wait, the desk shows an alert, and once their gear is passed again the ring checks them again.
        </p>
        <p>Because the ring checks everyone&apos;s gear before they fight, the draw then only waits for check-in, not for a gear check at the table.</p>
      </HowThisWorks>
      <div>
        <label className="flex min-h-12 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="h-6 w-6 shrink-0"
            checked={view.checkIn.drawNeedsCheckIn}
            disabled={busy}
            onChange={(event) => act({ action: "setCheckIn", drawNeedsCheckIn: event.target.checked })}
          />
          <span className="text-base">
            {view.checkIn.gearAtRing === "none"
              ? `Only people who are checked in with their gear passed go into the ${what}`
              : `Only people who are checked in go into the ${what} (their gear is checked at the ring)`}
          </span>
        </label>
        <p className="hint">
          Switched off, everyone entered goes in, checked in or not. It only changes the next {what}.
        </p>
        {!drawMade && view.checkIn.leftOut.length > 0 && <NotReady view={view} />}
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void act({ action: "setCheckIn", gearChecklist: lines.split(/\r?\n/) });
        }}
      >
        <label className="label" htmlFor="gearChecklist">
          Gear checklist for this division, one line each
        </label>
        <textarea id="gearChecklist" className="field min-h-40" value={lines} onChange={(event) => setLines(event.target.value)} />
        <p className="hint">Shown at the check-in table for each person entered here. Leave it empty to go back to the standard list.</p>
        <SaveRow changed={lines.trim() !== saved.trim()} busy={busy} label="Save the checklist" onUndo={() => setLines(saved)} />
      </form>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void act({ action: "setCheckIn", matchMinutes: Number(minutes) });
        }}
      >
        <label className="label" htmlFor="matchMinutes">
          Minutes per match, for the day planner
        </label>
        <input id="matchMinutes" className="field w-32" type="number" inputMode="numeric" min={1} max={30} value={minutes} onChange={(event) => setMinutes(event.target.value)} required />
        <p className="hint">A first guess, including getting the next pair on. The planner learns from this division&apos;s finished matches.</p>
        <SaveRow changed={Number(minutes) !== view.checkIn.matchMinutes} busy={busy} label="Save the minutes per match" onUndo={() => setMinutes(String(view.checkIn.matchMinutes))} />
      </form>
    </div>
  );
}

function PeopleSettings({ view, act, busy }: CardProps) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-base">
        {view.entrants.length === 1 ? "1 person is" : `${view.entrants.length} people are`} entered. {WORDS.seed}
      </p>
      {view.entrants.length > 0 && <SeedList view={view} act={act} busy={busy} />}
      <div id="add-people">
        <Disclosure title="Add people to this division">
          <EnterPeopleForm view={view} act={act} busy={busy} idPrefix="settingsPeople" />
          {(hasPools(view.format) ? view.poolsDrawn : view.advanced) && (
            <p className="notice notice-warn">The {hasPools(view.format) ? "pools are" : "bracket is"} already made: someone entered now is not in {hasPools(view.format) ? "a pool" : "it"} unless you draw again.</p>
          )}
        </Disclosure>
      </div>
    </div>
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

function Withdrawals({ view, act, busy }: CardProps) {
  const [personId, setPersonId] = useState("");
  const entered = view.people.filter((person) => person.status === "entered");
  const withdrawn = view.people.filter((person) => person.status === "withdrawn");
  const chosen = entered.find((person) => person.id === personId) ?? null;
  return (
    <div className="flex flex-col gap-3" data-card="withdrawals">
      <p className="text-base text-soft">
        For injury, someone leaving, or a disqualification. Nothing is given as a forfeit until you confirm. The reason and the note are only for the organiser: screens
        for everyone just say &quot;Withdrawn&quot;.
      </p>
      {entered.length > 0 && (
        <div>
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
      {chosen && chosen.withdraw && <WithdrawForm key={chosen.id} person={chosen} options={chosen.withdraw} act={act} busy={busy} onDone={() => setPersonId("")} />}
      {withdrawn.length > 0 && (
        <>
          <h4 className="mt-2 text-lg font-bold">Withdrawn ({withdrawn.length})</h4>
          <ul className="flex flex-col gap-2">
            {withdrawn.map((person) => (
              <li key={person.id} className="rounded-xl border border-line p-3" data-withdrawn={person.id}>
                <p className="font-semibold">{person.name}</p>
                <p className="text-sm text-soft">
                  {person.withdrawal?.reason}
                  {person.withdrawal?.note ? `: ${person.withdrawal.note}` : ""}
                  {person.withdrawal?.pools === "setAside" ? ". Pool results set aside" : ""}
                  {person.withdrawal && person.withdrawal.changed > 0 ? `. ${person.withdrawal.changed === 1 ? "1 match" : `${person.withdrawal.changed} matches`} changed` : ""}.
                </p>
                {person.withdrawal?.undoBlocked ? (
                  <p className="mt-1 text-sm text-soft">Cannot be taken back now: {lower(person.withdrawal.undoBlocked)}</p>
                ) : (
                  <Button
                    small
                    className="mt-2"
                    disabled={busy}
                    onClick={() =>
                      act(
                        { action: "undoWithdraw", personId: person.id },
                        { confirm: `Take back ${person.name}'s withdrawal? Any match given as a forfeit is reopened, and any match taken off is put back.` },
                      )
                    }
                  >
                    Take back the withdrawal
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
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
      className="flex flex-col gap-3 rounded-xl border-2 border-warn p-3"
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
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="danger" disabled={busy || reason === "" || options.blocked !== null}>
          Withdraw {person.name}
        </Button>
        <Button onClick={onDone}>Cancel</Button>
        {reason === "" && <p className="text-sm text-soft">Choose why first.</p>}
      </div>
    </form>
  );
}
