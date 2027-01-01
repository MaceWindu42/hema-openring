"use client";

// The "Next step" guide on Today: the one next thing to do as a big card
// with one button that opens the right page, the few steps after it, and
// every step of the event folded away with where it stands. The steps are worked out in
// src/lib/guide.ts.
import { comingUp, GUIDE_STAGES, guideDayLines, guideSteps, nextGuideStep, optionalLeft, removeRehearsalConfirm, type GuideStep } from "@/lib/guide";
import { Icon } from "../ui/icons";
import { Badge, Button, ButtonLink, Card, ProgressBar } from "../ui/parts";
import type { DeskSection } from "./use-desk";

// "dayId" is the day whose door and division steps to show: the running
// day unless the page shows another.
export function NextStep({ data, act, busy, dayId = data.days.currentId }: DeskSection & { dayId?: string }) {
  const steps = guideSteps(data, dayId);
  const dayLines = guideDayLines(data, dayId);
  const day = data.days.list.length > 1 ? data.days.list.find((item) => item.id === dayId) : undefined;
  const next = nextGuideStep(steps);
  const later = optionalLeft(steps);
  const after = comingUp(steps, next);
  const done = steps.filter((step) => step.state !== "todo").length;
  const change = (step: GuideStep, what: "tick" | "skip" | "undo") => act({ action: "guide", step: step.id, change: what });
  const removeRehearsal = (step: GuideStep) => act({ action: "removeRehearsal" }, { confirm: removeRehearsalConfirm(step.rehearsal?.onNow ?? []) });
  const makeFirst = next?.rehearsal?.canMake === true && !next.blocked;
  return (
    <div className="flex flex-col gap-3" data-guide>
      {next ? (
        <Card tone="accent" data-next-step-card={next.id}>
          <p className="text-sm font-semibold uppercase tracking-[0.08em] text-accent">
            Next step{day && (next.stage === "door" || next.stage === "divisions") ? `, ${day.name}` : ""}
            {next.division ? `: ${next.division.name}` : ""}
          </p>
          <h2 className="mt-1 break-words text-2xl font-bold sm:text-3xl">{next.label}</h2>
          <p className="mt-2 text-lg">{next.todo}</p>
          <p className="mt-1 text-base text-soft">Now: {next.detail}.</p>
          {next.blocked && (
            <p className="notice notice-warn mt-3" data-guide-blocked>
              <span className="font-semibold">Not yet: </span>
              {next.blocked.reason}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {makeFirst && (
              <Button variant="primary" disabled={busy} className="min-h-14 px-6 text-lg" onClick={() => act({ action: "makeRehearsal" })} data-make-rehearsal>
                Make a rehearsal division
              </Button>
            )}
            <ButtonLink variant={makeFirst ? "secondary" : "primary"} href={next.blocked?.href ?? next.href} className={makeFirst ? "" : "min-h-14 px-6 text-lg"}>
              {next.blocked?.action ?? next.action}
            </ButtonLink>
            {next.rehearsal?.division && (
              <Button variant="danger" disabled={busy} onClick={() => removeRehearsal(next)} data-remove-rehearsal>
                Remove the rehearsal
              </Button>
            )}
            {next.blocked && <ButtonLink href={next.href}>{next.action}</ButtonLink>}
            {next.tick && (
              <Button disabled={busy} onClick={() => change(next, "tick")}>
                {next.tick}
              </Button>
            )}
            {next.optional && (
              <Button variant="quiet" disabled={busy} onClick={() => change(next, "skip")}>
                Skip this
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <Card tone="good" title="Every step is done" description="The event has run from start to finish. Keep the backup copy somewhere safe." data-next-step-card="none" />
      )}
      {after.length > 0 && (
        <div className="rounded-2xl border border-line bg-panel px-4 py-3" data-coming-up>
          <h3 className="text-base font-semibold text-soft">After that</h3>
          <ol className="mt-1 flex flex-col">
            {after.map((step) => (
              <li key={step.id}>
                <a className="flex min-h-12 items-center gap-2 break-words hover:underline" href={step.href}>
                  <Icon name="start" className="h-4 w-4 shrink-0 text-faint" />
                  <span className="min-w-0">
                    {step.label}
                    {step.division ? `: ${step.division.name}` : ""}
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}
      {later.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-soft" data-optional-left>
          <span>Optional setup left:</span>
          {later.map((step, index) => (
            <span key={step.id} className="inline-flex items-center gap-1">
              <a className="inline-flex min-h-12 items-center underline hover:text-white" href={step.href}>
                {step.label}
              </a>
              <Button small variant="quiet" disabled={busy} onClick={() => change(step, "skip")} aria-label={`Skip ${step.label}`}>
                Skip
              </Button>
              {index < later.length - 1 && <span aria-hidden="true">,</span>}
            </span>
          ))}
        </p>
      )}
      {dayLines.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-2xl border border-line bg-panel px-4 py-3 text-base" aria-label="The other days" data-guide-days>
          {dayLines.map((line) => (
            <li key={line.dayId}>{line.text}</li>
          ))}
        </ul>
      )}
      <details className="group rounded-2xl border border-line bg-panel" data-guide-steps>
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-2 text-base font-semibold">
          <span>
            Every step: {done} of {steps.length} done or skipped
          </span>
          <span className="text-xl text-soft transition-transform group-open:rotate-45" aria-hidden="true">
            +
          </span>
        </summary>
        <div className="flex flex-col gap-5 px-4 pb-4">
          <ProgressBar done={done} total={steps.length} label="Steps done" />
          {GUIDE_STAGES.map((stage) => {
            const own = steps.filter((step) => step.stage === stage.id);
            if (own.length === 0) {
              return stage.id === "divisions" ? (
                <section key={stage.id}>
                  <h3 className="text-lg font-bold">{stage.label}</h3>
                  <p className="text-base text-soft">Each division&apos;s steps appear here once it has people entered.</p>
                </section>
              ) : null;
            }
            const groups = stage.id === "divisions" ? [...new Map(own.map((step) => [step.division?.id ?? "", step.division?.name ?? ""])).entries()] : [["", ""] as const];
            return (
              <section key={stage.id} data-guide-stage={stage.id}>
                <h3 className="text-lg font-bold">
                  {stage.label}
                  {day && (stage.id === "door" || stage.id === "divisions") ? `: ${day.name}` : ""}
                </h3>
                {groups.map(([id, name]) => (
                  <div key={id} className="mt-2">
                    {name && <p className="text-base font-semibold text-soft">{name}</p>}
                    <ol className="mt-1 grid gap-2 md:grid-cols-2">
                      {own
                        .filter((step) => (step.division?.id ?? "") === id)
                        .map((step) => (
                          <StepRow key={step.id} step={step} current={step.id === next?.id} busy={busy} onUndo={() => change(step, "undo")} onRemoveRehearsal={() => removeRehearsal(step)} />
                        ))}
                    </ol>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </details>
    </div>
  );
}

function StepRow({ step, current, busy, onUndo, onRemoveRehearsal }: { step: GuideStep; current: boolean; busy: boolean; onUndo: () => void; onRemoveRehearsal: () => void }) {
  const done = step.state === "done";
  return (
    <li className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 ${current ? "border-accent" : "border-line"}`} data-step={step.id} data-state={step.state}>
      <span
        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-good text-black" : step.state === "skipped" ? "border border-line text-faint" : "border border-line text-soft"}`}
        aria-hidden="true"
      >
        {done ? <Icon name="check" className="h-4 w-4" /> : step.state === "skipped" ? "-" : ""}
      </span>
      <a href={step.href} className="flex min-h-12 min-w-0 flex-1 basis-40 flex-col justify-center hover:underline">
        <span className="font-semibold">{step.label}</span>
        <span className="text-sm text-soft">{step.detail}</span>
      </a>
      {current && <Badge tone="accent">Next</Badge>}
      {step.blocked && !current && <Badge tone="warn">Waiting</Badge>}
      {step.state === "skipped" && <Badge>Skipped</Badge>}
      {step.ticked && <Badge tone="good">Ticked</Badge>}
      {(step.state === "skipped" || step.ticked) && (
        <Button small variant="quiet" disabled={busy} onClick={onUndo}>
          Undo
        </Button>
      )}
      {step.rehearsal?.division && !current && (
        <Button small variant="danger" disabled={busy} onClick={onRemoveRehearsal}>
          Remove the rehearsal
        </Button>
      )}
    </li>
  );
}
