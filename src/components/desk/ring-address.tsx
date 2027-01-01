"use client";

// The address other devices open, shown large with a QR code (a square
// code a camera reads) when the server's number is known. When it is not,
// the number can be typed here from the server's own screen. Also what the
// walkthrough and the ring cards remember in this browser.
import { useEffect, useState } from "react";
import { plainNumberAddress } from "@/lib/server/plain-address";
import { ANSWERS_KEY, NUMBER_KEY, WIFI_KEY, readAnswers, screenAddress, type KitAnswers } from "@/lib/ring-setup";
import { normaliseServerAddress } from "@/lib/station-settings";
import { QrCode } from "../ui/QrCode";

function keep(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // A browser that keeps nothing: asked again next time.
  }
}

function kept(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function numberFrom(typed: string): string | null {
  if (!typed.trim()) return null;
  try {
    return plainNumberAddress(normaliseServerAddress(typed).replace(/^https?:\/\//, ""));
  } catch {
    return null;
  }
}

// "loaded" is false until this browser's answers have been read.
export function useRingNotes(plainAddress: string | null) {
  const [loaded, setLoaded] = useState(false);
  const [origin, setOrigin] = useState("");
  const [answers, setAnswers] = useState<KitAnswers | null>(null);
  const [wifi, setWifi] = useState("");
  const [typed, setTyped] = useState("");
  useEffect(() => {
    // Read after the first draw: the server does not know them.
    /* eslint-disable react-hooks/set-state-in-effect */
    setOrigin(window.location.origin);
    setAnswers(readAnswers(kept(ANSWERS_KEY)));
    setWifi(kept(WIFI_KEY));
    setTyped(kept(NUMBER_KEY));
    setLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  return {
    loaded,
    answers,
    wifi,
    typed,
    known: Boolean(plainAddress),
    address: screenAddress(origin, plainAddress ?? numberFrom(typed)),
    saveAnswers: (next: KitAnswers) => {
      setAnswers(next);
      keep(ANSWERS_KEY, JSON.stringify(next));
    },
    saveWifi: (next: string) => {
      setWifi(next);
      keep(WIFI_KEY, next);
    },
    saveTyped: (next: string) => {
      setTyped(next);
      keep(NUMBER_KEY, next);
    },
  };
}

export type RingNotes = ReturnType<typeof useRingNotes>;

// The event code is never part of the address or the QR code.
export function StartAddress({ notes }: { notes: RingNotes }) {
  const url = `${notes.address.base}/start`;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-4" data-setup-address>
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-base font-semibold text-soft">The address to open</p>
          <p className="break-words text-xl font-black sm:text-3xl">
            {notes.address.base}
            <wbr />
            /start
          </p>
        </div>
        {notes.address.numbered && <QrCode text={url} className="h-36 w-36 shrink-0 rounded-lg" label={`QR code that opens ${url}`} />}
      </div>
      {!notes.known && (
        <div>
          <p className="hint">
            The server&apos;s own screen shows its address as numbers, such as 192.168.1.23. Numbers work on every device: type them here to
            show that address and a square code to scan.
          </p>
          <label className="label mt-2" htmlFor="serverNumber">
            The server&apos;s number (if you have it)
          </label>
          <input id="serverNumber" className="field max-w-xs" value={notes.typed} autoComplete="off" inputMode="decimal" onChange={(event) => notes.saveTyped(event.target.value)} />
        </div>
      )}
    </div>
  );
}
