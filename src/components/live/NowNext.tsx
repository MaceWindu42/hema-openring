"use client";

// The "Now" and "Next" tabs of the live page. "Now" is one card per ring,
// each ring once, in ring order. "Next" is each ring's list of matches still
// to start, on deck first.
import { useState } from "react";
import { ringsNext, ringsNow, whenText, type RingNow } from "@/lib/live-view";
import { PUBLIC_TIMES_NOTE } from "@/lib/schedule";
import type { PublicState } from "@/lib/public-types";
import { divisionAndStage } from "@/lib/tournament/stage";
import { LiveMatch, Pair, Panel, Quiet, useLookStyle } from "./parts";

export function NowTab({ state, serverNow, lost }: { state: PublicState; serverNow: number; lost: boolean }) {
  const rings = ringsNow(state);
  if (rings.length === 0) return <Quiet>No rings are set up yet.</Quiet>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rings.map((item) => (
        <RingCard key={item.ringNumber} item={item} serverNow={serverNow} lost={lost} />
      ))}
    </div>
  );
}

function RingCard({ item, serverNow, lost }: { item: RingNow; serverNow: number; lost: boolean }) {
  const divisionId = "match" in item ? item.match.divisionId : null;
  const style = useLookStyle(divisionId);
  const heading = (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 className="text-xl font-bold">Ring {item.ringNumber}</h3>
      {"match" in item && <p className="min-w-0 break-words text-sm text-soft">{divisionAndStage(item.match.division, item.match.stage)}</p>}
    </div>
  );

  if (item.kind === "idle") {
    return (
      <Panel className="flex items-baseline justify-between gap-3 py-3" data-ring-now={item.ringNumber} data-kind={item.kind}>
        <h3 className="text-lg font-bold">Ring {item.ringNumber}</h3>
        <p className="text-base text-soft">{item.text}</p>
      </Panel>
    );
  }

  if (item.kind === "on" || item.kind === "over") {
    return (
      <Panel style={style} data-ring-now={item.ringNumber} data-kind={item.kind}>
        {heading}
        <div className="mt-1">
          <LiveMatch match={item.match} serverNow={serverNow} connected={!lost && item.connected !== false} over={item.kind === "over" ? item.text : null} />
        </div>
      </Panel>
    );
  }

  // Between matches: the next pair, small.
  return (
    <Panel style={style} data-ring-now={item.ringNumber} data-kind={item.kind}>
      {heading}
      <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-base">
        <span className="font-bold text-accent">Next:</span>
        <Pair match={item.match} className="inline-flex" />
      </p>
      {item.kind === "ready" && item.call && <p className="mt-2 rounded-lg bg-accent px-3 py-1 font-bold text-black">{item.call}</p>}
      {item.kind === "held" && <p className="mt-1 text-sm text-soft">{item.why}.</p>}
    </Panel>
  );
}

export function NextTab({ state }: { state: PublicState }) {
  const [openRing, setOpenRing] = useState<number | null>(null);
  const short = ringsNext(state, 3);
  const full = ringsNext(state, 0);
  if (short.length === 0) return <Quiet>No rings are set up yet.</Quiet>;
  const timed = full.some((ring) => ring.items.some((item) => !item.onDeck && whenText(item.match)));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-base text-soft">
        {timed
          ? "Matches go in this order on each ring, but one is passed over while a fighter is busy elsewhere, so a later match can start first."
          : "Matches go in this order on each ring. When each starts depends on the matches before it."}
      </p>
      {timed && (
        <p className="rounded-lg border border-accent px-3 py-2 text-base font-semibold" data-times-note>
          {PUBLIC_TIMES_NOTE}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {short.map((ring, index) => {
          const open = openRing === ring.ringNumber;
          const list = open ? full[index] : ring;
          return (
            <Panel key={ring.ringNumber} data-ring-next={ring.ringNumber}>
              <h3 className="text-xl font-bold">Ring {ring.ringNumber}</h3>
              {list.items.length === 0 ? (
                <p className="mt-1 text-base text-soft">No matches waiting</p>
              ) : (
                <ol className="mt-2 flex flex-col gap-3">
                  {list.items.map((item, place) => (
                    <li key={item.match.id} className="flex gap-3">
                      <span className="digits w-6 shrink-0 pt-0.5 text-soft">{place + 1}.</span>
                      <span className="min-w-0 flex-1">
                        {item.onDeck && <span className="mb-0.5 inline-block rounded-md bg-accent px-2 text-sm font-bold text-black">On deck</span>}
                        {!item.onDeck && whenText(item.match) && (
                          <span className="digits mb-0.5 block text-sm font-bold text-accent" data-about={item.match.id}>
                            {upperFirst(whenText(item.match) ?? "")}
                          </span>
                        )}
                        <Pair match={item.match} />
                        <span className="block text-sm text-soft">{divisionAndStage(item.match.division, item.match.stage)}</span>
                        {item.held && <span className="block text-sm text-warn">{item.held}.</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {(ring.more > 0 || open) && (
                <button type="button" className="btn mt-3 w-full" onClick={() => setOpenRing(open ? null : ring.ringNumber)}>
                  {open ? "Show fewer" : `Show all ${ring.items.length + ring.more} waiting on ring ${ring.ringNumber}`}
                </button>
              )}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
