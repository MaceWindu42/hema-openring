"use client";

// The made-up tournament: a box that loads invented fighters and matches
// on three rings so an organiser can try everything with no ring hardware,
// adds more made-up fighters to any division for trying big pools and
// brackets, and clears it all again. Shown on Today while it is loaded,
// and under Settings, Try it.
import { useState } from "react";
import { Button, ButtonLink, Card, HowThisWorks } from "../ui/parts";
import type { DeskSection } from "./use-desk";

// "line" is one small line for Today once the event has real people: the
// made-up tournament is still there, but out of the way.
export function TryIt({ data, act, busy, place = "today" }: DeskSection & { place?: "today" | "settings" | "line" }) {
  if (place === "line") {
    const madeUp = data.fighters.filter((fighter) => fighter.isDemo).length;
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-panel px-4 py-2" data-try-it="line">
        <p className="min-w-0 flex-1 basis-48 text-base text-soft">
          Try it: the made-up tournament is loaded{madeUp > 0 ? ` (${madeUp === 1 ? "1 invented fighter" : `${madeUp} invented fighters`})` : ""}.
        </p>
        <ButtonLink small href="/desk/settings?tab=try">
          Open Try it
        </ButtonLink>
        <Button
          small
          variant="danger"
          disabled={busy}
          onClick={() =>
            act(
              { action: "clearDemo" },
              {
                confirm:
                  "Clear the made-up tournament? Every made-up fighter and division, their matches and any scores entered for them are removed. Real fighters and matches are not touched.",
              },
            )
          }
        >
          Clear it
        </Button>
      </div>
    );
  }
  if (!data.demoLoaded) {
    return (
      <div className="flex flex-col gap-5">
        <Card
          title="Try it with a made-up tournament"
          description="Invented fighters and matches on three rings, to try scoring, the overview and the live page. One button clears it."
          data-try-it
        >
          <HowThisWorks>
            <p>
              It adds twelve invented fighters in two divisions, with matches on three rings. The event is given three rings if it has
              fewer. Everything it adds is marked as made up, and clearing it removes only that.
            </p>
          </HowThisWorks>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => act({ action: "loadDemo" })}>
              Load the made-up tournament
            </Button>
            <Button disabled={busy} onClick={() => act({ action: "loadTwoDayDemo" })}>
              Try a two-day event
            </Button>
          </div>
          <p className="hint">A two-day event puts one made-up division on each of two days, adding a second day to the event if it has one.</p>
        </Card>
        {place === "settings" && data.divisions.length > 0 && <AddMadeUpFighters data={data} act={act} busy={busy} />}
      </div>
    );
  }
  const rings = [1, 2, 3].filter((number) => number <= data.tournament.ringCount);
  const madeUp = data.fighters.filter((fighter) => fighter.isDemo).length;
  const demoDivisions = data.divisions.filter((division) => division.isDemo);
  return (
    <div className="flex flex-col gap-5">
      <Card
        title="Made-up tournament loaded"
        description={`${madeUp === 1 ? "1 invented fighter" : `${madeUp} invented fighters`}${demoDivisions.length > 0 ? ` in ${demoDivisions.length === 1 ? "1 made-up division" : `${demoDivisions.length} made-up divisions`}` : ""}. Everything made up is cleared with one button.`}
        data-try-it
      >
        <div className="flex flex-col gap-3">
          {demoDivisions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {demoDivisions.map((division) => (
                <ButtonLink key={division.id} small href={`/desk/division/${division.id}`}>
                  Run {division.name}
                </ButtonLink>
              ))}
            </div>
          )}
          <ul className="flex flex-col gap-2">
            {rings.map((number) => (
              <li key={number} className="flex flex-wrap items-center gap-2">
                <span className="w-16 font-semibold">Ring {number}</span>
                <ButtonLink small href={`/start?ring=${number}`} target="_blank" rel="noreferrer">
                  Scorekeeper
                </ButtonLink>
                <ButtonLink small href={`/ring/${number}/board`} target="_blank" rel="noreferrer">
                  Scoreboard
                </ButtonLink>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <ButtonLink small href="/overview" target="_blank" rel="noreferrer">
              Overview screen
            </ButtonLink>
            <ButtonLink small href="/live" target="_blank" rel="noreferrer">
              Live page for phones
            </ButtonLink>
            <Button
              small
              variant="danger"
              disabled={busy}
              onClick={() =>
                act(
                  { action: "clearDemo" },
                  {
                    confirm:
                      "Clear the made-up tournament? Every made-up fighter and division, their matches and any scores entered for them are removed. Real fighters and matches are not touched.",
                  },
                )
              }
            >
              Clear the made-up tournament
            </Button>
            {data.days.list.length < 2 && (
              <Button small disabled={busy} onClick={() => act({ action: "loadTwoDayDemo" })}>
                Try a two-day event
              </Button>
            )}
          </div>
          <HowThisWorks title="What to try">
            <p>Open a scorekeeper for each ring in its own window, and the overview in another. Start the clock on ring 1 and score a match: the scoreboard and the overview follow.</p>
            <p>
              Three fighters are in both divisions. While Marit Solberg is fighting on ring 1, ring 2 passes over her match there and offers the
              next one. Tap Not here beside a name to see the final call.
            </p>
            <p>
              Ring 2 is the women&apos;s division, which checks the gear sticker at the ring: its scorekeeper opens with a gear check list. Tap
              Sticker seen for a pair and their match can start, or No sticker to send one to the gear table and see the desk&apos;s alert.
            </p>
            {data.days.list.length > 1 && (
              <p>
                The event is over {data.days.list.length} days. The rings only offer the running day&apos;s matches, so ring 2 waits until the
                women&apos;s division&apos;s day is running: change it at the top of Today. Check-in, the planner and the guide show one day at a time.
              </p>
            )}
            <p>
              To try a whole division, press Run beside it: draw the pools, put their matches on the rings, score them (or fill a pool with
              made-up results), confirm who advances, and play the bracket to the final. Add made-up fighters below to try big pools and brackets.
            </p>
          </HowThisWorks>
        </div>
      </Card>
      <AddMadeUpFighters data={data} act={act} busy={busy} />
    </div>
  );
}

// More made-up fighters for any division, to try a big division: invented
// names and clubs, marked as made up.
function AddMadeUpFighters({ data, act, busy }: DeskSection) {
  const [count, setCount] = useState("16");
  const firstChoice = data.divisions.find((division) => division.isDemo)?.id ?? data.divisions[0]?.id;
  const [chosen, setChosen] = useState<string[]>(firstChoice ? [firstChoice] : []);
  const [ready, setReady] = useState(true);
  const picked = chosen.filter((id) => data.divisions.some((division) => division.id === id));
  const number = Number(count);
  const valid = Number.isInteger(number) && number >= 1 && number <= 200 && picked.length > 0;
  const real = data.divisions.filter((division) => picked.includes(division.id) && !division.isDemo);
  return (
    <Card title="Add made-up fighters" description="Invented names and clubs, to try big pools and brackets. They are cleared with the made-up tournament." data-add-made-up>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) void act({ action: "addMadeUpFighters", count: number, divisionIds: picked, ready });
        }}
      >
        <div>
          <label className="label" htmlFor="madeUpCount">
            How many, 1 to 200
          </label>
          <input id="madeUpCount" className="field w-32" type="number" inputMode="numeric" min={1} max={200} value={count} onChange={(event) => setCount(event.target.value)} required />
        </div>
        <fieldset>
          <legend className="label">Into which divisions</legend>
          <div className="grid gap-1 sm:grid-cols-2">
            {data.divisions.map((division) => (
              <label key={division.id} className="flex min-h-12 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="h-6 w-6 shrink-0"
                  checked={picked.includes(division.id)}
                  onChange={(event) => setChosen(event.target.checked ? [...picked, division.id] : picked.filter((id) => id !== division.id))}
                />
                <span className="min-w-0 break-words">
                  {division.name}
                  {division.isDemo ? <span className="text-soft"> (made up)</span> : null}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex min-h-12 cursor-pointer items-center gap-3">
          <input type="checkbox" className="h-6 w-6 shrink-0" checked={ready} onChange={(event) => setReady(event.target.checked)} />
          <span>They arrive checked in, with their gear passed</span>
        </label>
        {real.length > 0 && (
          <p className="notice notice-warn">
            {real.map((division) => division.name).join(" and ")} {real.length === 1 ? "is a real division" : "are real divisions"}. Made-up fighters
            added there are removed again when you clear the made-up tournament, with any matches they are in. Clear them before the real event.
          </p>
        )}
        <Button type="submit" className="self-start" disabled={busy || !valid}>
          Add {valid ? (number === 1 ? "1 made-up fighter" : `${number} made-up fighters`) : "made-up fighters"}
        </Button>
        {!valid && <p className="hint -mt-2">{picked.length === 0 ? "Tick at least one division first." : "Enter a number from 1 to 200 first."}</p>}
      </form>
    </Card>
  );
}
