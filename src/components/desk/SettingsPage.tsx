"use client";

// Settings: the event (name, code, rest, the overview's timings and the
// days),
// colours and logos, rule sets, the website link, backups and the made-up
// tournament and updates, each on a tab of its own so the page stays short.
import { useRef, useState } from "react";
import { deskBadges } from "@/lib/desk-today";
import type { DeskData } from "@/lib/server/desk";
import { Tabs } from "../ui/menus";
import { Button, ButtonLink, Card, HowThisWorks, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { EventDays } from "./EventDays";
import { TimeZoneSetting } from "./TimeZoneSetting";
import { Looks } from "./Looks";
import { TryIt } from "./TryIt";
import { Updates } from "./Updates";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";
import { WebsiteLink } from "./WebsiteLink";

const TABS = [
  { id: "event", label: "Event" },
  { id: "looks", label: "Colours and logos" },
  { id: "rules", label: "Rule sets" },
  { id: "website", label: "Website link" },
  { id: "backup", label: "Backup" },
  { id: "try", label: "Try it" },
  { id: "updates", label: "Updates" },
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
      <PageHeader title="Settings" description="The event's name and code, its look, its rules, the website link, backups and updates." />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />
      <Tabs label="Settings" value={tab} onChange={choose} items={TABS.map((item) => ({ id: item.id, label: item.label }))} />

      {tab === "event" && (
        <>
          <EventSettings data={data} act={act} busy={busy} />
          <TimeZoneSetting data={data} act={act} busy={busy} />
          <EventDays data={data} act={act} busy={busy} />
        </>
      )}
      {tab === "looks" && <Looks data={data} act={act} busy={busy} />}
      {tab === "rules" && <RuleSets data={data} act={act} busy={busy} />}
      {tab === "website" && <WebsiteLink />}
      {tab === "backup" && (
        <Card title="Backup" description="Everything is kept in one data file. Download a copy to a USB stick during the event and again at the end.">
          <ButtonLink variant="primary" href="/api/desk/backup">
            Download a backup copy
          </ButtonLink>
          <div className="mt-3">
            <HowThisWorks title="Putting a copy back">
              <p>Stop the app, replace the file named scoring.db in the data folder with your copy, and start the app again.</p>
            </HowThisWorks>
          </div>
        </Card>
      )}
      {tab === "try" && <TryIt data={data} act={act} busy={busy} place="settings" />}
      {tab === "updates" && <Updates />}
    </DeskShell>
  );
}

function SettingForm({
  id,
  label,
  hint,
  children,
  saveLabel,
  disabled,
  onSave,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
  saveLabel: string;
  disabled: boolean;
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
      <Button type="submit" className="self-start" disabled={disabled}>
        {saveLabel}
      </Button>
    </form>
  );
}

