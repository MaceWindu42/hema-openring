"use client";

// Ring stations: every Raspberry Pi ring station that has reached this
// server, how it is, and its settings, changed from here. The station
// collects a change within a few seconds and applies it itself (see
// src/lib/server/stations.ts). A Wi-Fi password typed here is sent to the
// station once and never shown again. Also: update stations now, restart
// one, ask one for diagnostics, and the older stations and ring screens
// the server knows of that cannot be managed from here.
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { deskBadges } from "@/lib/desk-today";
import type { DeskData } from "@/lib/server/desk";
import type { DeskStation, OtherStation } from "@/lib/server/stations";
import { ROTATIONS, SCREEN_MODELS, SETTING_HELP, type StationChange } from "@/lib/station-settings";
import { agoText, otherWords, restartWords, ringWords, settingsNow, settingsWords, touchscreenChoices, updateAllCount, updateWords } from "@/lib/stations-view";
import { whenText } from "@/lib/updates-view";
import { Badge, Button, ButtonLink, Card, EmptyState, GuideLink, HowThisWorks, LoadingState, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";

const ADDRESS = "/api/desk/stations";

type Message = { tone: "good" | "warn"; text: string };
// onAnswer: an answer the caller shows itself instead of "done" (true when
// it did).
type Send = (body: Record<string, unknown>, options?: { confirm?: string; done?: string; onAnswer?: (answer: View) => boolean }) => Promise<boolean>;
type View = { stations: DeskStation[]; others: OtherStation[]; offered: string | null; now: number; asked?: number; restartRefused?: string };

const UPDATE_RULE = "Stations update when no match is running on their ring. A station in the middle of a match updates as soon as the match ends.";

export function StationsPage({ initial }: { initial: DeskData }) {
  const data = initial;
  const [stations, setStations] = useState<DeskStation[] | null>(null);
  const [others, setOthers] = useState<OtherStation[]>([]);
  const [offered, setOffered] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      if (busyRef.current || document.hidden) return;
      try {
        const answer = await api<View>(ADDRESS, { timeoutMs: 5000 });
        if (stop || busyRef.current) return;
        setStations(answer.stations);
        setOthers(answer.others ?? []);
        setOffered(answer.offered ?? null);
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
      const answer = await api<View>(ADDRESS, { body });
      setStations(answer.stations);
      setOthers(answer.others ?? []);
      setOffered(answer.offered ?? null);
      setNow(answer.now);
      if (options?.onAnswer?.(answer)) return false;
      if (options?.done) setMessage({ tone: "good", text: options.done.replace("{asked}", answer.asked === 1 ? "1 station" : `${answer.asked ?? 0} stations`) });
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
        description="This page is for the Raspberry Pi stations: their Wi-Fi, screens and updates. To see which screens have joined, open Rings and screens."
        actions={
          <>
            <ButtonLink href="/desk/rings">Open Rings and screens</ButtonLink>
            <ButtonLink href="/desk/rings/setup">Set up the rings, step by step</ButtonLink>
          </>
        }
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
          screen. It asks for no code, so a station that has lost this server can always be fixed by whoever is at it. Or change openring.txt on its
          SD card on any computer. A station that loses this server while showing the scorekeeper page offers Station settings itself, in the
          top right corner of its screen, after about half a minute; the scorekeeper page stays open and keeps what was entered.
        </p>
        <p>
          Updates: each station hears within a few seconds that this server holds a newer ring station update, and updates itself within a minute
          or two. {UPDATE_RULE} Update now asks a station to start straight away; it still waits for its match. Stations from before 0.4.0 cannot be
          asked from here: restart them (switch them off and on) and they update themselves.
        </p>
        <p>
          Diagnostics asks a station for a report on how it is (its version, Raspberry Pi model, screens, network, recent log and settings), for
          when something is wrong. Passwords are never in it. It is kept on this server until it restarts, and you can copy it or save it as a
          file to send to whoever helps you.
        </p>
      </HowThisWorks>

      {stations !== null && <UpdateAll stations={stations} offered={offered} send={send} busy={busy} />}

      {stations === null ? (
        <Card title="Stations">
          <LoadingState />
        </Card>
      ) : stations.length === 0 && others.length === 0 ? (
        <Card>
          <EmptyState title="No ring stations yet" icon="station">
            A ring station shows here a few seconds after it reaches this server. Switch one on, on the scoring network. A station from before 0.4.0
            shows here once it has asked this server for its update, which it does when it starts and once an hour.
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
            <StationCard key={station.id} station={station} offered={offered} now={now} send={send} busy={busy} />
          ))}
          {others.length > 0 && <OtherStations others={others} offered={offered} now={now} />}
        </div>
      )}
    </DeskShell>
  );
}

