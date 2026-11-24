"use client";

// The organiser's desk: everything needed to run the event from one page.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_NAME, APP_VERSION } from "@/lib/app";
import { ApiError, api } from "@/lib/client/api";
import { StillWorking } from "@/lib/client/still-working";
import type { OverviewView } from "@/lib/overview-view";
import { clockTime } from "@/lib/queue";
import type { DeskData } from "@/lib/server/desk";
import { DEFAULT_FORMAT, FORMATS } from "@/lib/tournament/formats";
import { Logo } from "../Logo";
import { Looks } from "./Looks";
import { People } from "./People";
import { WebsiteLink } from "./WebsiteLink";

type Message = { tone: "good" | "warn"; text: string };
type Act = (body: Record<string, unknown>, options?: { confirm?: string }) => Promise<boolean>;

export function Desk({ initial }: { initial: DeskData }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState("");
  const busyRef = useRef(false);
  const router = useRouter();

  useEffect(() => {
    // The address ring screens should open is this page's own address, so
    // no host name is ever written into the app.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
  }, []);

  // Keep the device list and live scores fresh.
  useEffect(() => {
    const timer = setInterval(async () => {
      if (busyRef.current || document.hidden) return;
      try {
        const fresh = await api<DeskData>("/api/desk", { timeoutMs: 5000 });
        if (!busyRef.current) setData(fresh);
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) router.replace("/sign-in");
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [router]);

  const act: Act = useCallback(async (body, options) => {
    if (options?.confirm && !window.confirm(options.confirm)) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await api<{ message: string | null; data: DeskData }>("/api/desk", { body, heavy: true });
      setData(result.data);
      setMessage(result.message ? { tone: "good", text: result.message } : null);
      return true;
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 401) {
        router.replace("/sign-in");
        return false;
      }
      setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [router]);

  const signOut = async () => {
    await api("/api/auth/sign-out", { method: "POST", body: {} }).catch(() => null);
    router.replace("/sign-in");
  };

  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(origin);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 pb-24 sm:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          {data.tournament.logo && <Logo src={data.tournament.logo} className="h-16 max-w-28" />}
          <div className="min-w-0">
            <p className="text-lg font-semibold text-soft">{APP_NAME}: organiser desk</p>
            <h1 className="break-words text-4xl font-bold">{data.tournament.name}</h1>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-base text-soft">Signed in as {data.organiser}</p>
          <button type="button" className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <StillWorking busy={busy} />

      {message && (
        <div
          className={`notice sticky top-2 z-10 flex items-start justify-between gap-3 bg-panel ${message.tone === "good" ? "notice-good" : "notice-warn"}`}
          role={message.tone === "warn" ? "alert" : "status"}
        >
          <p>{message.text}</p>
          <button type="button" className="btn btn-small shrink-0" onClick={() => setMessage(null)}>
            OK
          </button>
        </div>
      )}

      <nav className="flex flex-wrap gap-3" aria-label="Desk pages">
        <a className="btn btn-primary" href="/desk/check-in">
          Check-in and gear
        </a>
        <a className="btn btn-primary" href="/desk/planner">
          Day planner
        </a>
      </nav>

      {data.liveClashes.map((clash) => (
        <p key={clash} className="notice notice-warn" role="alert">
          {clash}
        </p>
      ))}

      <TryIt data={data} act={act} busy={busy} />
      <RingScreens data={data} act={act} busy={busy} origin={origin} local={local} />
      <Matches data={data} act={act} busy={busy} />
      <People
        data={data}
        act={act}
        busy={busy}
        onSaved={(fresh, text) => {
          setData(fresh);
          setMessage({ tone: "good", text });
        }}
      />
      <Divisions data={data} act={act} busy={busy} />
      <Looks data={data} act={act} busy={busy} />
      <RuleSets data={data} act={act} busy={busy} />
      <Settings data={data} act={act} busy={busy} />
      <WebsiteLink />

      <section className="card">
        <h2 className="text-2xl font-bold">Backup</h2>
        <p className="mt-2 text-base text-soft">
          Everything is kept in one data file. Download a copy to a USB stick during the event and again at the end. To put a copy
          back, stop the app and replace the file named scoring.db in the data folder.
        </p>
        <a className="btn mt-4" href="/api/desk/backup">
          Download a backup copy
        </a>
      </section>

      <footer className="text-base text-soft">
        {APP_NAME} version {APP_VERSION}
      </footer>
    </main>
  );
}

interface SectionProps {
  data: DeskData;
  act: Act;
  busy: boolean;
}

function TryIt({ data, act, busy }: SectionProps) {
  return (
    <section className="card border-accent">
      <h2 className="text-2xl font-bold">Try it with a made-up tournament</h2>
      {data.demoLoaded ? (
        <>
          <p className="mt-2 text-base text-soft">
            The made-up tournament is loaded: twelve invented fighters in two divisions, with matches on rings 1, 2 and 3. Open a
            scorekeeper for each ring in its own browser window, and the overview in another. Start the clock on ring 1 and score
            a match: the scoreboard and the overview follow as you go.
          </p>
          <p className="mt-2 text-base text-soft">
            Three fighters are in both divisions. While Marit Solberg is fighting on ring 1, ring 2 passes over her match there and
            offers the next one instead. Tap Not here beside a name to see the final call.
          </p>
          <p className="mt-2 text-base text-soft">
            To try a whole division, open its page below: draw the pools, put their matches on the rings, score them (or fill a pool
            with made-up results), confirm who advances, and play the bracket to the final. The matches already on the rings were
            added by hand for scoring straight away, and count towards no pool.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {data.divisions
              .filter((division) => division.isDemo)
              .map((division) => (
                <a key={division.id} className="btn btn-primary" href={`/desk/division/${division.id}`}>
                  Run {division.name}
                </a>
              ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[1, 2, 3]
              .filter((number) => number <= data.tournament.ringCount)
              .map((number) => (
                <div key={number} className="flex flex-col gap-2">
                  <a className="btn btn-primary" href={`/start?ring=${number}`} target="_blank" rel="noreferrer">
                    Open the ring {number} scorekeeper
                  </a>
                  <a className="btn" href={`/ring/${number}/board`} target="_blank" rel="noreferrer">
                    Ring {number} scoreboard
                  </a>
                </div>
              ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            <a className="btn btn-primary" href="/overview" target="_blank" rel="noreferrer">
              Open the overview screen
            </a>
            <a className="btn btn-primary" href="/live" target="_blank" rel="noreferrer">
              Open the live page for phones
            </a>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() =>
                act(
                  { action: "clearDemo" },
                  { confirm: "Clear the made-up tournament? Its fighters, matches and any scores entered for them are removed. Real fighters and matches are not touched." },
                )
              }
            >
              Clear the made-up tournament
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-base text-soft">
            Adds twelve invented fighters in two divisions, with matches on three rings, so you can see how scoring, the overview
            screen and the live page work with no ring hardware. The event is given three rings if it has fewer. Everything it adds
            is marked as made up and one button clears it again.
          </p>
          <button type="button" className="btn btn-primary mt-4" disabled={busy} onClick={() => act({ action: "loadDemo" })}>
            Load the made-up tournament
          </button>
        </>
      )}
    </section>
  );
}

function RingScreens({ data, act, busy, origin, local }: SectionProps & { origin: string; local: boolean }) {
  const rings = Array.from({ length: data.tournament.ringCount }, (_, index) => index + 1);
  const describeRole = (device: DeskData["devices"][number]) =>
    device.role === "ring"
      ? device.ringNumbers.length > 1
        ? `Rings ${device.ringNumbers.slice(0, -1).join(", ")} and ${device.ringNumbers[device.ringNumbers.length - 1]}`
        : `Ring ${device.ringNumbers[0] ?? device.ringNumber}`
      : device.role === "overview"
        ? "Overview screen"
        : "Has not chosen yet";

  return (
    <section className="card">
      <h2 className="text-2xl font-bold">Ring screens</h2>
      <p className="mt-2 text-base text-soft">
        On each ring&apos;s touchscreen, open the start-up address and enter the event code. The screen then asks which ring it is.
      </p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-line p-4">
          <dt className="text-sm font-semibold text-soft">Start-up address for ring screens</dt>
          <dd className="mt-1 break-all text-xl font-bold">{origin ? `${origin}/start` : "/start"}</dd>
          {local && (
            <p className="hint">
              That address only works on this computer. Other devices on the network use this computer&apos;s network address in
              place of &quot;localhost&quot;, with the same number after the colon.
            </p>
          )}
        </div>
        <div className="rounded-xl border border-line p-4">
          <dt className="text-sm font-semibold text-soft">Event code</dt>
          <dd className="mt-1 text-3xl font-black tracking-widest">{data.tournament.eventCode}</dd>
          <p className="hint">Change it under Event settings, lower on this page.</p>
        </div>
      </dl>

      <h3 className="mt-6 text-xl font-bold">Each ring now</h3>
      <div className="mt-3 flex flex-col gap-2">
        {rings.map((number) => {
          const status = data.rings.find((ring) => ring.number === number)?.status;
          return (
            <div key={number} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line p-3" data-ring-status={number}>
              <p className="w-20 text-lg font-bold">Ring {number}</p>
              {status && (
                <>
                  <p className={`w-44 font-semibold ${status.connectedScreens > 0 ? "text-good" : status.screens > 0 ? "text-warn" : "text-soft"}`}>
                    {status.screens === 0
                      ? "No screen yet"
                      : status.connectedScreens === 0
                        ? "Screen not connected"
                        : status.connectedScreens === 1
                          ? "1 screen connected"
                          : `${status.connectedScreens} screens connected`}
                  </p>
                  <p className="min-w-52 flex-1">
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
                      <span className="text-warn">Waiting for a fighter who is on another ring</span>
                    ) : (
                      <span className="text-soft">Nothing waiting</span>
                    )}
                  </p>
                  <p className="w-28 text-soft">{status.waiting === 1 ? "1 waiting" : `${status.waiting} waiting`}</p>
                </>
              )}
              <div className="flex w-full flex-wrap gap-2">
                <a className="btn btn-small" href={`/start?ring=${number}`} target="_blank" rel="noreferrer">
                  Scorekeeper on this computer
                </a>
                <a className="btn btn-small" href={`/ring/${number}/board`} target="_blank" rel="noreferrer">
                  Scoreboard
                </a>
              </div>
            </div>
          );
        })}
      </div>

      <h3 className="mt-6 text-xl font-bold">Screens for everyone</h3>
      <p className="mt-2 text-base text-soft">These only show. They need no code and cannot change a score.</p>
      <dl className="mt-3 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-line p-4">
          <dt className="text-sm font-semibold text-soft">Overview screen, for a TV away from the rings</dt>
          <dd className="mt-1 break-all text-xl font-bold">{origin ? `${origin}/overview` : "/overview"}</dd>
          <p className="hint">Every ring at once. It turns its own pages and needs no clicks. A ring screen can also choose Overview screen at start-up.</p>
          <a className="btn btn-small mt-3" href="/overview" target="_blank" rel="noreferrer">
            Open the overview
          </a>
        </div>
        <div className="rounded-xl border border-line p-4">
          <dt className="text-sm font-semibold text-soft">Live page, for spectators&apos; and fighters&apos; phones</dt>
          <dd className="mt-1 break-all text-xl font-bold">{origin ? `${origin}/live` : "/live"}</dd>
          <p className="hint">
            Scores, what is up next, results and Find a fighter. Put this address on a poster by the door.
            {local ? " Use this computer's network address in place of \"localhost\" on the poster." : ""}
          </p>
          <a className="btn btn-small mt-3" href="/live" target="_blank" rel="noreferrer">
            Open the live page
          </a>
        </div>
      </dl>

      <h3 className="mt-6 text-xl font-bold">Screens that have entered the code</h3>
      {data.ringClashes.map((number) => (
        <p key={number} className="notice notice-warn mt-3" role="alert">
          More than one screen is set as ring {number}. Scores entered on either will count. If one of them has been replaced or is
          set wrongly, remove it from this list or change its ring on the screen itself.
        </p>
      ))}
      {data.devices.length === 0 ? (
        <p className="mt-3 text-base text-soft">None yet. A screen appears here as soon as it enters the event code.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {data.devices.map((device) => (
            <li key={device.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line p-3" data-device={device.role}>
              <p className="min-w-40 flex-1 font-semibold">{device.label}</p>
              <p className="w-40">{describeRole(device)}</p>
              <p className={`w-36 font-semibold ${device.connected ? "text-good" : "text-warn"}`}>
                {device.connected ? "Connected" : "Not connected"}
              </p>
              <button
                type="button"
                className="btn btn-small"
                disabled={busy}
                onClick={() =>
                  act(
                    { action: "removeDevice", deviceId: device.id },
                    { confirm: `Remove ${device.label}? It will have to enter the event code again before it can score.` },
                  )
                }
              >
                Remove
              </button>
              {device.role === "overview" && <OverviewScreenSettings key={JSON.stringify(device.overviewView)} device={device} data={data} act={act} busy={busy} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type OverviewChoice = OverviewView["show"];

// What one overview screen shows, set from here so nobody needs a keyboard
// at the TV. The screen picks a change up within a few seconds.
function OverviewScreenSettings({ device, data, act, busy }: SectionProps & { device: DeskData["devices"][number] }) {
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
    <div className="w-full rounded-lg bg-raised p-3" data-overview-settings>
      <p className="text-base">
        <span className="text-soft">Shows now: </span>
        <span className="font-semibold">{device.overviewText}</span>
      </p>
      <label className="label mt-2" htmlFor={id}>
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
              className={`btn min-w-24 ${chosenRings.includes(number) ? "btn-primary" : ""}`}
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
      <button
        type="button"
        className="btn mt-3"
        disabled={busy || !view || JSON.stringify(view) === JSON.stringify(saved)}
        onClick={() => view && act({ action: "setOverviewView", deviceId: device.id, view })}
      >
        Save what this screen shows
      </button>
    </div>
  );
}

function Matches({ data, act, busy }: SectionProps) {
  const [ringNumber, setRingNumber] = useState(1);
  const [eventId, setEventId] = useState("");
  const [redFighterId, setRed] = useState("");
  const [blueFighterId, setBlue] = useState("");
  const division = eventId || data.divisions[0]?.id || "";
  const corners = data.looks.divisions.find((item) => item.id === division)?.look ?? data.looks.event;

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const done = await act({
      action: "addMatch",
      ringNumber: Math.min(ringNumber, data.tournament.ringCount),
      eventId: division,
      redFighterId,
      blueFighterId,
    });
    if (done) {
      setRed("");
      setBlue("");
    }
  };

  return (
    <section className="card">
      <h2 className="text-2xl font-bold">Matches</h2>
      <p className="mt-2 text-base text-soft">
        Each ring fights its matches in the order shown. A new match goes to the end of its ring&apos;s list. A match that is waiting
        can go up or down the list, or to another ring. A match that is on now stays where it is. If a match needs a fighter who is
        in a match on another ring, or is still resting after a fight, its ring passes over it for now and it keeps its place.{" "}
        <strong>Put on now</strong> makes a match the next one on its ring, rested or not. Pool and bracket matches are made on each
        division&apos;s own page and turn up here by themselves.
      </p>

      {data.rings.map((ring) => (
        <div key={ring.number} className="mt-4">
          <h3 className="text-xl font-bold">Ring {ring.number}</h3>
          {ring.matches.length === 0 ? (
            <p className="mt-1 text-base text-soft">No matches yet.</p>
          ) : (
            <ol className="mt-2 flex flex-col gap-2">
              {ring.matches.map((match, index) => (
                <li key={match.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line p-3">
                  <p className="w-8 text-soft">{index + 1}.</p>
                  <p className="min-w-52 flex-1">
                    <span className="font-semibold">{match.red}</span> <span className="text-soft">({match.corners.red.toLowerCase()}) against</span>{" "}
                    <span className="font-semibold">{match.blue}</span> <span className="text-soft">({match.corners.blue.toLowerCase()})</span>
                    <span className="block text-sm text-soft">
                      {match.division}
                      {match.stage ? `, ${match.stage}` : ""}
                    </span>
                  </p>
                  <p className="digits w-24 font-semibold">{match.score ? `${match.score.red} to ${match.score.blue}` : ""}</p>
                  <p
                    className={`w-24 font-semibold ${match.status === "on now" ? "text-accent" : match.status === "finished" ? "text-soft" : ""}`}
                  >
                    {match.status === "finished" ? "Finished" : match.status === "on now" ? "On now" : match.status === "next" ? "Next" : "Waiting"}
                  </p>
                  {match.canMove && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="btn btn-small"
                        disabled={busy || !match.canMoveUp}
                        aria-label={`Move ${match.red} against ${match.blue} up the list`}
                        onClick={() => act({ action: "shiftMatch", matchId: match.id, direction: "up" })}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="btn btn-small"
                        disabled={busy || !match.canMoveDown}
                        aria-label={`Move ${match.red} against ${match.blue} down the list`}
                        onClick={() => act({ action: "shiftMatch", matchId: match.id, direction: "down" })}
                      >
                        Down
                      </button>
                      {match.canPutOnNow && (
                        <button
                          type="button"
                          className="btn btn-small"
                          disabled={busy}
                          onClick={() => act({ action: "putMatchOnNow", matchId: match.id })}
                        >
                          Put on now
                        </button>
                      )}
                      {data.rings.length > 1 && (
                        <>
                          <label className="sr-only" htmlFor={`move-${match.id}`}>
                            Move {match.red} against {match.blue} to another ring
                          </label>
                          <select
                            id={`move-${match.id}`}
                            className="field w-40"
                            value=""
                            disabled={busy}
                            onChange={(event) => {
                              if (event.target.value) void act({ action: "moveMatch", matchId: match.id, ringNumber: Number(event.target.value) });
                            }}
                          >
                            <option value="">Move to ring</option>
                            {data.rings
                              .filter((other) => other.number !== ring.number)
                              .map((other) => (
                                <option key={other.number} value={other.number}>
                                  Ring {other.number}
                                </option>
                              ))}
                          </select>
                        </>
                      )}
                    </div>
                  )}
                  {match.canRemove ? (
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={busy}
                      onClick={() => act({ action: "removeMatch", matchId: match.id }, { confirm: "Remove this match from the list?" })}
                    >
                      Remove
                    </button>
                  ) : match.canReopen ? (
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={busy}
                      onClick={() =>
                        act(
                          { action: "reopenMatch", matchId: match.id },
                          {
                            confirm:
                              "Reopen this match? Its result is set aside and it goes back on the ring's scorekeeper screen as the match on now, so it can be carried on and confirmed again. The earlier result stays in the match record.",
                          },
                        )
                      }
                    >
                      Reopen
                    </button>
                  ) : (
                    <span className="w-[5.5rem]" />
                  )}
                  {match.ending && (
                    <p className="w-full text-sm text-soft">
                      {match.ending}.{match.note ? ` Private note: ${match.note}` : ""}
                    </p>
                  )}
                  {match.call && <p className="w-full text-sm font-semibold text-accent">{match.call}. The call is showing on the overview and the live page.</p>}
                  {match.waitingFor && (
                    <p className="w-full text-sm text-warn">
                      {match.restingUntil !== null ? `${match.waitingFor}, until ${clockTime(match.restingUntil)}` : match.waitingFor}. This
                      match keeps its place.
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}

      <h3 className="mt-6 text-xl font-bold">Add a match</h3>
      {data.fighters.length < 2 ? (
        <p className="mt-1 text-base text-soft">Add at least two fighters first, under Fighters below.</p>
      ) : (
        <form className="mt-3 grid gap-4 sm:grid-cols-2" onSubmit={add}>
          <div>
            <label className="label" htmlFor="matchRing">
              Ring
            </label>
            <select id="matchRing" className="field" value={ringNumber} onChange={(event) => setRingNumber(Number(event.target.value))}>
              {data.rings.map((ring) => (
                <option key={ring.number} value={ring.number}>
                  Ring {ring.number}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="matchDivision">
              Division
            </label>
            <select id="matchDivision" className="field" value={division} onChange={(event) => setEventId(event.target.value)}>
              {data.divisions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="matchRed">
              {corners.red.name} fighter
            </label>
            <FighterSelect id="matchRed" fighters={data.fighters} value={redFighterId} onChange={setRed} />
          </div>
          <div>
            <label className="label" htmlFor="matchBlue">
              {corners.blue.name} fighter
            </label>
            <FighterSelect id="matchBlue" fighters={data.fighters} value={blueFighterId} onChange={setBlue} />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="btn btn-primary" disabled={busy || !redFighterId || !blueFighterId}>
              Add the match
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function FighterSelect({
  id,
  fighters,
  value,
  onChange,
}: {
  id: string;
  fighters: DeskData["fighters"];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <select id={id} className="field" value={value} onChange={(event) => onChange(event.target.value)} required>
      <option value="">Choose a fighter</option>
      {fighters.map((fighter) => (
        <option key={fighter.id} value={fighter.id}>
          {fighter.name}
          {fighter.club ? ` (${fighter.club})` : ""}
        </option>
      ))}
    </select>
  );
}

function Divisions({ data, act, busy }: SectionProps) {
  const [name, setName] = useState("");
  const [ruleSetId, setRuleSetId] = useState("");
  const [format, setFormat] = useState<string>(DEFAULT_FORMAT);
  const chosen = ruleSetId || data.ruleSets[0]?.id || "";

  return (
    <section className="card">
      <h2 className="text-2xl font-bold">Divisions</h2>
      <p className="mt-2 text-base text-soft">
        A division is one competition within the event, such as open longsword. Each has a rule set. Changing it affects matches
        that have not started. Matches already started or finished keep the rules they were fought under. Each division also says
        how much the scorekeeper enters for a hit, to suit how the referees call. The points are the same either way. Each division
        has its own page, where its pools are drawn and its bracket is run.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {data.divisions.map((division) => (
          <li key={division.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line p-3">
            <p className="min-w-40 flex-1 font-semibold">
              {division.name}
              {division.isDemo && <span className="ml-2 rounded-full border border-accent px-2 text-sm font-normal text-accent">made up</span>}
              <span className="block text-sm font-normal text-soft">
                {division.fighters === 1 ? "1 fighter" : `${division.fighters} fighters`},{" "}
                {division.matches === 1 ? "1 match" : `${division.matches} matches`}
              </span>
              <span className="block text-sm font-normal text-soft">
                {division.format}. {division.progress}.
              </span>
              <span className="block text-sm font-normal text-soft" data-check-in-counts={division.id}>
                Entered {division.checkIn.entered}, checked in {division.checkIn.checkedIn}, gear passed {division.checkIn.gearPassed}
              </span>
            </p>
            <a className="btn btn-small btn-primary" href={`/desk/division/${division.id}`} data-division-link={division.id}>
              Pools and bracket
            </a>
            <label className="sr-only" htmlFor={`rules-${division.id}`}>
              Rule set for {division.name}
            </label>
            <select
              id={`rules-${division.id}`}
              className="field w-full sm:w-80"
              value={division.ruleSetId}
              disabled={busy}
              onChange={(event) => act({ action: "setDivisionRuleSet", eventId: division.id, ruleSetId: event.target.value })}
            >
              {data.ruleSets.map((rules) => (
                <option key={rules.id} value={rules.id}>
                  {rules.name} (version {rules.version})
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor={`level-${division.id}`}>
              What the scorekeeper records in {division.name}
            </label>
            <select
              id={`level-${division.id}`}
              className="field w-full sm:w-64"
              value={division.recordingLevel}
              disabled={busy}
              onChange={(event) => act({ action: "setDivisionRecording", eventId: division.id, level: event.target.value })}
            >
              <option value="points">Scorekeeper records: points only</option>
              <option value="priority">Scorekeeper records: the call (such as high or low)</option>
              {division.hasTargets && <option value="detail">Scorekeeper records: the target hit</option>}
            </select>
            {division.matches === 0 ? (
              <button
                type="button"
                className="btn btn-small"
                disabled={busy}
                onClick={() => act({ action: "removeDivision", eventId: division.id }, { confirm: `Remove the division ${division.name}?` })}
              >
                Remove
              </button>
            ) : (
              <span className="w-[5.5rem]" />
            )}
          </li>
        ))}
      </ul>
      <form
        className="mt-4 grid gap-4 sm:grid-cols-2 sm:items-end"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await act({ action: "addDivision", name, ruleSetId: chosen, format })) setName("");
        }}
      >
        <div>
          <label className="label" htmlFor="divisionName">
            New division name
          </label>
          <input id="divisionName" className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
        </div>
        <div>
          <label className="label" htmlFor="divisionRules">
            Rule set
          </label>
          <select id="divisionRules" className="field" value={chosen} onChange={(event) => setRuleSetId(event.target.value)}>
            {data.ruleSets.map((rules) => (
              <option key={rules.id} value={rules.id}>
                {rules.name} (version {rules.version})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="divisionFormat">
            Format
          </label>
          <select id="divisionFormat" className="field" value={format} onChange={(event) => setFormat(event.target.value)}>
            {FORMATS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="hint">{FORMATS.find((item) => item.id === format)?.description} The bronze match and how many advance are set on the division&apos;s page.</p>
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
          Add the division
        </button>
      </form>
    </section>
  );
}

function RuleSets({ data, act, busy }: SectionProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    await act({ action: "importRuleSet", file: await file.text() });
    if (fileInput.current) fileInput.current.value = "";
  };

  return (
    <section className="card">
      <h2 className="text-2xl font-bold">Rule sets</h2>
      <p className="mt-2 text-base text-soft">
        A rule set is a file of settings: what each target scores, how afterblows, doubles and penalties work, and how a match ends.
        Export one to share it or to change it in a text editor, then import the changed file with a higher version number.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {data.ruleSets.map((rules) => (
          <li key={rules.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line p-3">
            <div className="min-w-52 flex-1">
              <p className="font-semibold">
                {rules.name} <span className="font-normal text-soft">(version {rules.version})</span>
              </p>
              <p className="text-sm text-soft">{rules.description}</p>
            </div>
            <a className="btn btn-small" href={`/api/desk/rulesets/${rules.id}`}>
              Export
            </a>
            {!rules.builtIn && !rules.inUse && (
              <button
                type="button"
                className="btn btn-small"
                disabled={busy}
                onClick={() => act({ action: "removeRuleSet", ruleSetId: rules.id }, { confirm: `Remove ${rules.name} version ${rules.version}?` })}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <label className="btn btn-primary mt-4 cursor-pointer">
        Import a rule set file
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          disabled={busy}
          onChange={(event) => importFile(event.target.files?.[0])}
        />
      </label>
    </section>
  );
}

function Settings({ data, act, busy }: SectionProps) {
  const [name, setName] = useState(data.tournament.name);
  const [eventCode, setEventCode] = useState(data.tournament.eventCode);
  const [ringCount, setRingCount] = useState(String(data.tournament.ringCount));
  const [pageSeconds, setPageSeconds] = useState(String(data.tournament.overviewPageSeconds));
  const [cardSeconds, setCardSeconds] = useState(String(data.tournament.scorecardSeconds));
  const [restMinutes, setRestMinutes] = useState(String(data.tournament.restSeconds / 60));

  return (
    <section className="card">
      <h2 className="text-2xl font-bold">Event settings</h2>
      <div className="mt-3 grid gap-6 sm:grid-cols-2">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act({ action: "updateSettings", name });
          }}
        >
          <label className="label" htmlFor="settingName">
            Event name
          </label>
          <input id="settingName" className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
          <button type="submit" className="btn" disabled={busy || name.trim() === data.tournament.name}>
            Save the name
          </button>
        </form>

        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act({ action: "updateSettings", ringCount: Number(ringCount) });
          }}
        >
          <label className="label" htmlFor="settingRings">
            Number of rings
          </label>
          <input
            id="settingRings"
            className="field"
            type="number"
            inputMode="numeric"
            min={1}
            max={12}
            value={ringCount}
            onChange={(event) => setRingCount(event.target.value)}
            required
          />
          <button type="submit" className="btn" disabled={busy || Number(ringCount) === data.tournament.ringCount}>
            Save the number of rings
          </button>
        </form>

        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act(
              { action: "updateSettings", eventCode },
              { confirm: "Change the event code? Every ring screen will stop scoring until it enters the new code. Entries already made stay safe on each screen and are sent once it has." },
            );
          }}
        >
          <label className="label" htmlFor="settingCode">
            Event code
          </label>
          <input
            id="settingCode"
            className="field font-bold uppercase tracking-widest"
            value={eventCode}
            onChange={(event) => setEventCode(event.target.value)}
            maxLength={12}
            autoComplete="off"
            required
          />
          <button type="submit" className="btn" disabled={busy || eventCode.trim().toUpperCase() === data.tournament.eventCode}>
            Change the code
          </button>
        </form>

        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act({ action: "updateSettings", overviewPageSeconds: Number(pageSeconds) });
          }}
        >
          <label className="label" htmlFor="settingPageSeconds">
            Overview screen: seconds on each page
          </label>
          <input
            id="settingPageSeconds"
            className="field"
            type="number"
            inputMode="numeric"
            min={5}
            max={120}
            value={pageSeconds}
            onChange={(event) => setPageSeconds(event.target.value)}
            required
          />
          <p className="hint">How long the overview shows the rings before it turns to what is up next, and back. 5 to 120.</p>
          <button type="submit" className="btn" disabled={busy || Number(pageSeconds) === data.tournament.overviewPageSeconds}>
            Save the page time
          </button>
        </form>

        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act({ action: "updateSettings", scorecardSeconds: Number(cardSeconds) });
          }}
        >
          <label className="label" htmlFor="settingCardSeconds">
            Overview screen: seconds a scorecard stays up
          </label>
          <input
            id="settingCardSeconds"
            className="field"
            type="number"
            inputMode="numeric"
            min={0}
            max={30}
            value={cardSeconds}
            onChange={(event) => setCardSeconds(event.target.value)}
            required
          />
          <p className="hint">
            When a result is confirmed, overview screens showing that ring or division pop up its scorecard for this long. 0 turns
            scorecards off.
          </p>
          <button type="submit" className="btn" disabled={busy || Number(cardSeconds) === data.tournament.scorecardSeconds}>
            Save the scorecard time
          </button>
        </form>

        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act({ action: "updateSettings", restSeconds: Math.round(Number(restMinutes) * 60) });
          }}
        >
          <label className="label" htmlFor="settingRest">
            Rest between a person&apos;s fights, in minutes
          </label>
          <input
            id="settingRest"
            className="field"
            type="number"
            inputMode="decimal"
            min={0}
            max={60}
            step={0.5}
            value={restMinutes}
            onChange={(event) => setRestMinutes(event.target.value)}
            required
          />
          <p className="hint">
            A ring passes over a match whose fighter finished another match less than this long ago, and comes back to it when the
            rest is over. 0 turns rest off. Put on now, under Matches, starts a match anyway.
          </p>
          <button type="submit" className="btn" disabled={busy || Math.round(Number(restMinutes) * 60) === data.tournament.restSeconds}>
            Save the rest time
          </button>
        </form>
      </div>
    </section>
  );
}
