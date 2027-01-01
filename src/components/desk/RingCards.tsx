"use client";

// A printed card for each ring: one page each, large type, to leave on the
// table. The event code is left off unless asked for.
import { useState } from "react";
import { cardLines, cardTrouble, kitFor, NO_ANSWERS } from "@/lib/ring-setup";
import { QrCode } from "../ui/QrCode";
import { Button, ButtonLink, LoadingState } from "../ui/parts";
import { useRingNotes } from "./ring-address";

export function RingCards({ ringCount, code, plainAddress }: { ringCount: number; code: string; plainAddress: string | null }) {
  const notes = useRingNotes(plainAddress);
  const [withCode, setWithCode] = useState(false);
  const url = `${notes.address.base}/start`;
  return (
    <div className="min-h-screen bg-[#e9ecf1] px-4 py-6 text-[#10131a] print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-[48rem] flex-col gap-2 rounded-2xl bg-white p-4 shadow-card print:hidden">
        <div className="flex flex-wrap gap-2">
          <ButtonLink small href="/desk/rings/setup">
            Back to Set up the rings
          </ButtonLink>
          <Button small icon="print" variant="primary" onClick={() => window.print()}>
            Print the cards
          </Button>
        </div>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base font-semibold">
          <input type="checkbox" className="h-6 w-6" checked={withCode} onChange={(event) => setWithCode(event.target.checked)} />
          Put the event code on the cards
        </label>
        <p className="text-sm text-[#3b4454]">Anyone who can read a card with the code on it could then join a screen and enter scores.</p>
      </div>
      {!notes.loaded ? (
        <LoadingState />
      ) : (
        <div className="flex flex-col gap-4 print:gap-0">
          {Array.from({ length: ringCount }, (_, index) => index + 1).map((ring) => {
            const kit = kitFor(notes.answers ?? NO_ANSWERS, ring);
            return (
              <article
                key={ring}
                className="print-sheet mx-auto flex w-full max-w-[48rem] flex-col gap-4 rounded-2xl bg-white p-6 shadow-card print:max-w-none print:rounded-none print:p-0 print:shadow-none"
                style={{ breakAfter: ring < ringCount ? "page" : "auto" }}
                data-ring-card={ring}
              >
                <h1 className="border-b-4 border-[#ffd60a] pb-2 text-3xl font-black sm:text-4xl">Ring {ring}: how to set it up</h1>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-1 basis-56 text-xl">
                    <p>
                      Wi-Fi: <strong>{notes.wifi.trim() || "____________________"}</strong>
                    </p>
                    <p className="mt-2">Address:</p>
                    <p className="break-all text-2xl font-black">{url}</p>
                  </div>
                  {notes.address.numbered && <QrCode text={url} className="h-36 w-36 shrink-0" label={`QR code that opens ${url}`} />}
                </div>
                <ol className="list-decimal space-y-2 pl-7 text-xl">
                  {cardLines(kit, ring, notes.address.base, withCode ? code : null).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ol>
                <h2 className="text-2xl font-bold">If it goes wrong</h2>
                <ul className="list-disc space-y-1 pl-7 text-lg">
                  {cardTrouble(kit).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
