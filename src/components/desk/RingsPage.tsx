"use client";

// Rings and screens: the address and code a ring screen needs, every ring
// as a small tile with its scorekeeper and scoreboard, the screens that
// have entered the code, and the addresses of the screens for everyone.
import { useEffect, useState } from "react";
import { deskBadges } from "@/lib/desk-today";
import type { OverviewView } from "@/lib/overview-view";
import type { DeskData } from "@/lib/server/desk";
import { Badge, Button, ButtonLink, Card, EmptyState, HowThisWorks, PageHeader, type Tone } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

// Kept in step with MAX_RINGS in src/lib/server/desk.ts, which checks it.
const MOST_RINGS = 20;

export function RingsPage({ initial }: { initial: DeskData }) {
  const { data, message, setMessage, busy, act } = useDesk(initial);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    // The address ring screens should open is this page's own address, so
    // no host name is ever written into the app.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
  }, []);
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(origin);

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="rings" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader title="Rings and screens" description="Each ring needs a scorekeeper screen at the table. Open the start-up address on it and enter the event code." />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />

      <div className="grid gap-3 md:grid-cols-2">
        <Card title="Start-up address for ring screens">
          <p className="break-all text-2xl font-bold" data-start-address>
            {origin ? `${origin}/start` : "/start"}
          </p>
          {local && (
            <p className="hint">
              That address only works on this computer. Other devices use this computer&apos;s network address in place of &quot;localhost&quot;,
              with the same number after the colon.
            </p>
          )}
          <p className="hint mt-2">
            On a server with the secure address, a laptop or phone can trust it once so the browser stops warning. Ring stations do this by
            themselves.
          </p>
          <ButtonLink small variant="quiet" className="mt-2" href="/certificate" target="_blank" rel="noreferrer">
            Trust the secure address on this device
          </ButtonLink>
        </Card>
        <Card title="Event code" description="A screen cannot score until it has entered this.">
          <p className="text-4xl font-black tracking-widest" data-event-code>
            {data.tournament.eventCode}
          </p>
          <ButtonLink small variant="quiet" className="mt-2" href="/desk/settings">
            Change it under Settings
          </ButtonLink>
        </Card>
      </div>

      {data.ringClashes.map((number) => (
        <p key={number} className="notice notice-warn" role="alert">
          More than one screen is set as ring {number}. Scores entered on either will count. If one has been replaced or is set wrongly, remove it
          below or change its ring on the screen itself.
        </p>
      ))}

      <Card title="Rings" description={`${data.tournament.ringCount} ${data.tournament.ringCount === 1 ? "ring" : "rings"}. Open a ring's scorekeeper or scoreboard here.`} actions={<RingCount data={data} act={act} busy={busy} />}>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" data-ring-grid>
          {data.rings.map((ring) => (
            <RingTile key={ring.number} ring={ring} />
          ))}
        </ul>
        <div className="mt-3">
          <HowThisWorks>
            <p>
              Scorekeeper opens that ring&apos;s scorekeeper on this computer. Each one adds its ring, so one computer can score several rings in
              several windows: for trying the app out, or covering a ring whose station has failed. A ring station is one ring: choosing a ring
              on its start-up screen replaces whatever it was before.
            </p>
            <p>The scoreboard needs no code and no clicks. Open it on the screen facing the fighters.</p>
          </HowThisWorks>
        </div>
      </Card>

      <Card title="Screens that have entered the code" description="Which ring each one is, and whether it is connected.">
        {data.devices.length === 0 ? (
          <EmptyState title="None yet">A screen appears here as soon as it enters the event code.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.devices.map((device) => (
              <DeviceRow key={device.id} device={device} data={data} act={act} busy={busy} />
            ))}
          </ul>
        )}
      </Card>

      <Card title="Screens for everyone" description="These only show. They need no code and cannot change a score.">
        <dl className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-line p-4">
            <dt className="text-base font-semibold text-soft">Overview screen, for a TV away from the rings</dt>
            <dd className="mt-1 break-all text-xl font-bold">{origin ? `${origin}/overview` : "/overview"}</dd>
            <ButtonLink small className="mt-3" href="/overview" target="_blank" rel="noreferrer">
              Open the overview
            </ButtonLink>
          </div>
          <div className="rounded-xl border border-line p-4">
            <dt className="text-base font-semibold text-soft">Live page, for phones</dt>
            <dd className="mt-1 break-all text-xl font-bold">{origin ? `${origin}/live` : "/live"}</dd>
            <p className="hint">Put this address on a poster by the door.{local ? " Use this computer's network address in place of \"localhost\"." : ""}</p>
            <ButtonLink small className="mt-3" href="/live" target="_blank" rel="noreferrer">
              Open the live page
            </ButtonLink>
          </div>
        </dl>
      </Card>
    </DeskShell>
  );
}

