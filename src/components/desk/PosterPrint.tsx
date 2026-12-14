"use client";

// A poster for the door, so spectators and fighters find the live page: the
// spectators' Wi-Fi to join, the live page's address in large letters, and
// the same address as a QR code a phone's camera opens. Everything is made
// in the browser, with no internet. It prints black on white, one sheet.
//
// The address is the server's plain number address (see
// src/lib/server/plain-address.ts), which every phone can open. When the
// server does not know its number yet, the organiser types it from the
// server's own screen.
import { useEffect, useState } from "react";
import { APP_NAME } from "@/lib/app";
import { SettingProblem, normaliseServerAddress } from "@/lib/station-settings";
import { QrCode } from "../ui/QrCode";
import { Button, ButtonLink } from "../ui/parts";

// The Wi-Fi name is kept on this computer for the next poster.
const WIFI_KEY = "openring.posterWifi";

// The live page's address from what was typed: "192.168.1.10" becomes
// "http://192.168.1.10:3400/live". Null with the problem when it is not
// an address.
function liveAddress(typed: string): { address: string | null; problem: string | null } {
  if (!typed.trim()) return { address: null, problem: null };
  try {
    const bare = typed.trim().replace(/\/live\/?$/, "").replace(/\/$/, "");
    return { address: `${normaliseServerAddress(bare)}/live`, problem: null };
  } catch (error) {
    return { address: null, problem: error instanceof SettingProblem ? error.message : "That does not look like an address." };
  }
}

export function PosterPrint({ eventName, plainAddress }: { eventName: string; plainAddress: string | null }) {
  const [typed, setTyped] = useState(plainAddress ?? "");
  const [wifi, setWifi] = useState("");
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWifi(window.localStorage.getItem(WIFI_KEY) ?? "");
    } catch {
      // A browser that keeps nothing: type it each time.
    }
  }, []);
  const changeWifi = (value: string) => {
    setWifi(value);
    try {
      window.localStorage.setItem(WIFI_KEY, value);
    } catch {
      // Nothing kept: the poster still prints.
    }
  };
  const { address, problem } = liveAddress(typed);
  const secure = address?.startsWith("https://") ?? false;
  const named = address !== null && !/^https?:\/\/\d{1,3}(\.\d{1,3}){3}(:|\/)/.test(address);

  return (
    <div className="min-h-screen bg-[#e9ecf1] px-4 py-6 text-[#10131a] print:bg-white print:p-0" data-poster>
      <div className="mx-auto mb-4 flex max-w-[48rem] flex-col gap-3 rounded-2xl bg-white p-4 shadow-card print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <ButtonLink small href="/desk/rings">
            Back to Rings and screens
          </ButtonLink>
          <Button small icon="print" variant="primary" disabled={!address} onClick={() => window.print()}>
            Print or save as PDF
          </Button>
        </div>
        <div>
          <label className="mb-1 block text-base font-semibold" htmlFor="posterAddress">
            The server&apos;s address
          </label>
          <input
            id="posterAddress"
            className="min-h-12 w-full rounded-xl border-2 border-[#5b6880] bg-white px-3 text-lg text-[#10131a]"
            value={typed}
            placeholder="192.168.1.10"
            autoComplete="off"
            onChange={(event) => setTyped(event.target.value)}
          />
          <p className="mt-1 text-sm text-[#3b4454]">
            {plainAddress
              ? "The server's number, which every phone can open. Change it only if the server's own screen shows another."
              : "Type the number on the server's own screen, for example 192.168.1.10. A number works on every phone."}
          </p>
          {problem && <p className="mt-1 text-sm font-semibold text-[#9a3412]">{problem}</p>}
          {!problem && named && (
            <p className="mt-1 text-sm font-semibold text-[#9a3412]">
              {secure
                ? "A secure (https) address warns on phones that have not trusted this server. Use the number with http:// instead."
                : "A name such as openring.local is not found by every phone. Use the number on the server's own screen instead."}
            </p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-base font-semibold" htmlFor="posterWifi">
            The spectators&apos; Wi-Fi name (optional)
          </label>
          <input
            id="posterWifi"
            className="min-h-12 w-full rounded-xl border-2 border-[#5b6880] bg-white px-3 text-lg text-[#10131a]"
            value={wifi}
            maxLength={32}
            autoComplete="off"
            onChange={(event) => changeWifi(event.target.value)}
          />
          <p className="mt-1 text-sm text-[#3b4454]">Left empty, the poster has a line to write it on.</p>
        </div>
      </div>

      <article className="print-sheet mx-auto flex max-w-[48rem] flex-col items-center gap-6 rounded-2xl bg-white p-8 text-center shadow-card sm:p-12 print:max-w-none print:rounded-none print:p-0 print:shadow-none" data-poster-sheet>
        <header className="w-full border-b-4 border-[#ffd60a] pb-4">
          <h1 className="break-words text-4xl font-black tracking-tight sm:text-5xl">{eventName}</h1>
          <p className="mt-2 text-2xl font-semibold sm:text-3xl">Live scores on your phone</p>
        </header>
        <ol className="flex w-full flex-col gap-6 text-left text-2xl sm:text-3xl">
          <li>
            <p className="font-bold">1. Join the Wi-Fi</p>
            {wifi.trim() ? (
              <p className="mt-1 break-words text-3xl font-black sm:text-4xl" data-poster-wifi>
                {wifi.trim()}
              </p>
            ) : (
              <p className="mt-6 border-b-2 border-[#10131a]" aria-label="Write the Wi-Fi name here" />
            )}
            <p className="mt-2 text-xl text-[#3b4454]">Scores only, no internet. Stay connected when your phone asks.</p>
          </li>
          <li>
            <p className="font-bold">2. Scan the code, or type the address</p>
            {address ? (
              <div className="mt-3 flex flex-col items-center gap-4">
                <QrCode text={address} className="h-auto w-[min(70vw,18rem)] print:w-[9cm]" label={`QR code that opens ${address}`} />
                <p className="break-all text-center text-3xl font-black sm:text-4xl" data-poster-address>
                  {address}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xl text-[#3b4454]">Type the server&apos;s address above to make the code.</p>
            )}
          </li>
        </ol>
        <p className="text-xl text-[#3b4454]">What is on each ring now, what is next, results, brackets, and the fighters you follow.</p>
        <p className="text-sm text-[#3b4454]">Made with {APP_NAME}.</p>
      </article>
    </div>
  );
}
