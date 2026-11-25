"use client";

// Today: the desk's home page. Every ring at a glance, what needs attention
// now, how far getting ready has got (for a first event), each division's
// progress and what happened lately.
import { useEffect, useState } from "react";
import { deskAlerts, deskBadges, readySteps, type Alert } from "@/lib/desk-today";
import { useServerHealth } from "@/lib/client/server-health";
import { clockTime } from "@/lib/queue";
import type { DeskData } from "@/lib/server/desk";
import { Icon } from "../ui/icons";
import { Badge, Button, ButtonLink, Card, EmptyState, PageHeader, ProgressBar, StatTile, type Tone } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { TryIt } from "./TryIt";
import { DeskNotice, useDesk } from "./use-desk";

const HIDE_READY = "openring-desk-hide-getting-ready";

export function TodayPage({ initial }: { initial: DeskData }) {
  const { data, message, setMessage, busy, act, passGear } = useDesk(initial);
  const storage = useServerHealth();
  const alerts = deskAlerts(data);
  const steps = readySteps(data);
  const stepsDone = steps.filter((step) => step.done).length;
  const [readyHidden, setReadyHidden] = useState(false);
  useEffect(() => {
    try {
      // Remembered on this computer only. Reading it needs the browser.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReadyHidden(window.localStorage.getItem(HIDE_READY) === "1");
    } catch {
      // Not being able to remember only means the list shows again.
    }
  }, []);
  const hideReady = () => {
    setReadyHidden(true);
    try {
      window.localStorage.setItem(HIDE_READY, "1");
    } catch {
      // See above.
    }
  };

  // People, not entries: someone in two divisions checks in once.
  const entered = data.fighters.filter((fighter) => fighter.divisions.length > 0).length;
  const checkedIn = data.fighters.filter((fighter) => fighter.divisions.length > 0 && fighter.checkedIn).length;
  const gearToCheck = data.divisions.reduce((sum, division) => sum + (division.checkIn.checkedIn - division.checkIn.gearPassed), 0);
  const running = data.rings.filter((ring) => ring.status.onNow !== null).length;
  const waiting = data.rings.reduce((sum, ring) => sum + ring.status.waiting, 0);
  const connected = data.rings.filter((ring) => ring.status.connectedScreens > 0).length;

  return (
    <DeskShell page="today" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Today"
        description={`${data.tournament.name}: every ring at a glance, and what needs you now.`}
        actions={
          <>
            <ButtonLink href="/desk/check-in">Check-in</ButtonLink>
            <ButtonLink variant="primary" href="/desk/matches">
              Matches
            </ButtonLink>
          </>
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />

      {storage === "slow" && (
        <p className="notice border-line text-soft" role="status" data-slow-storage>
          This server&apos;s storage is slow (probably a USB stick), so screens may update less often. An SSD helps for big events. See
          &quot;About running from a stick&quot; in the easy install guide (docs/setup/0-easy-install.md).
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Rings running" value={`${running} of ${data.tournament.ringCount}`} hint={`${connected} with a screen connected`} icon="rings" href="/desk/rings" />
        <StatTile label="Matches waiting" value={waiting} hint={waiting === 0 ? "Nothing listed yet" : "Across every ring"} icon="matches" href="/desk/matches" />
        <StatTile label="Checked in" value={`${checkedIn} of ${entered}`} hint={entered === 0 ? "Nobody entered yet" : entered - checkedIn > 0 ? `${entered - checkedIn} still to come` : "Everyone is here"} icon="checkIn" href="/desk/check-in" />
        <StatTile
          label="Gear to check"
          value={gearToCheck}
          hint={data.gearHolds.length > 0 ? `Including ${data.gearHolds.length} sent back from a ring` : "Of people checked in"}
          icon="alert"
          tone={data.gearHolds.length > 0 ? "warn" : undefined}
          href="/desk/check-in?show=gearToCheck"
        />
      </div>

      {alerts.length > 0 && (
        <Card title="Needs attention" description="Each one links to the page that deals with it." tone={alerts.some((alert) => alert.tone === "warn") ? "warn" : undefined} data-alerts>
          <ul className="flex flex-col gap-2">
            {alerts.map((alert) => (
              <AlertRow key={alert.text} alert={alert} busy={busy} onPass={passGear} />
            ))}
          </ul>
        </Card>
      )}

      {stepsDone < steps.length && !readyHidden && (
        <Card
          title="Getting ready"
          description={`${stepsDone} of ${steps.length} done. Each step opens its page.`}
          actions={
            <Button small variant="quiet" onClick={hideReady}>
              Hide this list
            </Button>
          }
          data-getting-ready
        >
          <ProgressBar done={stepsDone} total={steps.length} label="Getting ready" />
          <ol className="mt-3 grid gap-2 sm:grid-cols-2">
            {steps.map((step, index) => (
              <li key={step.id}>
                <a href={step.href} className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3 py-2 hover:border-soft" data-step={step.id} data-done={step.done}>
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${step.done ? "bg-good text-black" : "border border-line text-soft"}`}
                    aria-hidden="true"
                  >
                    {step.done ? <Icon name="checkIn" className="h-4 w-4" /> : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{step.label}</span>
                    <span className="block text-sm text-soft">
                      {step.done ? "Done. " : ""}
                      {step.detail}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card title="Rings now" description="Tap a ring for its matches." actions={<ButtonLink small href="/desk/rings">Screens</ButtonLink>}>
            <RingGrid data={data} />
          </Card>
          <Card title="Divisions" description="How far each division has got." actions={<ButtonLink small href="/desk/divisions">All divisions</ButtonLink>}>
            <DivisionProgress data={data} />
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {data.demoLoaded && <TryIt data={data} act={act} busy={busy} />}
          <Card title="Recent activity" description="What happened lately, newest first.">
            {data.activity.length === 0 ? (
              <EmptyState title="Nothing yet">Results, check-ins and gear checks appear here as they happen.</EmptyState>
            ) : (
              <ol className="flex flex-col" data-activity>
                {data.activity.map((item, index) => (
                  <li key={`${item.at}-${index}`} className="relative flex gap-3 pb-3 last:pb-0">
                    <span className="flex flex-col items-center" aria-hidden="true">
                      <span
                        className={`mt-1.5 h-3 w-3 rounded-full ${
                          item.kind === "gearProblem" ? "bg-warn" : item.kind === "result" ? "bg-accent" : item.kind === "call" ? "bg-warn" : "bg-good"
                        }`}
                      />
                      {index < data.activity.length - 1 && <span className="mt-1 w-px flex-1 bg-line" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base">{item.text}</span>
                      <span className="digits block text-sm text-soft">{clockTime(item.at)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          {!data.demoLoaded && data.fighters.length === 0 && <TryIt data={data} act={act} busy={busy} />}
        </div>
      </div>
    </DeskShell>
  );
}

function AlertRow({ alert, busy, onPass }: { alert: Alert; busy: boolean; onPass: (personId: string, divisionId: string) => void }) {
  const tone: Tone = alert.tone === "warn" ? "warn" : alert.tone === "accent" ? "accent" : "neutral";
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line p-3" data-alert={alert.tone}>
      <Badge tone={tone}>{alert.tone === "warn" ? "Needs you" : alert.tone === "accent" ? "Now" : "Note"}</Badge>
      <p className="min-w-0 flex-1 basis-60 break-words">{alert.text}</p>
      <div className="flex flex-wrap gap-2">
        {alert.gearHold && (
          <Button small variant="primary" disabled={busy} onClick={() => alert.gearHold && onPass(alert.gearHold.personId, alert.gearHold.divisionId)}>
            Gear passed
          </Button>
        )}
        <ButtonLink small href={alert.href}>
          Open
        </ButtonLink>
      </div>
    </li>
  );
}

// Every ring as a small tile: its screen, the match on now or next, and how
// many are waiting. Works for one ring or twenty.
export function RingGrid({ data, links = "matches" }: { data: DeskData; links?: "matches" | "screens" }) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3" data-ring-grid>
      {data.rings.map((ring) => {
        const status = ring.status;
        const screen: { tone: Tone; text: string } =
          status.screens === 0
            ? { tone: "neutral", text: "No screen" }
            : status.connectedScreens === 0
              ? { tone: "warn", text: "Not connected" }
              : { tone: "good", text: "Connected" };
        return (
          <li key={ring.number} data-ring-status={ring.number}>
            <a href={links === "matches" ? `/desk/matches?ring=${ring.number}` : `/desk/rings#ring-${ring.number}`} className="flex min-h-12 flex-col gap-1 rounded-xl border border-line p-3 hover:border-soft">
              <span className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold">Ring {ring.number}</span>
                <Badge tone={screen.tone}>{screen.text}</Badge>
              </span>
              <span className="line-clamp-2 text-base">
                {status.onNow ? (
                  <>
                    <span className="font-semibold text-accent">On now: </span>
                    {status.onNow}
                  </>
                ) : status.next ? (
                  <>
                    <span className="text-soft">Next: </span>
                    {status.next}
                  </>
                ) : status.waiting > 0 ? (
                  <span className="text-warn">Waiting for a fighter</span>
                ) : (
                  <span className="text-soft">Nothing waiting</span>
                )}
              </span>
              <span className="text-sm text-soft">{status.waiting === 1 ? "1 waiting" : `${status.waiting} waiting`}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

// Each division with its status and a bar for its matches.
function DivisionProgress({ data }: { data: DeskData }) {
  if (data.divisions.length === 0) return <EmptyState title="No divisions yet" action={<ButtonLink href="/desk/divisions">Add a division</ButtonLink>} />;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {data.divisions.map((division) => (
        <li key={division.id} className="py-3 first:pt-0 last:pb-0">
          <a href={`/desk/division/${division.id}`} className="block min-h-12 rounded-lg hover:bg-raised/40">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{division.name}</span>
              <Badge tone={divisionTone(division.progress)}>{division.progress}</Badge>
            </span>
            <span className="mt-1 block text-sm text-soft">
              {division.format}. Entered {division.checkIn.entered}, checked in {division.checkIn.checkedIn}, gear passed {division.checkIn.gearPassed}.
            </span>
            {division.stageMatches > 0 && (
              <span className="mt-2 block">
                <ProgressBar done={division.stageFinished} total={division.stageMatches} label={`${division.name} matches finished`} />
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function divisionTone(progress: string): Tone {
  return progress === "Final" ? "good" : progress === "Not started" ? "neutral" : "accent";
}