function RingCount({ data, act, busy }: DeskSection) {
  const [count, setCount] = useState(String(data.tournament.ringCount));
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void act({ action: "updateSettings", ringCount: Number(count) });
      }}
    >
      <div>
        <label className="label" htmlFor="settingRings">
          Number of rings
        </label>
        <input
          id="settingRings"
          className="field w-28"
          type="number"
          inputMode="numeric"
          min={1}
          max={MOST_RINGS}
          value={count}
          onChange={(event) => setCount(event.target.value)}
          required
        />
      </div>
      <Button type="submit" disabled={busy || Number(count) === data.tournament.ringCount}>
        Save
      </Button>
    </form>
  );
}

function RingTile({ ring }: { ring: DeskData["rings"][number] }) {
  const status = ring.status;
  const screen: { tone: Tone; text: string } =
    status.screens === 0
      ? { tone: "neutral", text: "No screen yet" }
      : status.connectedScreens === 0
        ? { tone: "warn", text: "Not connected" }
        : { tone: "good", text: status.connectedScreens === 1 ? "Connected" : `${status.connectedScreens} connected` };
  return (
    <li id={`ring-${ring.number}`} className="flex flex-col gap-2 rounded-xl border border-line p-3" data-ring-status={ring.number}>
      <div className="flex items-center justify-between gap-2">
        <a className="inline-flex min-h-12 items-center text-lg font-bold hover:underline" href={`/desk/matches?ring=${ring.number}`}>
          Ring {ring.number}
        </a>
        <Badge tone={screen.tone}>{screen.text}</Badge>
      </div>
      <p className="line-clamp-2 text-base">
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
      </p>
      <p className="text-sm text-soft">{status.waiting === 1 ? "1 waiting" : `${status.waiting} waiting`}</p>
      <div className="grid grid-cols-2 gap-2">
        <ButtonLink small href={`/start?ring=${ring.number}`} target="_blank" rel="noreferrer" aria-label={`Ring ${ring.number} scorekeeper on this computer`}>
          Scorekeeper
        </ButtonLink>
        <ButtonLink small variant="quiet" href={`/ring/${ring.number}/board`} target="_blank" rel="noreferrer" aria-label={`Ring ${ring.number} scoreboard`}>
          Scoreboard
        </ButtonLink>
      </div>
    </li>
  );
}

function describeRole(device: DeskData["devices"][number]): string {
  if (device.role === "ring") {
    const rings = device.ringNumbers.length > 0 ? device.ringNumbers : device.ringNumber !== null ? [device.ringNumber] : [];
    return rings.length > 1 ? `Rings ${rings.slice(0, -1).join(", ")} and ${rings[rings.length - 1]}` : `Ring ${rings[0] ?? ""}`;
  }
  return device.role === "overview" ? "Overview screen" : "Has not chosen yet";
}

function DeviceRow({ device, data, act, busy }: DeskSection & { device: DeskData["devices"][number] }) {
  const [changing, setChanging] = useState(false);
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-line p-3" data-device={device.role}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 basis-40 font-semibold">
          {device.label}
          <span className="block text-sm font-normal text-soft">{describeRole(device)}</span>
        </p>
        <Badge tone={device.connected ? "good" : "warn"}>{device.connected ? "Connected" : "Not connected"}</Badge>
        {device.role === "overview" && (
          <Button small aria-expanded={changing} onClick={() => setChanging((now) => !now)}>
            {changing ? "Close" : "What it shows"}
          </Button>
        )}
        <Button
          small
          variant="quiet"
          disabled={busy}
          onClick={() => act({ action: "removeDevice", deviceId: device.id }, { confirm: `Remove ${device.label}? It will have to enter the event code again before it can score.` })}
        >
          Remove
        </Button>
      </div>
      {device.role === "overview" && (
        <p className="text-base">
          <span className="text-soft">Shows now: </span>
          <span className="font-semibold">{device.overviewText}</span>
        </p>
      )}
      {device.role === "overview" && changing && <OverviewScreenSettings key={JSON.stringify(device.overviewView)} device={device} data={data} act={act} busy={busy} />}
    </li>
  );
}

