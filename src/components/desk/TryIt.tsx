"use client";

// The made-up tournament: a box that loads invented fighters and matches
// on three rings so an organiser can try everything with no ring hardware,
// and clears them again. Shown on Today while it is loaded, and under
// Settings.
import { Button, ButtonLink, Card, HowThisWorks } from "../ui/parts";
import type { DeskSection } from "./use-desk";

export function TryIt({ data, act, busy }: DeskSection) {
  if (!data.demoLoaded) {
    return (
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
        <Button variant="primary" className="mt-3" disabled={busy} onClick={() => act({ action: "loadDemo" })}>
          Load the made-up tournament
        </Button>
      </Card>
    );
  }
  const rings = [1, 2, 3].filter((number) => number <= data.tournament.ringCount);
  return (
    <Card tone="accent" title="Made-up tournament loaded" description="Twelve invented fighters in two divisions, with matches on rings 1, 2 and 3." data-try-it>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {data.divisions
            .filter((division) => division.isDemo)
            .map((division) => (
              <ButtonLink key={division.id} variant="primary" small href={`/desk/division/${division.id}`}>
                Run {division.name}
              </ButtonLink>
            ))}
        </div>
        <ul className="flex flex-col gap-2">
          {rings.map((number) => (
            <li key={number} className="flex flex-wrap items-center gap-2">
              <span className="w-16 font-semibold">Ring {number}</span>
              <ButtonLink small href={`/start?ring=${number}`} target="_blank" rel="noreferrer">
                Scorekeeper
              </ButtonLink>
              <ButtonLink small variant="quiet" href={`/ring/${number}/board`} target="_blank" rel="noreferrer">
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
                { confirm: "Clear the made-up tournament? Its fighters, matches and any scores entered for them are removed. Real fighters and matches are not touched." },
              )
            }
          >
            Clear the made-up tournament
          </Button>
        </div>
        <HowThisWorks title="What to try">
          <p>Open a scorekeeper for each ring in its own window, and the overview in another. Start the clock on ring 1 and score a match: the scoreboard and the overview follow.</p>
          <p>
            Three fighters are in both divisions. While Marit Solberg is fighting on ring 1, ring 2 passes over her match there and offers the
            next one. Tap Not here beside a name to see the final call.
          </p>
          <p>
            Ring 2 is the women&apos;s division, which checks the gear sticker at the ring: tap Sticker seen for both fighters before Start,
            or No sticker to send one to the gear table and see the desk&apos;s alert.
          </p>
          <p>
            To try a whole division, press Run beside it: draw the pools, put their matches on the rings, score them (or fill a pool with
            made-up results), confirm who advances, and play the bracket to the final.
          </p>
        </HowThisWorks>
      </div>
    </Card>
  );
}
