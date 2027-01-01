"use client";

// Today: the desk's home page. Every ring at a glance, what needs attention
// now, how far getting ready has got (for a first event), each division's
// progress and what happened lately. While there is nothing to count yet it
// shows little more than the next step. A check-in helper sees it read-only:
// no buttons that change things (the server refuses them too) and no links
// to pages they cannot open.
import { deskAlerts, deskBadges, type Alert } from "@/lib/desk-today";
import { useServerHealth } from "@/lib/client/server-health";
import { clockText } from "@/lib/event-days";
import { guideSteps } from "@/lib/guide";
import { clockTime } from "@/lib/queue";
import type { DeskData } from "@/lib/server/desk";
import { gearChecksText } from "@/lib/check-in-filter";
import { helperMayOpen } from "@/lib/staff-roles";
import { Badge, Button, ButtonLink, Card, EmptyState, GuideLink, PageHeader, ProgressBar, StatTile, type Tone } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { DayPicker, RunningDay, useShownDay } from "./days";
import { deskDayTitle } from "./days";
import { NextStep } from "./NextStep";
import { ShowMore, usePaged } from "../ui/paging";
import { RingGrid } from "./RingTile";
import { TryIt } from "./TryIt";
import { DeskNotice, useDesk } from "./use-desk";

