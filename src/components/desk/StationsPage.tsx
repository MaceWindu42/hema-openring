"use client";

// Ring stations: every Raspberry Pi ring station that has reached this
// server, how it is, and its settings, changed from here. The station
// collects a change within a few seconds and applies it itself (see
// src/lib/server/stations.ts). A Wi-Fi password typed here is sent to the
// station once and never shown again.
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { deskBadges } from "@/lib/desk-today";
import type { DeskData } from "@/lib/server/desk";
import type { DeskStation } from "@/lib/server/stations";
import { ROTATIONS, SCREEN_MODELS, SETTING_HELP, type StationChange } from "@/lib/station-settings";
import { agoText, ringWords, settingsNow, settingsWords, touchscreenChoices } from "@/lib/stations-view";
import { Badge, Button, ButtonLink, Card, EmptyState, GuideLink, HowThisWorks, LoadingState, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";

const ADDRESS = "/api/desk/stations";

type Message = { tone: "good" | "warn"; text: string };
type Send = (body: Record<string, unknown>, options?: { confirm?: string; done?: string }) => Promise<boolean>;

export function StationsPage({ initial }: { initial: DeskData }) {
  const data = initial;
  const [stations, setStations] = useState<DeskStation[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      if (busyRef.current || document.hidden) return;
      try {
        const answer = await api<{ stations: DeskStation[]; now: number }>(ADDRESS, { timeoutMs: 5000 });
        if (stop || busyRef.current) return;
        setStations(answer.stations);
        setNow(answer.now);
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) window.location.replace("/sign-in");
      }
    };
    void load();
    // Every 4 seconds, so a change shows as collected soon after it is.
    const timer = setInterval(load, 4000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, []);

  const send: Send = async (body, options) => {
    if (options?.confirm && !window.confirm(options.confirm)) return false;
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const answer = await api<{ stations: DeskStation[]; now: number }>(ADDRESS, { body });
      setStations(answer.stations);
      setNow(answer.now);
      if (options?.done) setMessage({ tone: "good", text: options.done });
      return true;
    } catch (problem) {
      setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="stations" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Ring stations"
        description="The Raspberry Pi computers at the rings. Change a station's Wi-Fi, server address or screens from here, with no keyboard at the station."
      />
      {message && (
        <div className={`notice ${message.tone === "good" ? "notice-good" : "notice-warn"} flex flex-wrap items-center justify-between gap-3`} role={message.tone === "warn" ? "alert" : "status"}>
          <p>{message.text}</p>
          <Button small variant="quiet" onClick={() => setMessage(null)}>
            Close
          </Button>
        </div>
      )}

      <HowThisWorks>
        <p>
          A ring station is a Raspberry Pi with the ready-made OpenRing card, a touchscreen and usually a TV. It shows here once it has reached this
          server, even before anyone has entered the event code on it. A laptop used as a ring is not a ring station and does not show here.
        </p>
        <p>
          A change made here waits on this server until the station collects it, within a few seconds while it is connected. The station checks it
          again, writes it into openring.txt on its SD card (which stays the record of its settings), and says here what came of it. A change of
          touchscreen restarts the station once, which takes about a minute.
        </p>
        <p>
          A new Wi-Fi network is added beside the one the station is on, never in place of it. If the new one is in range, the station tries it; if
          it cannot join it, or cannot reach this server there, it goes back to the one it was on. If it is not in range (the next venue&apos;s, say),
          the station keeps it and joins it by itself when it is.
        </p>
        <p>
          When a station cannot reach this server (the wrong Wi-Fi at a new venue, say), change it on the station itself: tap Station settings on its
          screen. That asks for the event code of the last event the station joined, so a passer-by cannot change it. Or change openring.txt on its
          SD card on any computer.
        </p>
      </HowThisWorks>

      {stations === null ? (
        <Card title="Stations">
          <LoadingState />
        </Card>
      ) : stations.length === 0 ? (
        <Card>
          <EmptyState title="No ring stations yet" icon="station">
            A ring station shows here a few seconds after it reaches this server. Switch one on, on the scoring network. A station from before this
            version shows here once it has updated itself from this server.
          </EmptyState>
          <div className="mt-3 flex justify-center">
            <GuideLink page="setup/4-ring-stations.md" anchor="changing-a-stations-settings">
              Ring stations guide
            </GuideLink>
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {stations.map((station) => (
            <StationCard key={station.id} station={station} now={now} send={send} busy={busy} />
          ))}
        </div>
      )}
    </DeskShell>
  );
}

