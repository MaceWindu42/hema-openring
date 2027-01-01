"use client";

// Rings and screens: the way into the ring walkthrough, every ring as a
// small tile with its scorekeeper and scoreboard, the address and code for
// a screen added by hand, the screens that have entered the code, and the addresses of the screens for everyone.
import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { deskBadges } from "@/lib/desk-today";
import type { OverviewView } from "@/lib/overview-view";
import { screenAddress } from "@/lib/ring-setup";
import type { DeskData } from "@/lib/server/desk";
import { Badge, Button, ButtonLink, Card, Disclosure, EmptyState, HowThisWorks, PageHeader, SaveRow } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { RingGrid } from "./RingTile";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

// Kept in step with MAX_RINGS in src/lib/server/desk.ts, which checks it.
const MOST_RINGS = 20;

export function RingsPage({ initial, plainAddress = null }: { initial: DeskData; plainAddress?: string | null }) {
  const { data, message, setMessage, busy, act } = useDesk(initial);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    // The address ring screens should open is this page's own address, so
    // no host name is ever written into the app.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
  }, []);
  // The address to type on another device: never "localhost".
  const screens = screenAddress(origin, plainAddress);
  // The live page's address for a poster: always the plain number address,
  // which every phone can open (see src/lib/server/plain-address.ts).
  const posterAddress = plainAddress ? `${plainAddress}/live` : null;
  const allIn = data.rings.every((ring) => ring.status.connectedScreens > 0);
  const showName = async (device: DeskData["devices"][number]) => {
    try {
      const answer = await api<{ message: string }>("/api/desk/screens", { body: { action: "showName", deviceId: device.id }, timeoutMs: 10_000 });
      setMessage({ tone: "good", text: answer.message });
    } catch (problem) {
      setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
    }
  };

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="rings" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader title="Rings and screens" description="A ring is one fighting area. Each needs a screen at its table to tap in the scores." />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />

      {!allIn && (
        <Card title="Set up the rings, step by step" description="What to plug in, where, and what you should see. One step at a time." tone="accent">
          <ButtonLink variant="primary" className="min-h-14 px-6 text-lg" href="/desk/rings/setup" data-ring-setup-link>
            Start setting up
          </ButtonLink>
        </Card>
      )}

      {data.ringClashes.map((number) => (
        <p key={number} className="notice notice-warn" role="alert">
          More than one screen is set as ring {number}. Scores entered on either will count. If one has been replaced or is set wrongly, remove it
          below or change its ring on the screen itself.
        </p>
      ))}

      <Card title="Rings" description={`${data.tournament.ringCount} ${data.tournament.ringCount === 1 ? "ring" : "rings"}. Open a ring's scorekeeper or scoreboard here.`} actions={<RingCount data={data} act={act} busy={busy} />}>
        <RingGrid
          data={data}
          actions={(ring) => (
            <>
              <ButtonLink small href={`/start?ring=${ring.number}`} target="_blank" rel="noreferrer" aria-label={`Ring ${ring.number} scorekeeper on this computer`}>
                Scorekeeper
              </ButtonLink>
              <ButtonLink small href={`/ring/${ring.number}/board`} target="_blank" rel="noreferrer" aria-label={`Ring ${ring.number} scoreboard`}>
                Scoreboard
              </ButtonLink>
            </>
          )}
        />
        <div className="mt-3 flex flex-col gap-3">
          {allIn && (
            <ButtonLink small className="self-start" href="/desk/rings/setup" data-ring-setup-link>
              Set up the rings, step by step
            </ButtonLink>
          )}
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

      <Card title="To add a screen by hand" description="On the new screen, on the same Wi-Fi as the server:">
        <ol className="flex list-decimal flex-col gap-3 pl-7 text-lg">
          <li>
            Open this address
            <span className="block break-words text-2xl font-bold" data-start-address>
              <Address origin={screens.base} path="start" />
            </span>
            {!screens.numbered && (
              <span className="hint block">
                If it does not open, use the numbers shown on the server&apos;s own screen in place of &quot;openring.local&quot;, for example
                http://192.168.1.23:3400/start.
              </span>
            )}
          </li>
          <li>
            Type this code
            <span className="block text-4xl font-black tracking-widest" data-event-code>
              {data.tournament.eventCode}
            </span>
          </li>
          <li>Choose the ring. The screen then shows that ring&apos;s scorekeeper.</li>
        </ol>
        <ButtonLink small className="mt-3" href="/desk/settings">
          Change the code
        </ButtonLink>
        <Disclosure title="The secure address (https)" className="mt-3">
          <p>
            Not needed to score. A laptop or phone can trust the server&apos;s certificate once, so the browser stops warning at the secure
            address. Ring stations do this by themselves.
          </p>
          <ButtonLink small className="self-start" href="/certificate" target="_blank" rel="noreferrer">
            Trust the secure address on this device
          </ButtonLink>
        </Disclosure>
      </Card>

      <Card title="Screens that have entered the code" description="Which ring each one is, and whether it is connected.">
        {data.devices.length === 0 ? (
          <EmptyState title="None yet">A screen appears here as soon as it enters the event code.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.devices.map((device) => (
              <DeviceRow key={device.id} device={device} data={data} act={act} busy={busy} onShowName={() => void showName(device)} />
            ))}
          </ul>
        )}
      </Card>

      <Card title="Screens for everyone" description="These only show. They need no code and cannot change a score.">
        <dl className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-line p-4">
            <dt className="text-base font-semibold text-soft">Overview screen, for a TV away from the rings</dt>
            <dd className="mt-1 break-words text-xl font-bold">
              <Address origin={screens.base} path="overview" />
            </dd>
            <ButtonLink small className="mt-3" href="/overview" target="_blank" rel="noreferrer">
              Open the overview
            </ButtonLink>
          </div>
          <div className="rounded-xl border border-line p-4" data-live-address>
            <dt className="text-base font-semibold text-soft">Live page, for phones</dt>
            <dd className="mt-1 break-words text-xl font-bold" data-poster-address>
              {posterAddress ? (
                <>
                  {plainAddress}
                  <wbr />
                  /live
                </>
              ) : (
                "http://<the server's number>:3400/live"
              )}
            </dd>
            <p className="hint">
              {posterAddress
                ? "Put this address on a poster by the door. It is the server's number, which every phone can open. "
                : "Put the live page on a poster by the door with the server's number, as shown on the server's own screen (for example http://192.168.1.10:3400/live). "}
              A name such as openring.local is not found by every phone, and a secure (https) address warns on phones that have not trusted
              this server.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <ButtonLink small href="/desk/rings/poster" target="_blank" rel="noreferrer" icon="print">
                Make a poster with a QR code
              </ButtonLink>
              <ButtonLink small href="/live" target="_blank" rel="noreferrer">
                Open the live page
              </ButtonLink>
            </div>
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
      <SaveRow changed={Number(count) !== data.tournament.ringCount} busy={busy} label="Save the number of rings" onUndo={() => setCount(String(data.tournament.ringCount))} />
    </form>
  );
}

