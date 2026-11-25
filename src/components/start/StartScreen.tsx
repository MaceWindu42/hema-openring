"use client";

// What a ring device shows when it starts: a box for the event code, then one
// large button per ring plus "Overview screen". The choice is remembered on
// the device (in a signed cookie and on the server), so a restart goes
// straight back to the same ring.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_NAME } from "@/lib/app";
import { ApiError, api, waitingCount } from "@/lib/client/api";
import type { DeviceInfo } from "@/lib/ring-types";

export function StartScreen({ change, wantedRing }: { change: boolean; wantedRing: number | null }) {
  const router = useRouter();
  const [info, setInfo] = useState<DeviceInfo | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const choosing = change;
  const handledWanted = useRef(false);

  const load = useCallback(async () => {
    try {
      setInfo(await api<DeviceInfo>("/api/device/me", { timeoutMs: 5000 }));
      setUnreachable(false);
    } catch {
      setUnreachable(true);
    }
  }, []);

  useEffect(() => {
    // Ask once now, then every few seconds so the desk sees this screen as
    // connected while it waits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load]);

  const claim = useCallback(
    // "keepOthers" adds the ring to the ones this browser already has, so
    // one computer can score several rings in several windows.
    async (role: "ring" | "overview", ringNumber?: number, keepOthers = false) => {
      setBusy(true);
      setError(null);
      try {
        await api("/api/device/claim", { body: { role, ringNumber, keepOthers } });
        router.replace(role === "ring" ? `/ring/${ringNumber}/score` : "/overview");
      } catch (problem) {
        setError(problem instanceof ApiError ? problem.message : "That did not work. Try again.");
        setBusy(false);
      }
    },
    [router],
  );

  const register = useCallback(
    async (withCode?: string) => {
      setBusy(true);
      setError(null);
      try {
        setInfo(await api<DeviceInfo>("/api/device/register", { body: { code: withCode } }));
        setCode("");
      } catch (problem) {
        setError(problem instanceof ApiError ? problem.message : "That did not work. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  // The organiser's own computer needs no code.
  const autoRegister = Boolean(info?.setUp && !info.admitted && info.organiser);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (autoRegister) void register();
  }, [autoRegister, register]);

  // A screen that already has a job goes straight back to it, unless the
  // person asked to change it.
  const device = info?.admitted ? info.device : null;
  useEffect(() => {
    if (!device || !info) return;
    if (wantedRing && !handledWanted.current && wantedRing <= info.ringCount) {
      handledWanted.current = true;
      void claim("ring", wantedRing, true);
      return;
    }
    if (choosing || wantedRing) return;
    if (device.role === "ring" && device.ringNumber) router.replace(`/ring/${device.ringNumber}/score`);
    else if (device.role === "overview") router.replace("/overview");
  }, [device, info, wantedRing, choosing, claim, router]);

  const frame = (children: React.ReactNode) => (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-6 p-4 sm:p-8">
      <p className="text-lg font-semibold text-soft">{APP_NAME}</p>
      {children}
    </main>
  );

  if (!info) {
    return frame(
      <>
        <h1 className="text-4xl font-bold">{unreachable ? "Cannot reach the server" : "Starting"}</h1>
        {unreachable && (
          <p className="text-xl text-soft">
            This screen will keep trying by itself. Check that it is on the scoring network and that the server is switched on.
          </p>
        )}
      </>,
    );
  }

  if (!info.setUp) {
    return frame(
      <>
        <h1 className="text-4xl font-bold">The server is not set up yet</h1>
        <p className="text-xl text-soft">The organiser sets the event up first, at the server. Then come back to this screen.</p>
        <div>
          <Link href="/setup" className="btn btn-primary min-h-16 px-8 text-xl">
            Set up the event
          </Link>
        </div>
      </>,
    );
  }

  if (!info.admitted) {
    return frame(
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void register(code);
        }}
      >
        <h1 className="text-4xl font-bold sm:text-5xl">Enter the event code</h1>
        <p className="text-xl text-soft">
          The code is at the tournament desk for {info.tournamentName}. It lets this screen record scores.
        </p>
        <label htmlFor="code" className="sr-only">
          Event code
        </label>
        <input
          id="code"
          className="field min-h-20 max-w-md text-center text-4xl font-bold uppercase tracking-widest"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          maxLength={14}
          autoFocus
        />
        {error && (
          <p className="notice notice-warn max-w-md" role="alert">
            {error}
          </p>
        )}
        <div>
          <button type="submit" className="btn btn-primary min-h-20 px-12 text-2xl" disabled={busy || code.trim().length === 0}>
            Continue
          </button>
        </div>
        <p className="text-base text-soft">
          Only here to watch? Scoreboards need no code: <Link className="underline" href="/">see the list of screens</Link>.
        </p>
      </form>,
    );
  }

  const currentRing = device?.role === "ring" ? device.ringNumber : null;
  // More than one only when this computer is scoring several rings, each in
  // its own window.
  const heldRings = device?.role === "ring" ? (device.ringNumbers ?? []) : [];
  const stillWaiting = currentRing ? waitingCount(currentRing) : 0;
  const rings = Array.from({ length: info.ringCount }, (_, index) => index + 1);

  return frame(
    <>
      <h1 className="text-4xl font-bold sm:text-5xl">Which ring is this screen at?</h1>
      <p className="text-xl text-soft">
        {heldRings.length > 1
          ? `This computer is scoring rings ${heldRings.slice(0, -1).join(", ")} and ${heldRings[heldRings.length - 1]}, each in its own window. Tapping a ring here makes it that ring only.`
          : currentRing
          ? `This screen is set as ring ${currentRing}. Tap a ring to change it.`
          : device?.role === "overview"
            ? "This screen is set as an overview screen. Tap a ring to change it."
            : `Tap the ring this screen sits beside. ${info.tournamentName} has ${info.ringCount === 1 ? "one ring" : `${info.ringCount} rings`}.`}
      </p>
      {stillWaiting > 0 && (
        <p className="notice notice-warn" role="alert">
          {stillWaiting === 1 ? "One entry" : `${stillWaiting} entries`} from ring {currentRing} are still waiting to be sent from this
          screen. Go back to ring {currentRing} and wait for &quot;Connected&quot; before changing ring, or they will stay
          unsent.
        </p>
      )}
      {error && (
        <p className="notice notice-warn" role="alert">
          {error}
        </p>
      )}
      {/* Up to twenty rings: smaller buttons, more to a row, when there are many. */}
      <div className={`grid grid-cols-2 gap-4 sm:grid-cols-3 ${rings.length > 9 ? "lg:grid-cols-5" : ""}`}>
        {rings.map((number) => (
          <button
            key={number}
            type="button"
            disabled={busy}
            className={`btn font-black ${rings.length > 9 ? "min-h-24 text-3xl sm:min-h-28 sm:text-4xl" : "min-h-32 text-4xl sm:min-h-40 sm:text-5xl"} ${number === currentRing || heldRings.includes(number) ? "btn-primary" : ""}`}
            onClick={() => void claim("ring", number)}
          >
            Ring {number}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          className={`btn min-h-32 text-2xl font-bold sm:min-h-40 sm:text-3xl ${device?.role === "overview" ? "btn-primary" : ""}`}
          onClick={() => void claim("overview")}
        >
          Overview screen
        </button>
      </div>
      {currentRing && (
        <div className="flex flex-wrap gap-3">
          <Link href={`/ring/${currentRing}/score`} className="btn">
            Back to ring {currentRing}
          </Link>
        </div>
      )}
      <p className="text-base text-soft">
        The scoreboard for a ring is at <span className="font-semibold text-white">/ring/1/board</span> (change the number for other
        rings), or at <span className="font-semibold text-white">/board</span> on the same device as this screen. An overview
        screen shows every ring at once.
      </p>
    </>,
  );
}