// "Update all stations", shown only while some station has an older
// version than this server's ring station update.
function UpdateAll({ stations, offered, send, busy }: { stations: DeskStation[]; offered: string | null; send: Send; busy: boolean }) {
  const { behind, askable } = updateAllCount(stations, offered);
  if (!offered || behind === 0) return null;
  return (
    <div className="notice notice-warn flex flex-wrap items-center justify-between gap-3" role="status">
      <p className="min-w-0">
        <strong>
          {behind === 1 ? "1 station has" : `${behind} stations have`} an older version than this server&apos;s ring station update, {offered}.
        </strong>
        <span className="block text-sm">{UPDATE_RULE}</span>
      </p>
      {askable > 0 && (
        <Button variant="primary" disabled={busy} onClick={() => void send({ action: "update-all" }, { done: `Asked {asked} to update. ${UPDATE_RULE}` })}>
          Update all stations
        </Button>
      )}
    </div>
  );
}

// Stations that do not report here (from before 0.4.0), and ring screens
// at an address where no station reports.
function OtherStations({ others, offered, now }: { others: OtherStation[]; offered: string | null; now: number }) {
  return (
    <Card title="Other ring stations and screens" description="Known to this server, but not managed from here.">
      <ul className="flex flex-col gap-3">
        {others.map((other) => (
          <li key={other.key} className="rounded-xl border border-line p-3" data-other-station={other.name}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="min-w-0 break-words">{other.name || "Station with no name"}</strong>
              <Badge tone={other.connected ? "good" : "warn"}>{other.connected ? "Connected" : "Not connected"}</Badge>
            </div>
            <dl className="mt-2 grid gap-x-6 gap-y-1 text-base sm:grid-cols-[minmax(10rem,auto)_1fr]">
              <dt className="font-semibold text-soft">Ring</dt>
              <dd className="min-w-0 break-words">{ringWords(other)}</dd>
              <dt className="font-semibold text-soft">Address</dt>
              <dd className="min-w-0 break-words">{other.address}</dd>
              {other.kind === "old" && (
                <>
                  <dt className="font-semibold text-soft">Version</dt>
                  <dd>{other.version}</dd>
                </>
              )}
              <dt className="font-semibold text-soft">Last heard from</dt>
              <dd>{agoText(other.seenAt, now)}</dd>
            </dl>
            <p className="hint mt-2">{otherWords(other, offered)}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

type Editing = "wifi" | "server" | "screens" | "name" | null;

function StationCard({ station, offered, now, send, busy }: { station: DeskStation; offered: string | null; now: number; send: Send; busy: boolean }) {
  const [editing, setEditing] = useState<Editing>(null);
  const [restartRefused, setRestartRefused] = useState<string | null>(null);
  const [report, setReport] = useState<{ text: string; at: number; cut: boolean } | null>(null);
  const [reportProblem, setReportProblem] = useState<string | null>(null);
  const update = updateWords(station, offered);
  const restarting = restartWords(station.restart, now);
  const shown = station.name || "The station";
  const restart = async (anyway: boolean) => {
    setRestartRefused(null);
    await send(
      { action: "restart", stationId: station.id, anyway },
      {
        confirm: anyway
          ? `Restart ${station.name || "this station"} anyway? The match on its ring cannot be scored for about a minute. Entries waiting on its scorekeeper page are kept.`
          : `Restart ${station.name || "this station"}? It stops for about a minute and comes back by itself. Entries waiting on its scorekeeper page are kept.`,
        done: `${shown} restarts within 5 seconds and comes back in about a minute.`,
        onAnswer: (answer) => {
          if (!answer.restartRefused) return false;
          setRestartRefused(answer.restartRefused);
          return true;
        },
      },
    );
  };
  const showReport = async () => {
    setReportProblem(null);
    try {
      setReport(await api<{ text: string; at: number; cut: boolean }>(`${ADDRESS}?diagnostics=${station.id}`, { timeoutMs: 10000 }));
    } catch (problem) {
      setReportProblem(problem instanceof ApiError ? problem.message : "The report could not be fetched. Try again.");
    }
  };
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
        <dd className="min-w-0 break-words">
          <span className="mr-2">{station.version || "Not said"}</span>
          <Badge tone={update.tone}>{update.label}</Badge>
          <span className="block text-sm text-soft" data-update-words>
            {update.text}
          </span>
          {restarting && (
            <span className="block text-sm" role="status">
              {restarting}
            </span>
          )}
        </dd>
        <dt className="font-semibold text-soft">Its own settings screen</dt>
        <dd className="min-w-0 break-words">
          Opens by touch on the station, with no code. Test versions up to 0.4.0-test.6 ask for the code of the last event the station joined.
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
        {update.canUpdateNow && (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => void send({ action: "update", stationId: station.id }, { done: `${shown} starts its update within 5 seconds. ${UPDATE_RULE}` })}
          >
            Update now
          </Button>
        )}
        {station.can.includes("restart") && (
          <Button disabled={busy || !station.connected} onClick={() => void restart(false)}>
            Restart
          </Button>
        )}
        {station.can.includes("diagnostics") && (
          <Button
            disabled={busy || !station.connected}
            onClick={() => void send({ action: "diagnostics", stationId: station.id }, { done: `${shown} sends its diagnostics within a few seconds. Show them below.` })}
          >
            Diagnostics
          </Button>
        )}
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

      {restartRefused && (
        <div className="notice notice-warn mt-3 flex flex-wrap items-center justify-between gap-3" role="alert">
          <p className="min-w-0">{restartRefused} Wait for the match to end, or restart it anyway.</p>
          <div className="flex flex-wrap gap-2">
            <Button small variant="quiet" onClick={() => setRestartRefused(null)}>
              Wait
            </Button>
            <Button small variant="danger" disabled={busy} onClick={() => void restart(true)}>
              Restart anyway
            </Button>
          </div>
        </div>
      )}
      {!station.can.includes("restart") && station.connected && (
        <p className="hint mt-3">This station&apos;s version cannot be restarted or asked for diagnostics from here. Once it has updated, it can.</p>
      )}
      {station.diagnostics && (
        <DiagnosticsPanel station={station} now={now} report={report} problem={reportProblem} onShow={() => void showReport()} onHide={() => setReport(null)} />
      )}

      {editing === "wifi" && <WifiForm station={station} busy={busy} onSave={(wifi) => change({ wifi }, `${name} collects the new Wi-Fi within a few seconds and says here how it went.`)} />}
      {editing === "screens" && <ScreensForm station={station} busy={busy} onSave={(screens) => change(screens, `${name} collects the change within a few seconds.`)} />}
      {editing === "server" && <ServerForm station={station} busy={busy} onSave={(server) => change({ server }, `${name} moves to ${server} within a few seconds.`)} />}
      {editing === "name" && <NameForm station={station} busy={busy} onSave={(hostname) => change({ hostname }, `${name} takes the name ${hostname} within a few seconds.`)} />}
    </Card>
  );
}

// A station's diagnostics: asked, on its way, or ready to read, copy and
// save as a file.
function DiagnosticsPanel({
  station,
  now,
  report,
  problem,
  onShow,
  onHide,
}: {
  station: DeskStation;
  now: number;
  report: { text: string; at: number; cut: boolean } | null;
  problem: string | null;
  onShow: () => void;
  onHide: () => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const diagnostics = station.diagnostics;
  if (!diagnostics) return null;
  const name = station.name || "station";
  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.text);
    } catch {
      // The plain address is not a secure page, where the clipboard is not
      // offered: select the text and copy it the older way.
      box.current?.select();
      document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };
  const download = () => {
    if (!report) return;
    const stamp = new Date(report.at).toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([report.text], { type: "text/plain;charset=utf-8" }));
    link.download = `openring-station-${name}-${stamp}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return (
    <section className="mt-3 flex flex-col gap-3 rounded-xl bg-raised p-4" aria-label={`Diagnostics from ${name}`}>
      <h3 className="text-lg font-bold">Diagnostics</h3>
      {diagnostics.askedAt !== null && (
        <p role="status">{diagnostics.collected ? "The station is putting its report together. It arrives within a few seconds." : "Asked. The station hears it within 5 seconds."}</p>
      )}
      {diagnostics.at !== null && (
        <p>
          Report taken {whenText(new Date(diagnostics.at).toISOString())} ({agoText(diagnostics.at, now)}), {Math.max(1, Math.round(diagnostics.bytes / 1024))} KB.
          Kept on this server until it restarts. Passwords are never in it.
        </p>
      )}
      {problem && (
        <p className="notice notice-warn" role="alert">
          {problem}
        </p>
      )}
      {diagnostics.at !== null && (
        <div className="flex flex-wrap gap-2">
          {report ? (
            <>
              <Button onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</Button>
              <Button onClick={download}>Download as a text file</Button>
              <Button variant="quiet" onClick={onHide}>
                Hide the report
              </Button>
            </>
          ) : (
            <Button onClick={onShow}>Show the report</Button>
          )}
        </div>
      )}
      {report && (
        <>
          {report.at !== diagnostics.at && <p className="hint">A newer report has arrived. Hide this one and show it again to see it.</p>}
          {report.cut && <p className="hint">The report was longer than 256 KB, so its end was left out.</p>}
          <label className="sr-only" htmlFor={`diagnostics-${station.id}`}>
            Diagnostics report
          </label>
          <textarea
            id={`diagnostics-${station.id}`}
            ref={box}
            readOnly
            value={report.text}
            className="field h-96 w-full max-w-full whitespace-pre font-mono text-sm"
            spellCheck={false}
            wrap="off"
          />
        </>
      )}
    </section>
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
