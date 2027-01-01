"use client";

// Settings: the event (name, code, rest, the overview's timings and the
// days),
// colours and logos, rule sets, the website link, the organisers and their
// passwords, backups and the made-up tournament, updates and the optional
// report to the developers, each on a tab of its own so the page stays short.
import { useRef, useState } from "react";
import { deskBadges } from "@/lib/desk-today";
import type { DeskData } from "@/lib/server/desk";
import { Tabs } from "../ui/menus";
import { clockAt, localDate, shortDateText } from "@/lib/event-days";
import { Button, ButtonLink, Card, Disclosure, GuideLink, HowThisWorks, PageHeader, SaveRow } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { EventDays } from "./EventDays";
import { EventReport } from "./EventReport";
import { ClockSetting } from "./ClockSetting";
import { TimeZoneSetting } from "./TimeZoneSetting";
import { Looks } from "./Looks";
import { Organisers } from "./Organisers";
import { RestoreBackup } from "./RestoreBackup";
import { TryIt } from "./TryIt";
import { Updates } from "./Updates";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";
import { WebsiteLink } from "./WebsiteLink";

const TABS = [
  { id: "event", label: "Event" },
  { id: "looks", label: "Colours and logos" },
  { id: "rules", label: "Rule sets" },
  { id: "website", label: "Website link" },
  { id: "organisers", label: "Organisers" },
  { id: "backup", label: "Backup" },
  { id: "try", label: "Try it" },
  { id: "updates", label: "Updates" },
  { id: "report", label: "Send a report" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export function SettingsPage({ initial, tab: firstTab }: { initial: DeskData; tab?: string }) {
  const { data, message, setMessage, busy, act } = useDesk(initial);
  const [tab, setTab] = useState<Tab>(TABS.some((item) => item.id === firstTab) ? (firstTab as Tab) : "event");
  const choose = (id: string) => {
    setTab(id as Tab);
    try {
      window.history.replaceState(null, "", id === "event" ? "/desk/settings" : `/desk/settings?tab=${id}`);
    } catch {
      // The address not changing only matters for the back button.
    }
  };

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="settings" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader title="Settings" description="The event's name and code, its look, its rules, the website link, the organisers, backups, updates and a report to the developers." />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />
      <Tabs label="Settings" value={tab} onChange={choose} items={TABS.map((item) => ({ id: item.id, label: item.label }))} />

      {tab === "event" && (
        <>
          <EventSettings data={data} act={act} busy={busy} />
          <TimeZoneSetting data={data} act={act} busy={busy} />
          <ClockSetting data={data} act={act} busy={busy} />
          <EventDays data={data} act={act} busy={busy} />
        </>
      )}
      {tab === "looks" && <Looks data={data} act={act} busy={busy} />}
      {tab === "rules" && <RuleSets data={data} act={act} busy={busy} />}
      {tab === "website" && <WebsiteLink />}
      {tab === "organisers" && <Organisers />}
      {tab === "backup" && <BackupCard data={data} />}
      {tab === "try" && <TryIt data={data} act={act} busy={busy} place="settings" />}
      {tab === "updates" && <Updates />}
      {tab === "report" && <EventReport data={data} />}
    </DeskShell>
  );
}

// The backup download, when the last one was made, putting a copy back
// from here, and how to do that at the server if the desk cannot start.
function BackupCard({ data }: { data: DeskData }) {
  const { backupAt } = data.guide;
  const zone = data.tournament.zone;
  const sameDay = backupAt !== null && localDate(backupAt, zone) === localDate(data.serverNow, zone);
  const when = backupAt === null ? null : `${sameDay ? "" : `${shortDateText(localDate(backupAt, zone))}, `}${clockAt(backupAt, zone, data.tournament.hour24)}`;
  return (
    <div className="flex flex-col gap-4">
      <Card title="Backup" description="Everything is kept in one data file. Download a copy to a USB stick at every break, and again at the end.">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ButtonLink variant="primary" href="/api/desk/backup">
            Download a backup copy
          </ButtonLink>
          <p className="text-base text-soft" data-last-backup>
            {when ? (
              <>
                Last backup downloaded at <span className="digits font-semibold text-white">{when}</span>.
              </>
            ) : (
              "No backup has been downloaded yet."
            )}
          </p>
        </div>
      </Card>
      <RestoreBackup hour24={data.tournament.hour24}>
        <HowThisWorks title="If the desk itself cannot start">
          <p>Put a copy back at the server instead:</p>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-6">
            <li>Stop the app.</li>
            <li>
              In the data folder, delete the files named scoring.db-wal and scoring.db-shm if they are there. After a power cut they can still hold changes for the old file, which would spoil the copy you put back.
            </li>
            <li>Replace the file named scoring.db with your copy, named scoring.db.</li>
            <li>Start the app again.</li>
          </ol>
          <p className="mt-2">On the ready-made server stick the data folder is /opt/openring/data.</p>
          <div className="mt-3">
            <GuideLink page="setup/8-updates-and-backups.md" anchor="putting-a-backup-back">
              Putting a backup back
            </GuideLink>
          </div>
        </HowThisWorks>
      </RestoreBackup>
    </div>
  );
}

function SettingForm({
  id,
  label,
  hint,
  children,
  saveLabel,
  changed,
  busy,
  onUndo,
  onSave,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
  saveLabel: string;
  // The save button shows once the field differs from what is saved.
  changed: boolean;
  busy: boolean;
  onUndo: () => void;
  onSave: () => void;
}) {
  return (
    <form
      className="flex flex-col gap-2 rounded-xl border border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children}
      {hint && <p className="hint">{hint}</p>}
      <SaveRow changed={changed} busy={busy} label={saveLabel} onUndo={onUndo} />
    </form>
  );
}

function EventSettings({ data, act, busy }: DeskSection) {
  const [name, setName] = useState(data.tournament.name);
  const [eventCode, setEventCode] = useState(data.tournament.eventCode);
  const [pageSeconds, setPageSeconds] = useState(String(data.tournament.overviewPageSeconds));
  const [cardSeconds, setCardSeconds] = useState(String(data.tournament.scorecardSeconds));
  const [restMinutes, setRestMinutes] = useState(String(data.tournament.restSeconds / 60));
  // Only what changed is sent, so one Save covers the whole card.
  const changes: Record<string, unknown> = {};
  if (name.trim() !== data.tournament.name) changes.name = name;
  if (Math.round(Number(restMinutes) * 60) !== data.tournament.restSeconds) changes.restSeconds = Math.round(Number(restMinutes) * 60);
  if (Number(pageSeconds) !== data.tournament.overviewPageSeconds) changes.overviewPageSeconds = Number(pageSeconds);
  if (Number(cardSeconds) !== data.tournament.scorecardSeconds) changes.scorecardSeconds = Number(cardSeconds);
  const changed = Object.keys(changes).length > 0;

  return (
    <Card title="The event" description={`The number of rings (now ${data.tournament.ringCount}) is set under Rings and screens.`}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void act({ action: "updateSettings", ...changes });
        }}
        data-event-settings
      >
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="settingName">
              Event name
            </label>
            <input id="settingName" className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
          </div>
          <div>
            <label className="label" htmlFor="settingRest">
              Rest between a person&apos;s fights, in minutes
            </label>
            <input id="settingRest" className="field" type="number" inputMode="decimal" min={0} max={60} step={0.5} value={restMinutes} onChange={(event) => setRestMinutes(event.target.value)} required />
            <p className="hint">
              A ring passes over a match whose fighter finished another match less than this long ago. 0 turns rest off. Put on now, on the
              Matches page, or Start anyway at the ring starts a match before the rest is over.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="settingPageSeconds">
              Overview screen: seconds on each page
            </label>
            <input id="settingPageSeconds" className="field" type="number" inputMode="numeric" min={5} max={120} value={pageSeconds} onChange={(event) => setPageSeconds(event.target.value)} required />
            <p className="hint">How long the overview shows each page before it turns to the next. 5 to 120.</p>
          </div>
          <div>
            <label className="label" htmlFor="settingCardSeconds">
              Overview screen: seconds a scorecard stays up
            </label>
            <input id="settingCardSeconds" className="field" type="number" inputMode="numeric" min={0} max={30} value={cardSeconds} onChange={(event) => setCardSeconds(event.target.value)} required />
            <p className="hint">When a result is confirmed, overview screens pop up its scorecard for this long. 0 turns scorecards off.</p>
          </div>
        </div>
        <SaveRow
          changed={changed}
          busy={busy}
          label="Save the event settings"
          onUndo={() => {
            setName(data.tournament.name);
            setRestMinutes(String(data.tournament.restSeconds / 60));
            setPageSeconds(String(data.tournament.overviewPageSeconds));
            setCardSeconds(String(data.tournament.scorecardSeconds));
          }}
        />
      </form>
      <div className="mt-6">
        <SettingForm
          id="settingCode"
          label="Event code"
          hint="Ring screens enter this before they can score. Changing it stops every ring screen until it enters the new one."
          saveLabel="Change the code"
          changed={eventCode.trim() !== "" && eventCode.trim().toUpperCase() !== data.tournament.eventCode}
          busy={busy}
          onUndo={() => setEventCode(data.tournament.eventCode)}
          onSave={() =>
            void act(
              { action: "updateSettings", eventCode },
              { confirm: "Change the event code? Every ring screen will stop scoring until it enters the new code. Entries already made stay safe on each screen and are sent once it has." },
            )
          }
        >
          <input id="settingCode" className="field max-w-xs font-bold uppercase tracking-widest" value={eventCode} onChange={(event) => setEventCode(event.target.value)} maxLength={12} autoComplete="off" required />
        </SettingForm>
      </div>
    </Card>
  );
}

