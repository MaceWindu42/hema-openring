"use client";

// "Set up the rings": one step a screen, from the box to a ring that has
// joined. The words for each kind of kit are in src/lib/ring-setup.ts.
// Which rings are ready is worked out from the desk's live data, so the
// page can be left and come back to.
import { useEffect, useState } from "react";
import { deskBadges } from "@/lib/desk-today";
import { removeRehearsalConfirm } from "@/lib/guide";
import {
  KITS,
  NO_ANSWERS,
  buildSteps,
  kitFor,
  missingWords,
  partWords,
  ringState,
  startStepId,
  type Kit,
  type KitAnswers,
  type Part,
} from "@/lib/ring-setup";
import type { DeskData } from "@/lib/server/desk";
import { Badge, Button, ButtonLink, Disclosure, GuideLink, LoadingState, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { LaptopDrawing, ServerDrawing, StationDrawing, TabletDrawing } from "./RingDrawings";
import { StartAddress, useRingNotes, type RingNotes } from "./ring-address";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

// Kept in step with MAX_RINGS in src/lib/server/desk.ts, which checks it.
const MOST_RINGS = 20;

const DRAWING = { station: StationDrawing, laptop: LaptopDrawing, tablet: TabletDrawing } as const;

export function RingSetup({ initial, plainAddress }: { initial: DeskData; plainAddress: string | null }) {
  const desk = useDesk(initial);
  const { data, message, setMessage, busy, act } = desk;
  const notes = useRingNotes(plainAddress);
  const [chosen, setChosen] = useState<string | null>(null);
  const [count, setCount] = useState(initial.tournament.ringCount);
  const answers = notes.answers ?? NO_ANSWERS;
  const ringCount = data.tournament.ringCount;
  const steps = buildSteps(ringCount, answers);

  // Opens once, where there is something left to do. It never moves by
  // itself after that.
  if (notes.loaded && chosen === null) setChosen(startStepId(data, notes.answers !== null));

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [chosen]);

  const at = Math.max(
    0,
    steps.findIndex((step) => step.id === chosen),
  );
  const step = steps[at];
  const go = (id: string) => {
    setMessage(null);
    setChosen(id);
  };
  const next = async () => {
    if (step.id === "count") {
      if (!Number.isInteger(count) || count < 1 || count > MOST_RINGS) return;
      if (count !== ringCount && !(await act({ action: "updateSettings", ringCount: count }))) return;
      setMessage(null);
    }
    // Pressing Next keeps the usual answer shown, so it is remembered.
    if (step.id === "kit") notes.saveAnswers(answers);
    const after = buildSteps(step.id === "count" ? count : ringCount, answers)[at + 1];
    if (after) setChosen(after.id);
  };

  const title =
    step.id === "count"
      ? "How many rings are there?"
      : step.id === "kit"
        ? "What is at each ring?"
        : step.id === "network"
          ? "Which Wi-Fi do the screens join?"
          : step.ring !== undefined
            ? `Ring ${step.ring}: ${partWords(kitFor(answers, step.ring), step.part, step.ring, notes.address.base).title}`
            : "Your rings";
  const state = step.ring !== undefined ? ringState(data, step.ring) : null;

  return (
    <DeskShell page="rings" crumb="Set up the rings" dayTitle={deskDayTitle(data)} eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader title="Set up the rings" description="A ring is one fighting area. Follow one step at a time. You can leave and come back." />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />

      {!notes.loaded || chosen === null ? (
        <LoadingState lines={5} />
      ) : (
        <>
          <div data-setup-progress>
            <p className="mb-1 text-base font-semibold">
              Step {at + 1} of {steps.length}
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-label="Steps done" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1}>
              <div className="h-full rounded-full bg-info" style={{ width: `${((at + 1) / steps.length) * 100}%` }} />
            </div>
          </div>

          <section className="flex min-w-0 flex-col gap-5 rounded-2xl border border-line bg-panel p-4 shadow-card sm:p-5" data-setup-step={step.id}>
            <h2 aria-live="polite" className="text-2xl font-bold">
              {title}
            </h2>

            {step.id === "count" && <CountStep count={count} onChange={setCount} />}
            {step.id === "kit" && <KitStep answers={answers} ringCount={ringCount} onChange={notes.saveAnswers} />}
            {step.id === "network" && <NetworkStep notes={notes} />}
            {step.ring !== undefined && <RingStep {...desk} ring={step.ring} part={step.part} kit={kitFor(answers, step.ring)} notes={notes} />}
            {step.id === "finish" && <FinishStep {...desk} onRing={(ring) => go(`ring-${ring}-plug`)} />}

            {step.ring !== undefined && state && <Live data={data} act={act} busy={busy} ring={step.ring} state={state} waiting={step.part !== "plug"} />}

            <div className="flex flex-wrap justify-between gap-3 border-t border-line pt-4">
              {at > 0 ? (
                <Button icon="back" className="min-h-14 px-6 text-lg" onClick={() => go(steps[at - 1].id)}>
                  Back
                </Button>
              ) : (
                <span />
              )}
              {step.id !== "finish" && (
                <Button variant="primary" className="min-h-14 px-10 text-lg" disabled={busy} onClick={() => void next()} data-setup-next>
                  Next
                </Button>
              )}
            </div>
          </section>

          {step.id !== "finish" && (
            <div className="flex flex-wrap gap-2">
              <Button variant="quiet" onClick={() => go("count")}>
                Start again from the first question
              </Button>
              <Button variant="quiet" onClick={() => go("finish")}>
                See which rings are ready
              </Button>
              <ButtonLink variant="quiet" href="/desk/rings">
                Leave: back to Rings and screens
              </ButtonLink>
            </div>
          )}
        </>
      )}
    </DeskShell>
  );
}

