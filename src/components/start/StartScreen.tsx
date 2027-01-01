"use client";

// What a ring device shows when it starts: a box for the event code (with an
// on-screen keypad on a touchscreen, so a ring station needs no keyboard),
// then one large button per ring plus "Overview screen". The choice is
// remembered on the device (in a signed cookie and on the server), so a
// restart goes straight back to the same ring.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_NAME } from "@/lib/app";
import { ApiError, api, waitingCount } from "@/lib/client/api";
import type { DeviceInfo } from "@/lib/ring-types";
import { BrandLine } from "../OpenRingMark";
import { Icon } from "../ui/icons";
import { Skeleton } from "../ui/parts";
import { CodeKeypad, useKeypad } from "./CodeKeypad";
import { StationSettingsButton, useIsStation } from "./StationSettingsButton";

export function StartScreen({ change, wantedRing }: { change: boolean; wantedRing: number | null }) {
  const router = useRouter();
  const [info, setInfo] = useState<DeviceInfo | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A ring station has no keyboard: its keypad is open by itself.
  const station = useIsStation();
  const [keypad, chooseKeypad] = useKeypad(station);
  const codeBox = useRef<HTMLInputElement>(null);
  // Showing or hiding the keypad puts the cursor back in the box, so a
  // keyboard types there straight away. After the change is drawn, so the
  // box already says whether a tablet should bring up its own keyboard.
  const toggleKeypad = (open: boolean) => {
    chooseKeypad(open);
    requestAnimationFrame(() => codeBox.current?.focus());
  };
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

  // "tight": the event code with the keypad open, or the ring choice,
  // which must fit a 7 inch screen (800 by 480, or 480 by 800 upright)
  // with nothing to scroll, so the name at the top goes on a short screen.
  const frame = (children: React.ReactNode, tight = false) => (
    <main className={`mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-6 px-4 py-6 sm:p-8 compact:gap-3 compact:py-3 ${tight ? "max-sm:gap-3 max-sm:py-3 short:py-2" : ""}`}>
      <div className={tight ? "short:hidden" : ""}>
        <BrandLine name={APP_NAME} />
      </div>
      {children}
    </main>
  );

  if (!info) {
    return frame(
      unreachable ? (
        <div className="notice notice-danger flex items-start gap-4 p-5" role="alert">
          <Icon name="offline" className="mt-1 h-8 w-8 shrink-0 text-danger" />
          <div>
            <h1 className="text-3xl font-bold sm:text-4xl">Cannot reach the server</h1>
            <p className="mt-2 text-xl text-soft">
              Check that the server is switched on and this screen is on the same Wi-Fi: it keeps trying and carries on by itself.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4" role="status" aria-live="polite">
          <h1 className="text-3xl font-bold sm:text-4xl">Starting</h1>
          <p className="text-xl text-soft">Wait a moment: this screen is asking the server what to show.</p>
          <Skeleton className="h-6 w-2/3" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Skeleton className="h-32 rounded-xl" />
            <Skeleton className="h-32 rounded-xl" />
            <Skeleton className="h-32 rounded-xl" />
          </div>
        </div>
      ),
    );
  }

  if (!info.setUp) {
    return frame(
      <>
        <h1 className="text-3xl font-bold sm:text-4xl">The server is not set up yet</h1>
        <p className="text-xl text-soft">The organiser sets up the event first, and this screen then asks for the event code by itself.</p>
        <div>
          <Link href="/setup" className="btn btn-primary min-h-16 px-8 text-xl">
            <Icon name="settings" className="h-6 w-6" />
            Set up the event
          </Link>
        </div>
      </>,
    );
  }

  if (!info.admitted) {
    const canContinue = !busy && code.trim().length > 0;
    return frame(
      <form
        className={`flex flex-col ${keypad === "open" ? "gap-4 max-sm:gap-3 short:gap-2" : "gap-5"}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (canContinue) void register(code);
        }}
      >
        <h1 className={`font-bold tracking-tight ${keypad === "open" ? "text-3xl sm:text-4xl short:text-2xl" : "text-3xl sm:text-5xl"}`}>Enter the event code</h1>
        <p className={`text-xl text-soft ${keypad === "open" ? "max-sm:text-base short:text-base" : ""}`}>
          Type the code for {info.tournamentName}, then choose the ring. The organiser finds it on the desk under Rings and screens.
        </p>
        <label htmlFor="code" className="sr-only">
          Event code
        </label>
        {/* With the keypad open, a wrong code's message goes beside the box,
            so the keys still fit on a 7 inch screen. */}
        <div className={keypad === "open" ? "flex items-center gap-4" : "contents"}>
          <input
            id="code"
            ref={codeBox}
            className={`field digits max-w-md shrink-0 text-center text-4xl font-bold uppercase tracking-widest ${keypad === "open" ? "min-h-16 min-w-0 max-sm:flex-1 short:min-h-12 short:max-w-xs short:text-3xl" : "min-h-20"}`}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            // With the keypad open, a tablet's own keyboard stays away; a
            // keyboard plugged in still types here.
            inputMode={keypad === "open" ? "none" : "text"}
            maxLength={14}
            autoFocus
          />
          {error && (
            <p className={`notice notice-danger flex flex-1 items-center gap-3 ${keypad === "open" ? "short:py-1 short:leading-snug" : "max-w-md"}`} role="alert">
              <Icon name="error" className="h-5 w-5 shrink-0 text-danger" />
              {error}
            </p>
          )}
        </div>
        {keypad === "open" ? (
          <CodeKeypad code={code} onChange={setCode} canContinue={canContinue} />
        ) : (
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn btn-primary min-h-20 w-full max-w-md px-12 text-2xl sm:w-auto" disabled={!canContinue}>
              <Icon name="key" className="h-6 w-6" />
              Continue
            </button>
            {keypad === "closed" && (
              <button type="button" className="btn min-h-20 px-8 text-xl" onClick={() => toggleKeypad(true)}>
                <Icon name="keypad" className="h-6 w-6" />
                Show the keypad
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className={`text-base text-soft ${keypad === "open" ? "max-sm:hidden short:hidden" : ""}`}>Only here to watch? Scoreboards need no code.</p>
          <Link className="btn btn-small" href="/">
            See the list of screens
          </Link>
          <StationSettingsButton className="ml-auto" station={station} />
          {keypad === "open" && (
            <button type="button" className="btn btn-small btn-quiet" onClick={() => toggleKeypad(false)}>
              <Icon name="keypadOff" className="h-4 w-4" />
              Hide the keypad
            </button>
          )}
        </div>
      </form>,
      keypad === "open",
    );
  }

  const currentRing = device?.role === "ring" ? device.ringNumber : null;
  // More than one only when this computer is scoring several rings, each in
  // its own window.
  const heldRings = device?.role === "ring" ? (device.ringNumbers ?? []) : [];
  const stillWaiting = currentRing ? waitingCount(currentRing) : 0;
  const rings = Array.from({ length: info.ringCount }, (_, index) => index + 1);

  // Many rings: more to a row and lower buttons, so the page fits with
  // nothing to scroll. On a short screen (800 by 480, 1024 by 600) up to
  // fifteen fit in two rows, each "Ring 14" on one line; upright, three to
  // a row.
  const many = rings.length > 9;
  return frame(
    <>
      {/* The way back to the ring this screen was on sits beside the
          question, so it is on the screen however many rings there are. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="min-w-0 flex-1 basis-80 text-3xl font-bold tracking-tight sm:text-5xl compact:text-4xl short:text-3xl">Which ring is this screen at?</h1>
        {currentRing && (
          <Link href={`/ring/${currentRing}/score`} className="btn shrink-0 whitespace-nowrap" data-back-to-ring>
            <Icon name="back" className="h-5 w-5" />
            Back to ring {currentRing}
          </Link>
        )}
      </div>
      <p className="text-xl text-soft short:text-base">
        {heldRings.length > 1
          ? `This computer is scoring rings ${heldRings.slice(0, -1).join(", ")} and ${heldRings[heldRings.length - 1]}, each in its own window. Tapping a ring here makes it that ring only.`
          : currentRing
          ? `This screen is set as ring ${currentRing}. Tap a ring to change it.`
          : device?.role === "overview"
            ? "This screen is set as an overview screen. Tap a ring to change it."
            : `Tap the ring this screen sits beside, and its scorekeeper page opens. ${info.tournamentName} has ${info.ringCount === 1 ? "one ring" : `${info.ringCount} rings`}.`}
      </p>
      {stillWaiting > 0 && (
        <p className="notice notice-warn flex items-start gap-3 short:py-1.5" role="alert">
          <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0 text-warn" />
          <span>
          {stillWaiting === 1 ? "One entry" : `${stillWaiting} entries`} from ring {currentRing} are still waiting to be sent from this
          screen. Go back to ring {currentRing} and wait for &quot;Connected&quot; before changing ring, or they will stay
          unsent.
          </span>
        </p>
      )}
      {error && (
        <p className="notice notice-danger flex items-center gap-3 short:py-1.5" role="alert">
          <Icon name="error" className="h-5 w-5 shrink-0 text-danger" />
          {error}
        </p>
      )}
      {/* Up to twenty rings: smaller buttons, more to a row, when there are
          many. On a short screen (1280 by 720 and less) more to a row and
          lower, so the page fits without scrolling. */}
      <div
        className={`grid gap-4 sm:grid-cols-3 compact:gap-3 short:gap-2 ${many ? "grid-cols-3 max-sm:gap-3 lg:grid-cols-5 compact:grid-cols-6 short:grid-cols-8" : "grid-cols-2 compact:grid-cols-4 short:grid-cols-5"}`}
        data-ring-choice
      >
        {rings.map((number) => (
          <button
            key={number}
            type="button"
            disabled={busy}
            className={`btn digits whitespace-nowrap px-2 font-black ${many ? "min-h-16 text-xl sm:min-h-28 sm:text-4xl compact:min-h-14 compact:text-2xl short:min-h-12 short:text-xl" : "min-h-32 text-4xl sm:min-h-40 sm:text-5xl compact:min-h-24 compact:text-4xl short:min-h-16 short:text-3xl"} ${number === currentRing || heldRings.includes(number) ? "btn-on" : ""}`}
            onClick={() => void claim("ring", number)}
          >
            Ring {number}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          className={`btn px-2 font-bold ${many ? "min-h-16 text-lg sm:min-h-28 sm:text-3xl compact:min-h-14 compact:text-xl short:col-span-2 short:min-h-12 short:whitespace-nowrap short:text-lg" : "min-h-32 text-2xl sm:min-h-40 sm:text-3xl compact:min-h-24 compact:text-2xl short:min-h-16 short:text-xl"} ${device?.role === "overview" ? "btn-on" : ""}`}
          onClick={() => void claim("overview")}
        >
          {/* On a short screen with many rings it has two ring buttons'
              width, room for its words on one line but not its icon. */}
          <Icon name="screen" className={`h-8 w-8 ${many ? "max-sm:h-6 max-sm:w-6 short:hidden" : "short:h-6 short:w-6"}`} />
          Overview screen
        </button>
      </div>
      {/* Station settings sits beside the note, not under it, so the page
          still fits a 1280 by 800 screen with nothing to scroll. */}
      <div className="flex items-center gap-4">
        <p className="min-w-0 flex-1 text-base text-soft short:leading-snug">
          {station
            ? "The TV shows the ring's scoreboard by itself."
            : "For the scoreboard on a TV, choose the ring, then press Open the scoreboard."}{" "}
          An overview screen shows every ring at once.
        </p>
        <StationSettingsButton className="max-w-xs shrink-0" station={station} />
      </div>
    </>,
    true,
  );
}