// Two rule sets side by side, with the differences marked.
function CompareRuleSets({ ruleSets }: { ruleSets: DeskData["ruleSets"] }) {
  const [left, setLeft] = useState(ruleSets[0]?.id ?? "");
  const [right, setRight] = useState(ruleSets[1]?.id ?? "");
  const label = (rules: DeskData["ruleSets"][number]) => `${rules.name} (version ${rules.version})`;
  return (
    <div className="mt-4 flex flex-col gap-2 rounded-xl border border-line p-4" data-compare-rules>
      <p className="label">Compare two rule sets side by side</p>
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <div>
          <label className="text-sm text-soft" htmlFor="compareLeft">
            First
          </label>
          <select id="compareLeft" className="field" value={left} onChange={(event) => setLeft(event.target.value)}>
            {ruleSets.map((rules) => (
              <option key={rules.id} value={rules.id}>
                {label(rules)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-sm text-soft" htmlFor="compareRight">
            Second
          </label>
          <select id="compareRight" className="field" value={right} onChange={(event) => setRight(event.target.value)}>
            {ruleSets.map((rules) => (
              <option key={rules.id} value={rules.id}>
                {label(rules)}
              </option>
            ))}
          </select>
        </div>
        <ButtonLink href={`/desk/rulesets/compare?a=${left}&b=${right}`}>Compare</ButtonLink>
      </div>
    </div>
  );
}

function RuleSets({ data, act, busy }: DeskSection) {
  const fileInput = useRef<HTMLInputElement>(null);
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    await act({ action: "importRuleSet", file: await file.text() });
    if (fileInput.current) fileInput.current.value = "";
  };
  // The newest version of each rule set is listed; older ones are folded.
  const newest = data.ruleSets.filter((rules) => !data.ruleSets.some((other) => other.key === rules.key && other.version > rules.version));
  const older = data.ruleSets.filter((rules) => !newest.includes(rules));

  const row = (rules: DeskData["ruleSets"][number], current: boolean) => (
    <li key={rules.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-rule-set={rules.id}>
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold">
          {rules.name} <span className="font-normal text-soft">(version {rules.version})</span>
        </p>
        {current && <p className="text-sm text-soft">{rules.description}</p>}
      </div>
      {current && (
        <ButtonLink small variant="primary" href={`/desk/rulesets/${rules.id}/change`} data-change-rules={rules.id}>
          {rules.builtIn ? "Make your own from this" : "Change these rules"}
        </ButtonLink>
      )}
      <ButtonLink small href={`/desk/rulesets/${rules.id}`} data-read-rules={rules.id}>
        Read this rule set
      </ButtonLink>
      {!rules.builtIn && !rules.inUse && (
        <Button small variant="danger" disabled={busy} onClick={() => act({ action: "removeRuleSet", ruleSetId: rules.id }, { confirm: `Remove ${rules.name} version ${rules.version}?` })}>
          Remove
        </Button>
      )}
    </li>
  );

  return (
    <Card title="Rule sets" description="What each hit scores and how a match ends. A division chooses its rule set on its own page.">
      <ul className="flex flex-col divide-y divide-line">{newest.map((rules) => row(rules, true))}</ul>
      {older.length > 0 && (
        <Disclosure title="Earlier versions" className="mt-3">
          <p>Kept for matches that used them.</p>
          <ul className="flex flex-col divide-y divide-line">{older.map((rules) => row(rules, false))}</ul>
        </Disclosure>
      )}
      {data.ruleSets.length > 1 && <CompareRuleSets ruleSets={data.ruleSets} />}
      <div className="mt-3 flex flex-col gap-3">
        <Disclosure title="Move rules between servers (files)">
          <p>To use your rules on another server, download the file here and import it there.</p>
          <label className="btn cursor-pointer self-start">
            Import a rule set file
            <input ref={fileInput} type="file" accept=".json,application/json" className="sr-only" disabled={busy} onChange={(event) => importFile(event.target.files?.[0])} />
          </label>
          <ul className="flex flex-col gap-2">
            {data.ruleSets.map((rules) => (
              <li key={rules.id}>
                <ButtonLink small href={`/api/desk/rulesets/${rules.id}`}>
                  Export {rules.name}, version {rules.version}
                </ButtonLink>
              </li>
            ))}
          </ul>
        </Disclosure>
        <HowThisWorks>
          <p>
            To change rules, press Change these rules or Make your own from this. You are asked one thing at a time, then you save. Then
            choose them for a division.
          </p>
          <p>
            The rules that come with the app never change: yours is a copy. Changing your own makes a new version, and matches already
            started keep the rules they used.
          </p>
          <p>The rules that come with the app are written for it, in the style of common longsword rules: they are not any event&apos;s official rules.</p>
        </HowThisWorks>
      </div>
    </Card>
  );
}