function EventSettings({ data, act, busy }: DeskSection) {
  const [name, setName] = useState(data.tournament.name);
  const [eventCode, setEventCode] = useState(data.tournament.eventCode);
  const [pageSeconds, setPageSeconds] = useState(String(data.tournament.overviewPageSeconds));
  const [cardSeconds, setCardSeconds] = useState(String(data.tournament.scorecardSeconds));
  const [restMinutes, setRestMinutes] = useState(String(data.tournament.restSeconds / 60));

  return (
    <Card title="The event" description={`The number of rings (now ${data.tournament.ringCount}) is set under Rings and screens.`}>
      <div className="grid gap-3 md:grid-cols-2">
        <SettingForm id="settingName" label="Event name" saveLabel="Save the name" disabled={busy || name.trim() === data.tournament.name} onSave={() => void act({ action: "updateSettings", name })}>
          <input id="settingName" className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
        </SettingForm>
        <SettingForm
          id="settingCode"
          label="Event code"
          hint="Ring screens enter this before they can score. Changing it stops every ring screen until it enters the new one."
          saveLabel="Change the code"
          disabled={busy || eventCode.trim().toUpperCase() === data.tournament.eventCode}
          onSave={() =>
            void act(
              { action: "updateSettings", eventCode },
              { confirm: "Change the event code? Every ring screen will stop scoring until it enters the new code. Entries already made stay safe on each screen and are sent once it has." },
            )
          }
        >
          <input id="settingCode" className="field font-bold uppercase tracking-widest" value={eventCode} onChange={(event) => setEventCode(event.target.value)} maxLength={12} autoComplete="off" required />
        </SettingForm>
        <SettingForm
          id="settingRest"
          label="Rest between a person's fights, in minutes"
          hint="A ring passes over a match whose fighter finished another match less than this long ago. 0 turns rest off. Put on now, on the Matches page, starts a match anyway."
          saveLabel="Save the rest time"
          disabled={busy || Math.round(Number(restMinutes) * 60) === data.tournament.restSeconds}
          onSave={() => void act({ action: "updateSettings", restSeconds: Math.round(Number(restMinutes) * 60) })}
        >
          <input id="settingRest" className="field" type="number" inputMode="decimal" min={0} max={60} step={0.5} value={restMinutes} onChange={(event) => setRestMinutes(event.target.value)} required />
        </SettingForm>
        <SettingForm
          id="settingPageSeconds"
          label="Overview screen: seconds on each page"
          hint="How long the overview shows each page before it turns to the next. 5 to 120."
          saveLabel="Save the page time"
          disabled={busy || Number(pageSeconds) === data.tournament.overviewPageSeconds}
          onSave={() => void act({ action: "updateSettings", overviewPageSeconds: Number(pageSeconds) })}
        >
          <input id="settingPageSeconds" className="field" type="number" inputMode="numeric" min={5} max={120} value={pageSeconds} onChange={(event) => setPageSeconds(event.target.value)} required />
        </SettingForm>
        <SettingForm
          id="settingCardSeconds"
          label="Overview screen: seconds a scorecard stays up"
          hint="When a result is confirmed, overview screens pop up its scorecard for this long. 0 turns scorecards off."
          saveLabel="Save the scorecard time"
          disabled={busy || Number(cardSeconds) === data.tournament.scorecardSeconds}
          onSave={() => void act({ action: "updateSettings", scorecardSeconds: Number(cardSeconds) })}
        >
          <input id="settingCardSeconds" className="field" type="number" inputMode="numeric" min={0} max={30} value={cardSeconds} onChange={(event) => setCardSeconds(event.target.value)} required />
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

  return (
    <Card
      title="Rule sets"
      description="What each hit scores and how a match ends. A division chooses its rule set on its own page."
      actions={
        <label className="btn btn-primary cursor-pointer">
          Import a rule set file
          <input ref={fileInput} type="file" accept=".json,application/json" className="sr-only" disabled={busy} onChange={(event) => importFile(event.target.files?.[0])} />
        </label>
      }
    >
      <ul className="flex flex-col divide-y divide-line">
        {data.ruleSets.map((rules) => (
          <li key={rules.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-semibold">
                {rules.name} <span className="font-normal text-soft">(version {rules.version})</span>
              </p>
              <p className="text-sm text-soft">{rules.description}</p>
            </div>
            <ButtonLink small variant="primary" href={`/desk/rulesets/${rules.id}`} data-read-rules={rules.id}>
              Read this rule set
            </ButtonLink>
            <ButtonLink small href={`/api/desk/rulesets/${rules.id}`}>
              Export
            </ButtonLink>
            {!rules.builtIn && !rules.inUse && (
              <Button small variant="quiet" disabled={busy} onClick={() => act({ action: "removeRuleSet", ruleSetId: rules.id }, { confirm: `Remove ${rules.name} version ${rules.version}?` })}>
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      {data.ruleSets.length > 1 && <CompareRuleSets ruleSets={data.ruleSets} />}
      <div className="mt-3">
        <HowThisWorks>
          <p>
            Read this rule set explains a rule set in plain words, from its settings, with a page to print for the ring table. The two that
            come with the app are written for it, in the style of common longsword rules: they are not any event&apos;s official rules.
          </p>
          <p>
            A rule set is a file of settings: what each target scores, how afterblows, doubles and penalties work, and how a match ends. Export
            one to share it or to change it in a text editor, then import the changed file with a higher version number.
          </p>
        </HowThisWorks>
      </div>
    </Card>
  );
}