function CountStep({ count, onChange }: { count: number; onChange: (count: number) => void }) {
  return (
    <div>
      <label className="label" htmlFor="setupRings">
        Number of rings
      </label>
      <div className="flex items-center gap-3">
        <button type="button" className="btn min-h-14 min-w-14 text-3xl" aria-label="One ring fewer" disabled={count <= 1} onClick={() => onChange(count - 1)}>
          -
        </button>
        <input
          id="setupRings"
          className="field digits min-h-14 w-24 text-center text-3xl font-bold"
          type="number"
          inputMode="numeric"
          min={1}
          max={MOST_RINGS}
          value={Number.isNaN(count) ? "" : count}
          onChange={(event) => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))}
        />
        <button type="button" className="btn min-h-14 min-w-14 text-3xl" aria-label="One ring more" disabled={count >= MOST_RINGS} onClick={() => onChange(count + 1)}>
          +
        </button>
      </div>
      <p className="hint mt-2">
        How many matches can be fought at the same time. Each ring needs one screen at its table to tap in the scores. Up to {MOST_RINGS}.
      </p>
    </div>
  );
}

function KitStep({ answers, ringCount, onChange }: { answers: KitAnswers; ringCount: number; onChange: (answers: KitAnswers) => void }) {
  const rings = Array.from({ length: ringCount }, (_, index) => index + 1);
  const setRing = (ring: number, value: Kit | "") => {
    const different = { ...answers.different };
    if (value) different[ring] = value;
    else delete different[ring];
    onChange({ ...answers, different });
  };
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">What is at each ring</legend>
        {KITS.map((kit) => (
          <label key={kit.id} className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border p-3 ${answers.all === kit.id ? "border-info bg-raised" : "border-line"}`}>
            <input type="radio" name="kit" className="h-6 w-6 shrink-0" checked={answers.all === kit.id} onChange={() => onChange({ ...answers, all: kit.id })} />
            <span>
              <span className="block text-lg font-semibold">{kit.name}</span>
              <span className="block text-base text-soft">{kit.what}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {ringCount > 1 && (
        <Disclosure title={ringCount === 2 ? "Ring 2 is different" : "One of the rings is different"} open={Object.keys(answers.different).length > 0}>
          {rings.map((ring) => (
            <div key={ring}>
              <label className="label" htmlFor={`kit-${ring}`}>
                Ring {ring}
              </label>
              <select id={`kit-${ring}`} className="field max-w-md" value={answers.different[ring] ?? ""} onChange={(event) => setRing(ring, event.target.value as Kit | "")}>
                <option value="">Same as chosen above</option>
                {KITS.map((kit) => (
                  <option key={kit.id} value={kit.id}>
                    {kit.name}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </Disclosure>
      )}
    </>
  );
}

// What should be there, and what to do when it is not.
function SeeAndTrouble({ see, trouble }: { see: string; trouble: string[] }) {
  return (
    <>
      <p className="rounded-xl border border-line bg-raised p-3 text-lg">
        <strong>You should see: </strong>
        {see}
      </p>
      <Disclosure title="It does not look like that">
        <ul className="list-disc space-y-2 pl-5">
          {trouble.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Disclosure>
    </>
  );
}

function Lines({ lines }: { lines: string[] }) {
  return (
    <ol className="list-decimal space-y-3 pl-7 text-lg">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ol>
  );
}

function NetworkStep({ notes }: { notes: RingNotes }) {
  return (
    <>
      <ServerDrawing />
      <p className="text-lg">
        Every ring screen joins the same Wi-Fi as the server (the computer running this): the scoring Wi-Fi. It needs no internet. Do not use a
        guest Wi-Fi for spectators.
      </p>
      <div>
        <label className="label" htmlFor="scoringWifi">
          The Wi-Fi&apos;s name (optional, printed on the ring cards)
        </label>
        <input id="scoringWifi" className="field max-w-md" value={notes.wifi} maxLength={32} autoComplete="off" onChange={(event) => notes.saveWifi(event.target.value)} />
      </div>
      <StartAddress notes={notes} />
      <Lines
        lines={[
          "Check it now with any phone: join that Wi-Fi.",
          "Open the address above on the phone, or scan the square code if there is one.",
          "Close the page again. Nothing else to do on the phone.",
        ]}
      />
      <SeeAndTrouble
        see="A page on the phone that says Enter the event code."
        trouble={[
          "The phone dropped back to mobile data: turn mobile data off, or choose to stay connected when it asks.",
          "The page does not open: check the server is on and the phone is on the same Wi-Fi, not the guest one.",
          "An address ending in .local does not open on some phones: use the numbers shown on the server's own screen.",
        ]}
      />
    </>
  );
}

function Live({ data, act, busy, ring, state, waiting }: Pick<DeskSection, "data" | "act" | "busy"> & { ring: number; state: ReturnType<typeof ringState>; waiting: boolean }) {
  if (state === "joined") {
    return (
      <p className="notice notice-good text-xl font-bold" role="status" data-ring-joined={ring}>
        Ring {ring} has joined
      </p>
    );
  }
  if (state === "clash") {
    const screens = data.devices.filter((device) => device.role === "ring" && (device.ringNumbers.includes(ring) || device.ringNumber === ring));
    return (
      <div className="notice notice-warn flex flex-col gap-2" role="alert" data-ring-clash={ring}>
        <p className="font-bold">Two screens are set as ring {ring}</p>
        <p>
          Scores from both would count. Keep one. On the other, tap Change ring. If one is old, or was a practice window on this computer,
          remove it here.
        </p>
        <ul className="flex flex-col gap-2">
          {screens.map((device) => (
            <li key={device.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 basis-40 break-words">{device.label}</span>
              <Badge tone={device.connected ? "good" : "warn"}>{device.connected ? "Connected" : "Not connected"}</Badge>
              <Button
                small
                variant="danger"
                disabled={busy}
                onClick={() => act({ action: "removeDevice", deviceId: device.id }, { confirm: `Remove ${device.label}? It will have to enter the event code again before it can score.` })}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (!waiting) return null;
  return (
    <p className="notice notice-info" role="status" data-ring-waiting-for={ring}>
      {state === "away" ? `Ring ${ring} joined, but its screen is not connected now. Check its power and Wi-Fi.` : `Waiting for ring ${ring} to join... You can carry on meanwhile.`}
    </p>
  );
}

function RingStep({ data, act, busy, ring, part, kit, notes }: DeskSection & { ring: number; part: Part; kit: Kit; notes: RingNotes }) {
  // A practice match: the rehearsal, which leaves no result and is never
  // public. Only before any division has started.
  const rehearsal = data.rehearsal.division;
  const canPractise = rehearsal !== null || data.divisions.every((division) => division.progress === "Not started");
  const words = partWords(kit, part, ring, notes.address.base, canPractise);
  const Drawing = DRAWING[kit];
  const match = rehearsal?.rings.find((item) => item.number === ring);
  return (
    <>
      {part === "plug" && <Drawing />}
      {part === "plug" && kit === "station" && (
        <GuideLink className="self-start" page="setup/0-easy-install.md" anchor="a-ring-station-raspberry-pi">
          How to write the SD card
        </GuideLink>
      )}
      {part === "open" && kit !== "station" && <StartAddress notes={notes} />}
      {part === "code" && (
        <p className="digits break-all rounded-xl border-2 border-line p-4 text-center text-5xl font-black tracking-widest sm:text-7xl" data-setup-code>
          {data.tournament.eventCode}
        </p>
      )}
      {part === "test" && canPractise && (
        <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
          {rehearsal === null ? (
            <>
              <p className="text-lg">First make a practice match. It puts one on every ring, with made-up fighters. The public never sees it.</p>
              <Button variant="primary" className="min-h-14 self-start px-6 text-lg" disabled={busy} onClick={() => act({ action: "makeRehearsal" })} data-make-rehearsal>
                Make a practice match
              </Button>
            </>
          ) : (
            <p className="text-lg">
              {match === undefined
                ? `There is no practice match on ring ${ring}. Remove the practice matches at the end, then make them again.`
                : match.status === "finished"
                  ? `The practice match on ring ${ring} is done.`
                  : `The practice match is on ring ${ring}: ${match.red} against ${match.blue}. Nothing you tap here is real, and you can remove it all at the end.`}
            </p>
          )}
        </div>
      )}
      <Lines lines={words.lines} />
      <SeeAndTrouble see={words.see} trouble={words.trouble} />
    </>
  );
}

function FinishStep({ data, act, busy, onRing }: DeskSection & { onRing: (ring: number) => void }) {
  const rings = data.rings.map((ring) => ({ number: ring.number, missing: missingWords(ringState(data, ring.number)) }));
  const left = rings.filter((ring) => ring.missing).length;
  // The empty division a new event starts with is not one of the organiser's.
  const hasDivisions = data.divisions.some((division) => !division.placeholder);
  return (
    <>
      <p className="text-lg">
        {left === 0 ? "Every ring has its screen. The rings are ready." : `${left === 1 ? "One ring is" : `${left} rings are`} not ready yet. Tap Set up beside a ring.`}
      </p>
      <ul className="flex flex-col gap-2" data-setup-rings>
        {rings.map((ring) => (
          <li key={ring.number} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3" data-setup-ring={ring.number} data-ready={ring.missing ? "no" : "yes"}>
            <span className="text-xl font-bold">Ring {ring.number}</span>
            <span className="min-w-0 flex-1 basis-40">
              <Badge tone={ring.missing ? "warn" : "good"} icon={ring.missing ? undefined : "check"}>
                {ring.missing ?? "Ready"}
              </Badge>
            </span>
            <Button onClick={() => onRing(ring.number)}>{ring.missing ? "Set up" : "Show the steps"}</Button>
          </li>
        ))}
      </ul>
      {data.rehearsal.division && (
        <div className="notice notice-info flex flex-col items-start gap-2">
          <p>The practice matches are still there. Remove them once every ring is tested.</p>
          <Button disabled={busy} onClick={() => act({ action: "removeRehearsal" }, { confirm: removeRehearsalConfirm(data.rehearsal.division?.onNow ?? []) })} data-remove-rehearsal>
            Remove the practice matches
          </Button>
        </div>
      )}
      <div>
        <h3 className="mb-2 text-xl font-bold">What is next</h3>
        <div className="flex flex-wrap gap-3">
          {!hasDivisions && (
            <ButtonLink variant={left === 0 ? "primary" : "secondary"} className="min-h-14 px-6 text-lg" href="/desk/divisions/new">
              Add a division
            </ButtonLink>
          )}
          <ButtonLink variant={hasDivisions && left === 0 ? "primary" : "secondary"} className="min-h-14 px-6 text-lg" href="/desk">
            Open Today
          </ButtonLink>
          <ButtonLink icon="print" className="min-h-14 px-6 text-lg" href="/desk/rings/setup?print=1">
            Print a card for each ring
          </ButtonLink>
        </div>
        <p className="hint mt-2">{hasDivisions ? "Today shows the next step for your event." : "A division is one competition, such as open longsword."}</p>
      </div>
    </>
  );
}
