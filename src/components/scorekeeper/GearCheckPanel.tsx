"use client";

// The gear check at the ring, in the next match's panel before Start: one
// tap per fighter. In a division that checks the sticker, "Sticker seen" or
// "No sticker". In a division that runs the full check, the checklist with
// "Gear passed" or "Gear failed". A fighter who fails is sent to the gear
// table: the match waits and the next match that can start is offered.
//
// Each tap is an entry in the match record, sent through the offline queue
// like a scored hit, so it works with no connection.
import { useState } from "react";
import type { GearSideState, SnapshotGear } from "@/lib/gear-at-ring";
import type { CornerNames } from "@/lib/scoring/describe";
import type { Side } from "@/lib/scoring/score";
import type { NewEntry } from "./use-ring";

export function GearCheckPanel({
  gear,
  states,
  names,
  corners,
  record,
}: {
  gear: SnapshotGear;
  states: { red: GearSideState; blue: GearSideState };
  names: { red: string; blue: string };
  corners: CornerNames;
  record: (entry: NewEntry) => boolean;
}) {
  const [failing, setFailing] = useState<Side | null>(null);
  const [items, setItems] = useState<string[]>([]);
  const [changing, setChanging] = useState(false);
  const sticker = gear.mode === "sticker";
  const sides = (["red", "blue"] as const).filter((side) => states[side] !== "none");
  if (sides.length === 0) return null;
  const allDone = sides.every((side) => states[side] === "done");

  const pass = (side: Side) => {
    setFailing(null);
    record({ kind: "gear", side, check: gear.mode, passed: true });
  };
  const fail = (side: Side) => {
    record({ kind: "gear", side, check: gear.mode, passed: false, ...(items.length > 0 ? { note: items.join("; ").slice(0, 200) } : {}) });
    setFailing(null);
    setItems([]);
  };

  // Once both are confirmed the panel folds to one line, so the scoring
  // buttons sit where they always do. It can be opened to change a choice.
  if (allDone && !changing) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-good bg-panel px-3 py-2" data-gear-panel data-gear-done>
        <p className="text-lg font-semibold">
          <span className="text-good">{sticker ? "Stickers seen." : "Gear passed."}</span> Start when ready.
        </p>
        <button type="button" className="btn btn-small" onClick={() => setChanging(true)}>
          Change
        </button>
      </section>
    );
  }

  return (
    <section className={`rounded-2xl border-2 bg-panel p-3 md:p-4 ${allDone ? "border-good" : "border-accent"}`} data-gear-panel>
      <h2 className="text-xl font-bold">{allDone ? "Gear checked. Start when ready." : sticker ? "Check each fighter's gear sticker" : "Check each fighter's gear"}</h2>
      {!allDone && (
        <p className="text-base text-soft">
          {sticker
            ? "Look for the gear table's sticker before the match can start."
            : "Go through the checklist with each fighter before the match can start."}
        </p>
      )}
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {sides.map((side) => {
          const state = states[side];
          const asking = failing === side;
          return (
            <div key={side} className="rounded-xl border border-line p-3" data-gear-side={side} data-gear-state={state}>
              <p className="flex flex-wrap items-center gap-2 text-lg font-bold">
                <span className={`inline-block h-4 w-4 rounded-full ${side === "red" ? "dot-red" : "dot-blue"}`} aria-hidden="true" />
                {corners[side]}: {names[side]}
              </p>
              <p className={`mt-1 font-semibold ${state === "done" ? "text-good" : state === "held" ? "text-warn" : "text-soft"}`}>
                {state === "done"
                  ? sticker
                    ? "Sticker seen"
                    : "Gear passed"
                  : state === "held"
                    ? "Sent to the gear table"
                    : sticker
                      ? "Sticker not checked yet"
                      : "Not checked yet"}
              </p>
              {!sticker && state === "confirm" && !asking && (
                <ul className="mt-2 list-disc pl-6 text-base">
                  {gear.checklist.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
              {asking ? (
                <div className="mt-3 flex flex-col gap-2">
                  <p className="text-base">
                    Send {names[side]} to the gear table? This match waits, the desk is told, and the next match that can start is
                    offered.
                  </p>
                  {!sticker && (
                    <>
                      <p className="text-sm text-soft">Tap what failed (optional).</p>
                      <div className="flex flex-wrap gap-2">
                        {gear.checklist.map((line) => {
                          const on = items.includes(line);
                          return (
                            <button
                              key={line}
                              type="button"
                              aria-pressed={on}
                              className={`btn btn-small ${on ? "btn-primary" : ""}`}
                              onClick={() => setItems(on ? items.filter((item) => item !== line) : [...items, line])}
                            >
                              {line}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="btn btn-danger min-h-14 text-lg" onClick={() => fail(side)}>
                      {sticker ? "Yes, no sticker" : "Yes, gear failed"}
                    </button>
                    <button type="button" className="btn min-h-14 text-lg" onClick={() => setFailing(null)}>
                      Go back
                    </button>
                  </div>
                </div>
              ) : (
                state !== "held" && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      className={`btn min-h-16 text-lg ${state === "done" ? "border-good" : "btn-primary"}`}
                      aria-pressed={state === "done"}
                      onClick={() => {
                        if (state !== "done") pass(side);
                        setChanging(false);
                      }}
                    >
                      {sticker ? "Sticker seen" : "Gear passed"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger min-h-16 text-lg"
                      onClick={() => {
                        setItems([]);
                        setFailing(side);
                      }}
                    >
                      {sticker ? "No sticker" : "Gear failed"}
                    </button>
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