// A screen's address, allowed to break only after the host and before the
// page's name, never in the middle of a word.
function Address({ origin, path }: { origin: string; path: string }) {
  if (!origin) return <>{`/${path}`}</>;
  return (
    <>
      {origin}
      <wbr />/{path}
    </>
  );
}

function describeRole(device: DeskData["devices"][number]): string {
  if (device.role === "ring") {
    const rings = device.ringNumbers.length > 0 ? device.ringNumbers : device.ringNumber !== null ? [device.ringNumber] : [];
    return rings.length > 1 ? `Rings ${rings.slice(0, -1).join(", ")} and ${rings[rings.length - 1]}` : `Ring ${rings[0] ?? ""}`;
  }
  return device.role === "overview" ? "Overview screen" : "Has not chosen yet";
}

function DeviceRow({ device, data, act, busy, onShowName }: DeskSection & { device: DeskData["devices"][number]; onShowName: () => void }) {
  const [changing, setChanging] = useState(false);
  const [naming, setNaming] = useState(false);
  const [label, setLabel] = useState(device.label.split(",")[0]);
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-line p-3" data-device={device.role}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 basis-40 font-semibold">
          {device.label}
          <span className="block text-sm font-normal text-soft">{describeRole(device)}</span>
        </p>
        <Badge tone={device.connected ? "good" : "warn"}>{device.connected ? "Connected" : "Not connected"}</Badge>
        {device.role === "overview" && (
          <Button small disabled={!device.connected} title={device.connected ? undefined : "It is not connected"} onClick={onShowName}>
            Show its name
          </Button>
        )}
        {device.role === "overview" && (
          <Button small aria-expanded={changing} onClick={() => setChanging((now) => !now)}>
            {changing ? "Close" : "What it shows"}
          </Button>
        )}
        <Button small aria-expanded={naming} onClick={() => setNaming((now) => !now)}>
          {naming ? "Close" : "Rename"}
        </Button>
        <Button
          small
          variant="danger"
          disabled={busy}
          onClick={() => act({ action: "removeDevice", deviceId: device.id }, { confirm: `Remove ${device.label}? It will have to enter the event code again before it can score.` })}
        >
          Remove
        </Button>
      </div>
      {naming && (
        <form
          className="flex flex-wrap items-end gap-2 rounded-lg bg-raised p-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await act({ action: "renameDevice", deviceId: device.id, label })) setNaming(false);
          }}
        >
          <div className="min-w-0 flex-1 basis-56">
            <label className="label" htmlFor={`deviceName-${device.id}`}>
              Name of this screen
            </label>
            <input id={`deviceName-${device.id}`} className="field" value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} placeholder="TV by the door" required />
          </div>
          <SaveRow changed={label.trim() !== "" && label.trim() !== device.label.split(",")[0]} busy={busy} label="Save the name" onUndo={() => setLabel(device.label.split(",")[0])} />
        </form>
      )}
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
              className={`btn min-w-20 ${chosenRings.includes(number) ? "btn-on" : ""}`}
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
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (view) void act({ action: "setOverviewView", deviceId: device.id, view });
        }}
      >
        <SaveRow className="mt-3" changed={view !== null && JSON.stringify(view) !== JSON.stringify(saved)} busy={busy} label="Save what this screen shows" />
      </form>
    </div>
  );
}