export function TodayPage({ initial, day }: { initial: DeskData; day?: string }) {
  const { data, message, setMessage, busy, act, passGear } = useDesk(initial);
  const storage = useServerHealth();
  const alerts = deskAlerts(data);
  const multi = data.days.list.length > 1;
  const [dayId, setDay] = useShownDay(data.days.list, data.days.currentId, day);
  const shownDay = data.days.list.find((item) => item.id === dayId);
  // The divisions fought on the day shown: every one on a one-day event.
  const divisions = multi ? data.divisions.filter((division) => division.dayId === dayId || division.bracketDayId === dayId) : data.divisions;
  // People, not entries: someone in two divisions checks in once a day.
  const fighting = data.fighters.filter((fighter) => fighter.divisions.length > 0 && (!multi || fighter.dayIds.includes(dayId)));
  const entered = fighting.length;
  const checkedIn = fighting.filter((fighter) => (multi ? fighter.checkedInDays.includes(dayId) : fighter.checkedIn)).length;
  const onDay = (division: DeskData["divisions"][number]) => (multi ? (division.checkInDays[dayId] ?? division.checkIn) : division.checkIn);
  const gearToCheck = divisions.reduce((sum, division) => sum + (onDay(division).checkedIn - onDay(division).gearPassed), 0);
  const dayLink = multi ? `&day=${dayId}` : "";
  const running = data.rings.filter((ring) => ring.status.onNow !== null).length;
  const waiting = data.rings.reduce((sum, ring) => sum + ring.status.waiting, 0);
  const connected = data.rings.filter((ring) => ring.status.connectedScreens > 0).length;
  // Once real people are entered, the made-up tournament shrinks to a line.
  const realEvent = data.fighters.some((fighter) => !fighter.isDemo) || data.divisions.some((division) => !division.isDemo && division.checkIn.entered > 0);
  const activity = usePaged(data.activity, 5);
  const helper = data.helper === true;
  // A link a check-in helper cannot follow is left out for them.
  const linkFor = (href: string) => (helper && !helperMayOpen(href) ? undefined : href);
  // A new event: nobody entered, no match, no screen. Rings, tiles and lists
  // would all read nought, so only the way forward is shown.
  const quiet =
    !helper && data.fighters.every((fighter) => fighter.divisions.length === 0) && running === 0 && waiting === 0 && connected === 0 && data.gearHolds.length === 0 && data.divisions.every((division) => !division.run.started);
  const steps = quiet ? guideSteps(data, dayId) : [];
  const stepsDone = steps.filter((step) => step.state !== "todo").length;

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="today" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)} helper={helper}>
      <PageHeader
        title="Today"
        description={
          helper
            ? `${data.tournament.name}: every ring at a glance. Check-in helpers can look here but not change anything.`
            : quiet
              ? `${data.tournament.name} is not ready yet: ${stepsDone} of ${steps.length} steps done. Do the next one below.`
              : `${data.tournament.name}: every ring at a glance, and what needs you now.`
        }
        actions={
          quiet ? undefined : <>
            <ButtonLink href="/desk/check-in">Check-in</ButtonLink>
            {!helper && <ButtonLink href="/desk/matches">Matches</ButtonLink>}
          </>
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />

      {storage === "slow" && (
        <div className="notice flex flex-wrap items-center gap-x-4 gap-y-2 border-line text-soft" role="status" data-slow-storage>
          <p className="min-w-0 flex-1 basis-72">
            This server&apos;s storage is slow to save, so screens may update less often. That is usual for a USB stick or an old hard disk: an SSD helps for big events.
          </p>
          <GuideLink page="setup/0-easy-install.md" anchor="two-ways-to-use-the-stick">
            Running from a USB stick
          </GuideLink>
        </div>
      )}

      <DayPicker days={data.days.list} value={dayId} currentId={data.days.currentId} onChange={setDay} label="Which day to show" />

      {!helper && <NextStep data={data} act={act} busy={busy} dayId={dayId} />}

      {!quiet && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Rings on" value={`${running} of ${data.tournament.ringCount}`} hint={`${connected} with a screen`} icon="rings" href={linkFor("/desk/rings")} />
        <StatTile label="Waiting" value={waiting} hint={waiting === 0 ? "No matches listed" : "Matches, all rings"} icon="matches" href={linkFor("/desk/matches")} />
        <StatTile
          label={multi ? `Checked in, ${shownDay?.name ?? ""}` : "Checked in"}
          value={`${checkedIn} of ${entered}`}
          hint={entered === 0 ? "Nobody entered" : entered - checkedIn > 0 ? `${entered - checkedIn} to come` : "Everyone is here"}
          icon="checkIn"
          href={multi ? `/desk/check-in?day=${dayId}` : "/desk/check-in"}
        />
        <StatTile
          label="Gear to check"
          value={gearToCheck}
          hint={data.gearHolds.length > 0 ? `${data.gearHolds.length} sent back from a ring` : gearToCheck === 0 ? gearChecksText(0) : "Of those checked in"}
          icon="alert"
          tone={data.gearHolds.length > 0 ? "warn" : undefined}
          href={`/desk/check-in?show=gearToCheck${dayLink}`}
        />
      </div>}

      {!quiet && <p className="flex flex-wrap items-center gap-x-2 text-base text-soft" data-help-links>
        <span>Showing someone new how it works?</span>
        <ButtonLink small variant="quiet" href="/desk/help">
          How a tournament runs
        </ButtonLink>
        <ButtonLink small variant="quiet" href="/desk/help/cards">
          Print the role cards
        </ButtonLink>
      </p>}

      {alerts.length > 0 && (
        <Card title="Needs attention" description={helper ? "What needs someone now. Tell an organiser about anything that is not check-in or gear." : "Each one links to the page that deals with it."} tone={alerts.some((alert) => alert.tone === "warn") ? "warn" : undefined} data-alerts>
          <ul className="flex flex-col gap-2">
            {alerts.map((alert) => (
              <AlertRow key={alert.text} alert={alert} busy={busy} onPass={passGear} href={linkFor(alert.href)} />
            ))}
          </ul>
        </Card>
      )}

      {multi && !helper && (
        <div id="running-day" className="scroll-mt-24">
          <RunningDay data={data} act={act} busy={busy} />
        </div>
      )}

      {quiet && !data.demoLoaded && data.fighters.length === 0 && <TryIt data={data} act={act} busy={busy} />}

      {!quiet && <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card
            title="Rings now"
            description={[multi && dayId !== data.days.currentId ? "What the rings are doing now, on the running day." : helper ? "What each ring is doing now." : "", helper ? "" : "Tap a ring for its matches."].filter(Boolean).join(" ")}
            actions={helper ? undefined : <ButtonLink small href="/desk/rings">Screens</ButtonLink>}
          >
            <RingGrid data={data} linked={!helper} />
          </Card>
          <Card
            title={multi ? `Divisions on ${shownDay?.name ?? "this day"}` : "Divisions"}
            description="How far each division has got."
            actions={helper ? undefined : <ButtonLink small href="/desk/divisions">All divisions</ButtonLink>}
          >
            <DivisionProgress data={data} divisions={divisions} dayId={multi ? dayId : null} linked={!helper} />
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {data.demoLoaded && !helper && <TryIt data={data} act={act} busy={busy} place={realEvent ? "line" : "today"} />}
          <Card title="Recent activity" description="What happened lately, newest first.">
            {data.activity.length === 0 ? (
              <EmptyState title="Nothing yet">Results, check-ins and gear checks appear here as they happen.</EmptyState>
            ) : (
              <>
              <ol className="flex flex-col" data-activity>
                {activity.shown.map((item, index) => (
                  <li key={`${item.at}-${index}`} className="relative flex gap-3 pb-3 last:pb-0">
                    <span className="flex flex-col items-center" aria-hidden="true">
                      <span
                        className={`mt-1.5 h-3 w-3 rounded-full ${
                          item.kind === "gearProblem" || item.kind === "call" || item.kind === "restWaived" ? "bg-warn" : item.kind === "result" ? "bg-info" : "bg-good"
                        }`}
                      />
                      {index < activity.shown.length - 1 && <span className="mt-1 w-px flex-1 bg-line" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base">{item.text}</span>
                      <span className="digits block text-sm text-soft">{clockTime(item.at)}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <div className="mt-3">
                <ShowMore {...activity.more} />
              </div>
              </>
            )}
          </Card>
          {!data.demoLoaded && !helper && data.fighters.length === 0 && <TryIt data={data} act={act} busy={busy} />}
        </div>
      </div>}
    </DeskShell>
  );
}

// "href" is the alert's own link, or undefined when it goes to a page the
// person signed in cannot open. Passing gear is check-in, so a check-in
// helper may do it.
function AlertRow({ alert, busy, onPass, href }: { alert: Alert; busy: boolean; onPass: (personId: string, divisionId: string) => void; href: string | undefined }) {
  const tone: Tone = alert.tone === "warn" ? "warn" : alert.tone === "accent" ? "accent" : alert.tone === "info" ? "info" : "neutral";
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line p-3" data-alert={alert.tone}>
      <Badge tone={tone}>{alert.tone === "warn" ? "Needs you" : alert.tone === "accent" ? "Now" : "Note"}</Badge>
      <p className="min-w-0 flex-1 basis-60 break-words">{alert.text}</p>
      <div className="flex flex-wrap gap-2">
        {alert.gearHold && (
          <Button small disabled={busy} onClick={() => alert.gearHold && onPass(alert.gearHold.personId, alert.gearHold.divisionId)}>
            Gear passed
          </Button>
        )}
        {href && (
          <ButtonLink small href={href}>
            Open
          </ButtonLink>
        )}
      </div>
    </li>
  );
}

// Each division with its status and a bar for its matches.
// "linked" makes each division a link to its page; a check-in helper cannot
// open those.
function DivisionProgress({ data, divisions, dayId, linked = true }: { data: DeskData; divisions: DeskData["divisions"]; dayId: string | null; linked?: boolean }) {
  if (data.divisions.length === 0) return <EmptyState title="No divisions yet" action={linked ? <ButtonLink href="/desk/divisions">Add a division</ButtonLink> : undefined} />;
  if (divisions.length === 0) return <EmptyState title="No divisions on this day">Put a division on this day from Divisions.</EmptyState>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {divisions.map((division) => {
        const counts = dayId ? (division.checkInDays[dayId] ?? division.checkIn) : division.checkIn;
        const part = dayId && division.dayId !== division.bracketDayId ? (division.dayId === dayId ? "Pools on this day. " : "Bracket on this day. ") : "";
        const start = dayId && division.startTime && division.dayId === dayId ? `From ${clockText(division.startTime)}. ` : "";
        return (
        <li key={division.id} className="py-3 first:pt-0 last:pb-0">
          <a href={linked ? `/desk/division/${division.id}` : undefined} className={`block min-h-12 rounded-lg ${linked ? "hover:bg-raised/40" : ""}`}>
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{division.name}</span>
              <Badge tone={divisionTone(division.progress)}>{division.progress}</Badge>
            </span>
            <span className="mt-1 block text-sm text-soft">
              {start}
              {part}
              {division.format}. Entered {counts.entered}, checked in {counts.checkedIn}, gear passed {counts.gearPassed}.
            </span>
            {division.stageMatches > 0 && (
              <span className="mt-2 block">
                <ProgressBar done={division.stageFinished} total={division.stageMatches} label={`${division.name} matches finished`} />
              </span>
            )}
          </a>
        </li>
        );
      })}
    </ul>
  );
}

export function divisionTone(progress: string): Tone {
  return progress === "Final" ? "good" : progress === "Not started" ? "neutral" : "info";
}