type Editing = "wifi" | "server" | "screens" | "name" | null;

function StationCard({ station, now, send, busy }: { station: DeskStation; now: number; send: Send; busy: boolean }) {
  const [editing, setEditing] = useState<Editing>(null);
  const status = station.status;
  const name = station.name || "Station with no name";
  const toggle = (what: Editing) => setEditing((open) => (open === what ? null : what));
  const change = async (stationChange: StationChange, done: string) => {
    if (await send({ action: "change", stationId: station.id, change: stationChange }, { done })) setEditing(null);
  };

  return (
    <Card
      title={name}
      description={station.connected ? `Connected, heard from ${agoText(station.lastSeenAt, now)}.` : `Not connected. Last heard from ${agoText(station.lastSeenAt, now)}.`}
      actions={<Badge tone={station.connected ? "good" : "warn"}>{station.connected ? "Connected" : "Not connected"}</Badge>}
      data-station={station.name}
    >
      <dl className="grid gap-x-6 gap-y-2 text-base sm:grid-cols-[minmax(10rem,auto)_1fr]">
        <dt className="font-semibold text-soft">Ring</dt>
        <dd className="min-w-0 break-words">
          {ringWords(station)}
          <span className="block text-sm text-soft">To change it, tap Change ring on the station&apos;s own screen.</span>
        </dd>
        <dt className="font-semibold text-soft">Network</dt>
        <dd className="min-w-0 break-words">
          {status.addresses.length > 0 ? status.addresses.map((item) => `${item.address} (${item.how})`).join(", ") : station.address}
        </dd>
        <dt className="font-semibold text-soft">Server address it uses</dt>
        <dd className="min-w-0 break-words">{status.server || "Not said"}</dd>
        <dt className="font-semibold text-soft">Screens found</dt>
        <dd className="min-w-0 break-words">
          {status.screens.length > 0 ? status.screens.join(", ") : "None"}
          {status.touchscreen && <span className="block text-sm text-soft">Scorekeeper page on {status.touchscreen}{status.tvScreen ? `, scoreboard on ${status.tvScreen}` : ""}.</span>}
          <span className="block text-sm text-soft">Touch: {status.touchDevices.length > 0 ? status.touchDevices.join(", ") : "no touch device found"}.</span>
        </dd>
        {settingsWords(status).map((item) => (
          <div key={item.term} className="contents">
            <dt className="font-semibold text-soft">{item.term}</dt>
            <dd className="min-w-0 break-words">{item.value}</dd>
          </div>
        ))}
        <dt className="font-semibold text-soft">Version</dt>
        <dd>{station.version || "Not said"}</dd>
        <dt className="font-semibold text-soft">Its own settings screen</dt>
        <dd className="min-w-0 break-words">
          {station.hasEventCode ? "Asks for this event's code before changing anything." : "Has not joined this event yet: it asks for the code of the last event it joined, or none if it never joined one."}
        </dd>
      </dl>

      {station.waiting && (
        <div className="notice mt-4 flex flex-wrap items-center justify-between gap-3 border-info" role="status">
          <p className="min-w-0">
            <strong>Waiting for the station to collect:</strong> {station.waiting.words.join("; ")}.
            <span className="block text-sm text-soft">
              {station.connected ? "It collects it within a few seconds." : "It collects it when it is connected again."} Asked by {station.waiting.by || "the organiser"},{" "}
              {agoText(station.waiting.at, now)}.
            </span>
          </p>
          <Button small disabled={busy} onClick={() => void send({ action: "cancel", stationId: station.id }, { done: "The change was taken back." })}>
            Take the change back
          </Button>
        </div>
      )}
      {!station.waiting && station.result && (
        <p className={`notice mt-4 ${station.result.ok ? "notice-good" : "notice-warn"}`} role="status">
          <strong>{station.result.fromDesk ? "The last change from here:" : "Changed on the station itself:"}</strong> {station.result.text}{" "}
          <span className="text-sm text-soft">({agoText(station.result.at, now)})</span>
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button aria-expanded={editing === "wifi"} onClick={() => toggle("wifi")}>
          {editing === "wifi" ? "Close" : "Change the Wi-Fi"}
        </Button>
        <Button aria-expanded={editing === "screens"} onClick={() => toggle("screens")}>
          {editing === "screens" ? "Close" : "Change the screens"}
        </Button>
        <Button aria-expanded={editing === "server"} onClick={() => toggle("server")}>
          {editing === "server" ? "Close" : "Change the server address"}
        </Button>
        <Button aria-expanded={editing === "name"} onClick={() => toggle("name")}>
          {editing === "name" ? "Close" : "Rename"}
        </Button>
        <ButtonLink href="/desk/rings">Rings and screens</ButtonLink>
        <Button
          variant="danger"
          disabled={busy}
          onClick={() =>
            void send(
              { action: "forget", stationId: station.id },
              { confirm: `Forget ${name}? Only for a station that is gone for good: if it reaches this server again, it shows here again as new.`, done: `${name} was forgotten.` },
            )
          }
        >
          Forget
        </Button>
      </div>

      {editing === "wifi" && <WifiForm station={station} busy={busy} onSave={(wifi) => change({ wifi }, `${name} collects the new Wi-Fi within a few seconds and says here how it went.`)} />}
      {editing === "screens" && <ScreensForm station={station} busy={busy} onSave={(screens) => change(screens, `${name} collects the change within a few seconds.`)} />}
      {editing === "server" && <ServerForm station={station} busy={busy} onSave={(server) => change({ server }, `${name} moves to ${server} within a few seconds.`)} />}
      {editing === "name" && <NameForm station={station} busy={busy} onSave={(hostname) => change({ hostname }, `${name} takes the name ${hostname} within a few seconds.`)} />}
    </Card>
  );
}

function FormBox({ title, children, onSubmit }: { title: string; children: React.ReactNode; onSubmit: () => void }) {
  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-xl bg-raised p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <h3 className="text-lg font-bold">{title}</h3>
      {children}
    </form>
  );
}

function WifiForm({ station, busy, onSave }: { station: DeskStation; busy: boolean; onSave: (wifi: { name: string; password: string; country: string }) => void }) {
  const now = settingsNow(station.status);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState(now.wifiCountry);
  const id = `wifi-${station.id}`;
  return (
    <FormBox title="Change the Wi-Fi" onSubmit={() => onSave({ name, password, country })}>
      <p className="hint">
        Now on: <strong>{station.status.wifi || "no Wi-Fi (a cable, or not connected)"}</strong>. The station keeps that network until it has joined
        the new one, and goes back to it if it cannot join the new one or cannot reach this server there.
      </p>
      <div>
        <label className="label" htmlFor={`${id}-name`}>
          Network name
        </label>
        <input id={`${id}-name`} className="field max-w-md" value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required autoComplete="off" spellCheck={false} />
        <p className="hint">{SETTING_HELP.wifi}</p>
      </div>
      <div>
        <label className="label" htmlFor={`${id}-password`}>
          Password
        </label>
        <input
          id={`${id}-password`}
          className="field max-w-md"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          maxLength={63}
          required
          autoComplete="new-password"
        />
        <p className="hint">{SETTING_HELP.wifiPassword}</p>
      </div>
      <div>
        <label className="label" htmlFor={`${id}-country`}>
          Country
        </label>
        <input
          id={`${id}-country`}
          className="field w-24 uppercase"
          value={country}
          onChange={(event) => setCountry(event.target.value.toUpperCase())}
          maxLength={2}
          pattern="[A-Za-z]{2}"
          required
          autoComplete="off"
        />
        <p className="hint">{SETTING_HELP.wifiCountry}</p>
      </div>
      <div>
        <Button type="submit" variant="primary" disabled={busy || !name || password.length < 8 || country.length !== 2}>
          Send the new Wi-Fi to the station
        </Button>
      </div>
    </FormBox>
  );
}

function ScreensForm({ station, busy, onSave }: { station: DeskStation; busy: boolean; onSave: (change: StationChange) => void }) {
  const now = settingsNow(station.status);
  const [screen, setScreen] = useState<string>(now.screen);
  const [connector, setConnector] = useState<string>(now.screenConnector);
  const [touchscreen, setTouchscreen] = useState<string>(now.touchscreen);
  const [rotation, setRotation] = useState<string>(now.rotation);
  const [rotationTouched, setRotationTouched] = useState(false);
  const [tv, setTv] = useState<string>(now.tv);
  const id = `screens-${station.id}`;
  const model = SCREEN_MODELS.find((item) => item.value === screen);
  const changes: StationChange = {};
  if (screen !== now.screen) changes.screen = screen as StationChange["screen"];
  if (connector !== now.screenConnector) changes.screenConnector = connector as "0" | "1";
  if (touchscreen !== now.touchscreen) changes.touchscreen = touchscreen;
  if (rotation !== now.rotation) changes.rotation = rotation as StationChange["rotation"];
  if (tv !== now.tv) changes.tv = tv as "on" | "off";
  const changed = Object.keys(changes).length > 0;
  return (
    <FormBox title="Change the screens" onSubmit={() => changed && onSave(changes)}>
      <div>
        <label className="label" htmlFor={`${id}-model`}>
          Touchscreen
        </label>
        <select
          id={`${id}-model`}
          className="field max-w-md"
          value={screen}
          onChange={(event) => {
            setScreen(event.target.value);
            // Each screen comes the right way round with its own turn.
            const suggested = SCREEN_MODELS.find((item) => item.value === event.target.value)?.rotation;
            if (suggested && !rotationTouched) setRotation(suggested);
          }}
        >
          {SCREEN_MODELS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <p className="hint">
          {model?.detail} {SETTING_HELP.screen}
        </p>
      </div>
      <fieldset>
        <legend className="label">Ribbon cable socket</legend>
        <div className="flex flex-wrap gap-2">
          {(["1", "0"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={connector === value} className={`btn ${connector === value ? "btn-on" : ""}`} onClick={() => setConnector(value)}>
              {value === "1" ? "1 (CAM/DISP 1)" : "0 (CAM/DISP 0)"}
            </button>
          ))}
        </div>
        <p className="hint">{SETTING_HELP.screenConnector}</p>
      </fieldset>
      <div>
        <label className="label" htmlFor={`${id}-touch`}>
          Scorekeeper screen
        </label>
        <select id={`${id}-touch`} className="field max-w-md" value={touchscreen} onChange={(event) => setTouchscreen(event.target.value)}>
          {touchscreenChoices(station.status, now.touchscreen).map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <p className="hint">{SETTING_HELP.touchscreen}</p>
      </div>
      <div>
        <label className="label" htmlFor={`${id}-rotation`}>
          Which way round the picture is
        </label>
        <select
          id={`${id}-rotation`}
          className="field max-w-md"
          value={rotation}
          onChange={(event) => {
            setRotation(event.target.value);
            setRotationTouched(true);
          }}
        >
          {ROTATIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <p className="hint">{SETTING_HELP.rotation}</p>
      </div>
      <fieldset>
        <legend className="label">TV</legend>
        <div className="flex flex-wrap gap-2">
          {(["on", "off"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={tv === value} className={`btn ${tv === value ? "btn-on" : ""}`} onClick={() => setTv(value)}>
              {value === "on" ? "Shows the scoreboard" : "Off"}
            </button>
          ))}
        </div>
        <p className="hint">{SETTING_HELP.tv}</p>
      </fieldset>
      <div>
        <Button type="submit" variant="primary" disabled={busy || !changed}>
          {changed ? "Send the change to the station" : "Nothing changed yet"}
        </Button>
      </div>
    </FormBox>
  );
}

function ServerForm({ station, busy, onSave }: { station: DeskStation; busy: boolean; onSave: (server: string) => void }) {
  const [server, setServer] = useState(station.status.server);
  const id = `server-${station.id}`;
  return (
    <FormBox title="Change the server address" onSubmit={() => onSave(server)}>
      <div>
        <label className="label" htmlFor={id}>
          Server address
        </label>
        <input id={id} className="field max-w-md" value={server} onChange={(event) => setServer(event.target.value)} required autoComplete="off" spellCheck={false} inputMode="url" />
        <p className="hint">{SETTING_HELP.server}</p>
        <p className="hint">If that is another server, the station moves there and stops showing on this page.</p>
      </div>
      <div>
        <Button type="submit" variant="primary" disabled={busy || !server.trim() || server.trim() === station.status.server}>
          Send the address to the station
        </Button>
      </div>
    </FormBox>
  );
}

function NameForm({ station, busy, onSave }: { station: DeskStation; busy: boolean; onSave: (hostname: string) => void }) {
  const [name, setName] = useState(station.name);
  const id = `name-${station.id}`;
  return (
    <FormBox title="Rename the station" onSubmit={() => onSave(name)}>
      <div>
        <label className="label" htmlFor={id}>
          Name on the network
        </label>
        <input id={id} className="field max-w-xs" value={name} onChange={(event) => setName(event.target.value)} maxLength={63} required autoComplete="off" spellCheck={false} />
        <p className="hint">{SETTING_HELP.hostname} Write the same name on the station&apos;s case.</p>
      </div>
      <div>
        <Button type="submit" variant="primary" disabled={busy || !name.trim() || name.trim() === station.name}>
          Send the name to the station
        </Button>
      </div>
    </FormBox>
  );
}