type OverviewChoice = OverviewView["show"];

// What one overview screen shows, set from here so nobody needs a keyboard
// at the TV. The screen picks a change up within a few seconds.
function OverviewScreenSettings({ device, data, act, busy }: DeskSection & { device: DeskData["devices"][number] }) {
  const saved = device.overviewView;
  const rings = Array.from({ length: data.tournament.ringCount }, (_, index) => index + 1);
  const [show, setShow] = useState<OverviewChoice>(saved.show);
  const [chosenRings, setChosenRings] = useState<number[]>(saved.show === "rings" ? saved.rings : []);
  const [chosenDivisions, setChosenDivisions] = useState<string[]>(saved.show === "divisions" ? saved.divisionIds : []);
  const firstSection = data.bracketSections[0];
  const [section, setSection] = useState<string>(
    saved.show === "section" ? `${saved.divisionId}|${saved.section}` : firstSection ? `${firstSection.divisionId}|${firstSection.sections[0]?.key ?? "whole"}` : "",
  );
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((value) => value !== item) : [...list, item]);

  let view: OverviewView | null = null;
  if (show === "everything") view = { show: "everything" };
  else if (show === "rings" && chosenRings.length > 0) view = { show: "rings", rings: [...chosenRings].sort((a, b) => a - b) };
  else if (show === "divisions" && chosenDivisions.length > 0) view = { show: "divisions", divisionIds: chosenDivisions };
  else if (show === "section" && section) {
    const [divisionId, key] = section.split("|");
    view = { show: "section", divisionId, section: key };
  }
  const id = `overviewShow-${device.id}`;

  return (
    <div className="rounded-lg bg-raised p-3" data-overview-settings>
      <label className="label" htmlFor={id}>
        What this screen shows
      </label>
      <select id={id} className="field max-w-md" value={show} onChange={(event) => setShow(event.target.value as OverviewChoice)}>
        <option value="everything">Everything, in turn</option>
        <option value="rings">Chosen rings only</option>
        <option value="divisions">Chosen divisions&apos; pools and brackets</option>
        <option value="section" disabled={data.bracketSections.length === 0}>
          One part of a bracket, all the time
        </option>
      </select>
      {show === "rings" && (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Rings this screen shows">
          {rings.map((number) => (
            <button
              key={number}
              type="button"
              aria-pressed={chosenRings.includes(number)}
              className={`btn min-w-20 ${chosenRings.includes(number) ? "btn-primary" : ""}`}
              onClick={() => setChosenRings(toggle(chosenRings, number))}
            >
              Ring {number}
            </button>
          ))}
        </div>
      )}
      {show === "divisions" && (
        <div className="mt-2 flex flex-col gap-1">
          {data.divisions.map((division) => (
            <label key={division.id} className="flex min-h-12 cursor-pointer items-center gap-3 text-base">
              <input
                type="checkbox"
                className="h-6 w-6 accent-[var(--color-accent)]"
                checked={chosenDivisions.includes(division.id)}
                onChange={() => setChosenDivisions(toggle(chosenDivisions, division.id))}
              />
              {division.name}
            </label>
          ))}
        </div>
      )}
      {show === "section" && (
        <select className="field mt-2 max-w-md" aria-label="Bracket part this screen shows" value={section} onChange={(event) => setSection(event.target.value)}>
          {data.bracketSections.flatMap((item) =>
            item.sections.map((part) => (
              <option key={`${item.divisionId}|${part.key}`} value={`${item.divisionId}|${part.key}`}>
                {item.division}: {part.label}
              </option>
            )),
          )}
        </select>
      )}
      {show !== "everything" && !view && <p className="hint">Choose at least one.</p>}
      <Button className="mt-3" disabled={busy || !view || JSON.stringify(view) === JSON.stringify(saved)} onClick={() => view && act({ action: "setOverviewView", deviceId: device.id, view })}>
        Save what this screen shows
      </Button>
    </div>
  );
}
