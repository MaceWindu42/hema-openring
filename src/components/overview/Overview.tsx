"use client";

// The overview screen: every ring at once, for a TV placed away from the
// rings. Nothing on it needs a click. It reads the public picture of the
// event once a second and draws it, turns its own pages, and carries on by
// itself if the server goes away and comes back.
//
// What to show is worked out in src/lib/overview.ts. This file only draws.
// The type sizes come from each panel's own size (see ".ov-panel" in
// globals.css), so the same panel reads well alone on the screen or as one
// of nine.
import { useEffect, useRef, useState } from "react";
import { APP_NAME } from "@/lib/app";
import {
  announcementAt,
  announcementsAt,
  bracketSections,
  buildPages,
  callShowing,
  clockLabel,
  clockShown,
  finalCallText,
  howItEnded,
  pageIndexAt,
  resultLine,
  startScorecards,
  stepScorecards,
  type Announcement,
  type OverviewPage,
  type ScorecardQueue,
  type UpNextRing,
} from "@/lib/overview";
import { describeOverviewView, EVERYTHING, readOverviewView, type OverviewView } from "@/lib/overview-view";
import { lookStyle, type Look } from "@/lib/look";
import { lookForDivision, type PublicCurrent, type PublicFighter, type PublicResult, type PublicRing, type PublicState } from "@/lib/public-types";
import type { CallInfo } from "@/lib/ring-types";
import { formatClock } from "@/lib/scoring/describe";
import { divisionAndStage } from "@/lib/tournament/stage";
import { FullScreenButton } from "../FullScreenButton";
import { Logo } from "../Logo";
import { BracketDiagram } from "../division/Bracket";
import { placeText } from "../division/Placings";
import { PoolTable, poolProgress } from "../division/PoolTable";
import { linkStatusOf, useNow, usePublicState } from "../use-public-state";

// How often the screen checks in, which is also how soon it picks up a new
// setting from the desk.
const CHECK_IN_MS = 4000;

export function Overview() {
  const live = usePublicState("overview");
  const now = useNow(250);
  const [view, setView] = useState<OverviewView>(EVERYTHING);

  // Tell the server this screen is alive, so the desk can list it as
  // connected when it was set as an overview screen at start-up. The answer
  // says what the organiser set this screen to show. A screen opened
  // without start-up has no setting and shows everything.
  useEffect(() => {
    // Never a second check-in while one is still waiting for its answer.
    let waiting = false;
    const ping = () => {
      if (waiting) return;
      waiting = true;
      void fetch("/api/device/me", { cache: "no-store", credentials: "same-origin" })
        .then((response) => (response.ok ? response.json() : null))
        .then((info: { device?: { role?: string; overviewView?: unknown } | null } | null) => {
          if (!info) return;
          const next = info.device?.role === "overview" && info.device.overviewView ? readOverviewView(JSON.stringify(info.device.overviewView)) : EVERYTHING;
          setView((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
        })
        .catch(() => undefined)
        .finally(() => {
          waiting = false;
        });
    };
    ping();
    const timer = setInterval(ping, CHECK_IN_MS);
    return () => clearInterval(timer);
  }, []);

  const { state } = live;
  const serverNowForCards = now + live.offsetMs;
  const pagesForCards = state ? buildPages(state, serverNowForCards, view) : [];
  const pageForCards = state ? (pagesForCards[pageIndexAt(pagesForCards.length, serverNowForCards, state.pageSeconds)] ?? null) : null;
  // A card must never hide a match under way for long.
  const covering = pageForCards?.kind === "rings" && pageForCards.rings.some((ring) => ring.current?.started);
  const scorecard = useScorecard(state, view, live.offsetMs, covering);
  if (!state) {
    return (
      <Frame>
        <div className="m-auto p-[4vw] text-center">
          <p className="text-[clamp(1.5rem,4vw,4rem)] font-bold">{APP_NAME}</p>
          <p className="mt-[3vh] text-[clamp(1.5rem,5vw,5rem)] font-bold text-accent">
            {live.notSetUp ? "The event has not been set up yet" : "Connecting to the server"}
          </p>
          <p className="mt-[3vh] text-[clamp(1rem,2.2vw,2.2rem)] text-soft">
            {live.notSetUp
              ? "The organiser sets the event up at the server. This screen will carry on by itself after that."
              : "This screen keeps trying by itself."}
          </p>
        </div>
      </Frame>
    );
  }

  const serverNow = now + live.offsetMs;
  // One slow answer is "slow connection". Only after several answers in a
  // row are missing (see link-health.ts) does the screen say it is
  // reconnecting, and then no score on it can be trusted, so every ring is
  // shown as not connected until the server answers again.
  const link = linkStatusOf(live, now);
  const stale = link === "offline";
  const lost = stale;

  const pages = buildPages(state, serverNow, view);
  const index = pageIndexAt(pages.length, serverNow, state.pageSeconds);
  const page = pages[index] ?? null;
  const announcement = announcementAt(announcementsAt(state, serverNow, view), serverNow);
  const viewText =
    view.show === "everything"
      ? null
      : describeOverviewView(view, {
          divisions: [...state.divisions.map((item) => ({ id: item.id, name: item.name })), ...state.finished.map((item) => ({ id: item.divisionId, name: item.division }))],
          sections: state.divisions.flatMap((item) =>
            item.bracket ? bracketSections(item.bracket).map((section) => ({ divisionId: item.id, key: section.key, label: section.label ?? "the whole bracket" })) : [],
          ),
        });

  return (
    <Frame>
      <header className="flex items-center gap-[2vw] px-[1.5vw] pt-[1vh] text-[clamp(1rem,min(2.2vw,3.6vh),2.4rem)]">
        {state.look?.logo && <Logo src={state.look.logo} className="-my-[0.3vh] h-[clamp(1.6rem,min(3.6vw,6vh),4rem)] max-w-[16vw]" />}
        <p className="min-w-0 flex-1 truncate font-bold">
          {state.tournamentName}
          {viewText && <span className="font-normal text-soft"> · {viewText}</span>}
        </p>
        {stale && (
          <p className="shrink-0 rounded-full bg-warn px-[1.2vw] py-[0.3vh] font-bold text-black" role="status">
            Reconnecting
          </p>
        )}
        {link === "slow" && (
          <p className="shrink-0 rounded-full border-2 border-warn px-[1.2vw] py-[0.3vh] font-bold" role="status">
            Slow connection
          </p>
        )}
        {pages.length > 1 && (
          <p className="flex shrink-0 items-center gap-[0.6vw]" aria-label={`Page ${index + 1} of ${pages.length}`}>
            {pages.map((item, position) => (
              <span key={item.key} className={`block h-[1.4vh] w-[1.4vh] rounded-full ${position === index ? "bg-accent" : "bg-line"}`} />
            ))}
          </p>
        )}
      </header>

      <main className="flex min-h-0 flex-1 flex-col p-[1vw]">
        {!page && view.show === "everything" && (
          <div className="m-auto text-center">
            <p className="text-[clamp(2rem,6vw,6rem)] font-bold">No matches are on or waiting</p>
            <p className="mt-[2vh] text-[clamp(1rem,2.4vw,2.4rem)] text-soft">Rings appear here by themselves as soon as they have matches.</p>
          </div>
        )}
        {!page && view.show !== "everything" && (
          <div className="m-auto text-center">
            <p className="text-[clamp(2rem,6vw,6rem)] font-bold">Nothing to show here yet</p>
            <p className="mt-[2vh] text-[clamp(1rem,2.4vw,2.4rem)] text-soft">This screen is set to show: {lowerFirst(viewText ?? "")}. It fills in by itself.</p>
          </div>
        )}
        {page?.kind === "rings" && <RingGrid page={page} state={state} serverNow={serverNow} lost={lost} />}
        {page?.kind === "upNext" && <UpNextPage rings={page.rings} state={state} />}
        {page?.kind === "pools" && <PoolsPage page={page} />}
        {page?.kind === "bracket" && <BracketPage page={page} look={lookForDivision(state, page.divisionId)} />}
      </main>

      {announcement && <AnnouncementBar announcement={announcement} state={state} serverNow={serverNow} />}
      {scorecard && <Scorecard result={scorecard} state={state} />}
    </Frame>
  );
}

// The scorecard to pop up just now, if any. The queue moves on by itself,
// four times a second, from the latest picture of the event.
function useScorecard(state: PublicState | null, view: OverviewView, offsetMs: number, covering: boolean): PublicResult | null {
  const [queue, setQueue] = useState<ScorecardQueue | null>(null);
  const latest = useRef({ state, view, offsetMs, covering });
  useEffect(() => {
    latest.current = { state, view, offsetMs, covering };
  });
  useEffect(() => {
    const timer = setInterval(() => {
      const { state: picture, view: shown, offsetMs: offset, covering: busy } = latest.current;
      if (!picture) return;
      setQueue((before) => stepScorecards(before ?? startScorecards(picture), picture, shown, Date.now() + offset, busy));
    }, 250);
    return () => clearInterval(timer);
  }, []);
  return queue?.showing?.result ?? null;
}

// A match's result, large, over the page for a few seconds: both fighters
// in their corner colours with the score, the winner, how it ended, and the
// division and stage.
function Scorecard({ result, state }: { result: PublicResult; state: Looks }) {
  const look = lookForDivision(state, result.divisionId);
  const side = (corner: "red" | "blue") => {
    const fighter = result[corner];
    const won = result.winner === corner;
    return (
      <div
        className={`flex min-w-0 flex-col items-center justify-center gap-[1vh] rounded-[1.5vw] p-[2vw] text-center ${corner === "red" ? "corner-red" : "corner-blue"} ${
          result.winner === "red" || result.winner === "blue" ? (won ? "" : "opacity-70") : ""
        }`}
      >
        <p className="text-[clamp(1rem,min(2vw,3.4vh),2.4rem)] font-bold uppercase tracking-widest">
          {look[corner].name}
          {won ? ": winner" : ""}
        </p>
        <p className="line-clamp-2 max-w-full break-words text-[clamp(1.8rem,min(4.6vw,8vh),6rem)] font-black leading-[1.1]">{fighter.name}</p>
        <p className="max-w-full truncate text-[clamp(1rem,min(2.2vw,3.6vh),2.6rem)]">{fighter.club}</p>
        <p className="digits text-[clamp(3rem,min(11vw,20vh),14rem)] font-black leading-none">{result.score[corner]}</p>
      </div>
    );
  };
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center bg-black/70 p-[3vh_4vw]" role="status" data-ov-scorecard>
      <div className="winner-in flex max-h-full w-full max-w-[92vw] flex-col gap-[2vh] rounded-[2vw] border-4 border-accent bg-panel p-[2.5vh_2.5vw]" style={lookStyle(look)}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-[2vw]">
          <p className="truncate text-[clamp(1.4rem,min(3.4vw,6vh),4.4rem)] font-black leading-tight">
            <span className="text-accent">Ring {result.ringNumber}</span> {divisionAndStage(result.division, result.stage)}
          </p>
          <p className="text-[clamp(1.2rem,min(2.8vw,5vh),3.4rem)] font-bold text-soft">{howItEnded(result.reason)}</p>
        </div>
        <div className="grid min-h-0 grid-cols-2 gap-[2vw]">
          {side("red")}
          {side("blue")}
        </div>
        <p className="text-center text-[clamp(1.4rem,min(3.4vw,6vh),4.4rem)] font-black leading-tight">{result.text}</p>
      </div>
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ink">
      <FullScreenButton fadeAfterMs={8000} />
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The live grid
// ---------------------------------------------------------------------------

// Which looks to draw with: the event's, and each division's.
type Looks = Pick<PublicState, "look" | "divisionLooks">;

function RingGrid({ page, state, serverNow, lost }: { page: Extract<OverviewPage, { kind: "rings" }>; state: Looks; serverNow: number; lost: boolean }) {
  return (
    <div
      className="grid min-h-0 flex-1 gap-[1vw]"
      style={{
        gridTemplateColumns: `repeat(${page.layout.columns}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${page.layout.rows}, minmax(0, 1fr))`,
      }}
    >
      {page.rings.map((ring) => (
        <RingPanel key={ring.number} ring={ring} state={state} serverNow={serverNow} lost={lost} />
      ))}
    </div>
  );
}

function RingPanel({ ring, state, serverNow, lost }: { ring: PublicRing; state: Looks; serverNow: number; lost: boolean }) {
  const current = ring.current;
  const look = lookForDivision(state, current?.divisionId ?? ring.lastResult?.divisionId);
  // A division with a logo of its own shows it beside its name.
  const ownLogo = look.logo && look.logo !== state.look?.logo ? look.logo : null;
  // A match is under way but nothing has been heard from the ring's screen:
  // the score could be minutes old, so it is not shown.
  const notConnected = current !== null && current.started && (lost || ring.connected !== true);

  return (
    <section
      className="ov-panel min-h-0 min-w-0 overflow-hidden rounded-[1.2vw] border-2 border-line bg-panel"
      aria-label={`Ring ${ring.number}`}
      style={lookStyle(look)}
    >
      <div className="ov-inner flex h-full flex-col">
        <div className="flex items-center gap-[3cqw]">
          <p className="ov-l shrink-0 font-black leading-none">Ring {ring.number}</p>
          {ownLogo && <Logo src={ownLogo} className="h-[var(--ov-l)] max-w-[20cqw]" />}
          <p className="ov-s min-w-0 flex-1 truncate text-soft">{current ? divisionAndStage(current.division, current.stage) : ""}</p>
        </div>
        {notConnected && current ? (
          <NotConnected match={current} />
        ) : current && current.started ? (
          <LiveScore match={current} serverNow={serverNow} />
        ) : (
          <BetweenMatches ring={ring} serverNow={serverNow} />
        )}
      </div>
    </section>
  );
}

function LiveScore({ match, serverNow }: { match: PublicCurrent; serverNow: number }) {
  const shown = clockShown(match, serverNow);
  const label = clockLabel(match, shown.timeUp);
  const paused = match.onHold;
  return (
    <div className="ov-fighters min-h-0 flex-1">
      <ScoreBlock side="red" fighter={match.red} score={match.score.red} />
      <div className="ov-mid flex flex-col items-center justify-center text-center">
        <p className={`ov-clock digits font-black leading-none ${shown.timeUp ? "text-accent" : ""}`}>{formatClock(shown.ms)}</p>
        <p
          className={`ov-s mt-[0.3em] rounded-[0.7em] px-[0.7em] py-[0.15em] font-bold leading-[1.15] ${
            paused || match.finishText || shown.timeUp || match.phase === "suddenDeath"
              ? "bg-accent text-black"
              : match.clock.running
                ? "bg-good text-black"
                : "bg-raised text-white"
          } ${match.phase === "suddenDeath" && !match.finishText ? "uppercase" : ""}`}
        >
          {label}
        </p>
      </div>
      <ScoreBlock side="blue" fighter={match.blue} score={match.score.blue} />
    </div>
  );
}

function ScoreBlock({ side, fighter, score }: { side: "red" | "blue"; fighter: PublicFighter; score: number }) {
  return (
    <div className={`ov-block flex min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden text-center ${side === "red" ? "corner-red" : "corner-blue"}`}>
      <p className="ov-l line-clamp-2 max-w-full break-words font-bold leading-[1.2]">{fighter.name}</p>
      <p className="ov-s max-w-full truncate">{fighter.club}</p>
      <p className="ov-xl digits font-black leading-[0.95]">{score}</p>
    </div>
  );
}

function NotConnected({ match }: { match: PublicCurrent }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[0.4em] text-center">
      <p className="ov-l rounded-[0.4em] bg-warn px-[0.6em] py-[0.1em] font-black text-black">Not connected</p>
      <p className="ov-m line-clamp-3 font-bold leading-tight">
        {match.red.name} against {match.blue.name}
      </p>
      <p className="ov-s text-soft">The score shows again when this ring&apos;s screen is back.</p>
    </div>
  );
}

// A ring between matches: the result just finished, and who is next.
function BetweenMatches({ ring, serverNow }: { ring: PublicRing; serverNow: number }) {
  const next = ring.current;
  const blocked = ring.waiting.find((match) => match.waitingFor) ?? null;
  const call = next?.call && callShowing(next.call, serverNow) ? next.call : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center gap-[var(--ov-gap)] overflow-hidden">
      {ring.lastResult && <LastResult result={ring.lastResult} />}
      {next ? (
        <>
          <p className="ov-s font-bold uppercase tracking-widest text-accent">Up next</p>
          <div className="ov-next-pair">
            <NameBlock side="red" fighter={next.red} called={call?.side === "red"} />
            <NameBlock side="blue" fighter={next.blue} called={call?.side === "blue"} />
          </div>
          {call && <CallLine call={call} ringNumber={ring.number} serverNow={serverNow} />}
          {!call && blocked?.waitingFor && <p className="ov-s text-soft">Before that: {lowerFirst(blocked.waitingFor)}.</p>}
        </>
      ) : blocked?.waitingFor ? (
        <p className="ov-m font-bold leading-tight">{blocked.waitingFor}</p>
      ) : (
        <p className="ov-m text-soft">No more matches waiting on this ring.</p>
      )}
    </div>
  );
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function LastResult({ result }: { result: PublicResult }) {
  return (
    <div>
      <p className="ov-s font-bold uppercase tracking-widest text-soft">Just finished</p>
      <p className="ov-m line-clamp-2 font-bold leading-tight">{resultLine(result)}</p>
    </div>
  );
}

function NameBlock({ side, fighter, called }: { side: "red" | "blue"; fighter: PublicFighter; called: boolean }) {
  return (
    <div className={`ov-block flex min-w-0 flex-col justify-center overflow-hidden ${side === "red" ? "corner-red" : "corner-blue"} ${called ? "outline-accent ov-called" : ""}`}>
      <p className="ov-l line-clamp-2 break-words font-bold leading-[1.2]">{fighter.name}</p>
      <p className="ov-s truncate">{fighter.club}</p>
    </div>
  );
}

function CallLine({ call, ringNumber, serverNow }: { call: CallInfo; ringNumber: number; serverNow: number }) {
  const left = call.endsAt === null ? null : Math.max(0, call.endsAt - serverNow);
  return (
    <p className="ov-m rounded-[0.4em] bg-accent px-[0.5em] py-[0.1em] font-black leading-tight text-black">
      {finalCallText(call.name, ringNumber)}
      {left !== null && <span className="digits"> {left > 0 ? formatClock(left + 999) : "Time is up"}</span>}
    </p>
  );
}

// ---------------------------------------------------------------------------
// The "Up next" page
// ---------------------------------------------------------------------------

function UpNextPage({ rings, state }: { rings: UpNextRing[]; state: Looks }) {
  const columns = rings.length <= 3 ? rings.length : rings.length === 4 ? 2 : 3;
  const rows = Math.ceil(rings.length / columns);
  // The most matches any ring lists, which sets the type size for them all.
  const lines = Math.max(2, ...rings.map((ring) => ring.matches.length));
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[1vh]">
      <p className="text-[clamp(1.2rem,min(3.4vw,5.5vh),4rem)] font-black leading-none text-accent">Up next</p>
      <div
        className="grid min-h-0 flex-1 gap-[1vw]"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
      >
        {rings.map((ring) => (
          <section key={ring.number} className="ov-panel min-h-0 min-w-0 overflow-hidden rounded-[1.2vw] border-2 border-line bg-panel" aria-label={`Up next on ring ${ring.number}`}>
            <div className="ov-inner ov-list flex h-full flex-col" style={{ "--ov-rows": lines } as React.CSSProperties}>
              <p className="ov-l font-black leading-none">Ring {ring.number}</p>
              <ol className="flex min-h-0 flex-1 flex-col justify-around">
                {ring.matches.map((match, position) => (
                  <li key={match.id} className="flex min-w-0 items-start gap-[0.4em]" style={lookStyle(lookForDivision(state, match.divisionId))}>
                    <span className="ov-m digits w-[1.1em] shrink-0 leading-[1.2] text-soft">{position + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="ov-m block truncate font-bold leading-[1.2]">
                        <span className="ov-dot dot-red" />
                        {match.red.name}
                      </span>
                      <span className="ov-m block truncate font-bold leading-[1.2]">
                        <span className="ov-dot dot-blue" />
                        {match.blue.name}
                      </span>
                      <span className="ov-s block truncate text-soft">
                        {divisionAndStage(match.division, match.stage)}
                        {"waitingFor" in match && match.waitingFor ? `. ${match.waitingFor}` : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              {ring.more > 0 && <p className="ov-s text-soft">and {ring.more} more</p>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

function AnnouncementBar({ announcement, state, serverNow }: { announcement: Announcement; state: Looks; serverNow: number }) {
  if (announcement.kind === "finalCall") {
    const left = announcement.endsAt === null ? null : Math.max(0, announcement.endsAt - serverNow);
    return (
      <div className="flex items-center justify-center gap-[3vw] bg-accent px-[2vw] py-[1.2vh] text-black" role="status">
        <p className="min-w-0 text-center text-[clamp(1.4rem,min(4.2vw,8vh),6rem)] font-black leading-[1.1]">
          {finalCallText(announcement.name, announcement.ringNumber)}
        </p>
        {left !== null && <p className="digits shrink-0 text-[clamp(1.4rem,min(4.2vw,8vh),6rem)] font-black leading-none">{formatClock(left + 999)}</p>}
      </div>
    );
  }
  const { result } = announcement;
  const tone = result.reason === "forfeit" ? "bg-raised" : result.winner === "red" ? "corner-red" : result.winner === "blue" ? "corner-blue" : "bg-raised";
  return (
    <div className={`flex items-center justify-center px-[2vw] py-[1.2vh] ${tone}`} role="status" style={lookStyle(lookForDivision(state, result.divisionId))}>
      <p className="min-w-0 text-center text-[clamp(1.4rem,min(4.2vw,8vh),6rem)] font-black leading-[1.1]">
        Ring {announcement.ringNumber}: {resultLine(result)}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pool tables and brackets
// ---------------------------------------------------------------------------

function PageTitle({ division, what, part }: { division: string; what: string; part: string | null }) {
  return (
    <p className="truncate text-[clamp(1.2rem,min(3.4vw,5.5vh),4rem)] font-black leading-none">
      <span className="text-accent">{division}</span> <span className="text-soft">{what}</span>
      {part && <span className="text-soft">, {part}</span>}
    </p>
  );
}

// Some of a division's pool tables, each in its own panel. The type in a
// panel is as large as the number of rows leaves room for.
function PoolsPage({ page }: { page: Extract<OverviewPage, { kind: "pools" }> }) {
  const layout = page.pools.length === 4 ? { columns: 2, rows: 2 } : { columns: page.pools.length, rows: 1 };
  const rows = Math.max(2, ...page.pools.map((pool) => pool.rows.length));
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[1vh]">
      <PageTitle division={page.division} what="pools" part={page.part} />
      <div
        className="grid min-h-0 flex-1 gap-[1vw]"
        style={{ gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))` }}
      >
        {page.pools.map((pool) => (
          <section key={pool.number} className="ov-panel min-h-0 min-w-0 overflow-hidden rounded-[1.2vw] border-2 border-line bg-panel" aria-label={pool.name} data-ov-pool={pool.number}>
            <div className="flex h-full flex-col p-[2.4cqh]" style={{ fontSize: `min(calc(86cqh / (${rows} * 2.25 + 3.4)), 4.4cqw)` }}>
              <div className="flex items-baseline justify-between gap-[0.6em]">
                <p className="text-[1.35em] font-black leading-none">{pool.name}</p>
                <p className="truncate text-[0.8em] text-soft">
                  Ring {pool.ringNumber}. {poolProgress(pool)}
                </p>
              </div>
              <div className="mt-[0.4em] min-h-0 flex-1">
                <PoolTable rows={pool.rows} columns={page.columns} caption={`${pool.name} table`} />
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

// A division's bracket, or one part of a big one, across the whole screen.
// A bracket of 16 is one page: eight first-round matches down the left.
function BracketPage({ page, look }: { page: Extract<OverviewPage, { kind: "bracket" }>; look: Look }) {
  const tallest = Math.max(1, ...page.rounds.map((round) => round.matches.length + (round.round === 2 && page.bronze ? 1.4 : 0)));
  const columns = Math.max(1, page.rounds.length);
  // A part of a double elimination bracket names itself: "Open longsword
  // losers bracket, ring 2" rather than "Open longsword bracket, losers
  // bracket, ring 2".
  const own = page.part ? /^(winners bracket|losers bracket|grand final)(?:, (.*))?$/.exec(page.part) : null;
  // The losers bracket and the grand final have longer "where from" lines
  // ("Winner of the losers final"), so their type is a little smaller, and
  // the grand final's two matches are not drawn wider than three columns'.
  const wordy = own !== null && own[1] !== "winners bracket";
  const perColumn = wordy ? 14 : 12;
  const across = own?.[1] === "grand final" ? Math.max(3, columns) : columns;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[1vh]" style={lookStyle(look)}>
      <PageTitle division={page.division} what={own ? own[1] : "bracket"} part={own ? (own[2] ?? null) : page.part} />
      {page.podium && page.podium.length > 0 && (
        <p className="truncate text-[clamp(1rem,min(2.6vw,4.4vh),3rem)] font-bold" data-ov-podium>
          <span className={page.final ? "text-good" : "text-warn"}>{page.final ? "Final placings: " : "Provisional placings: "}</span>
          {page.podium.map((placing) => `${placeText(placing)} ${placing.fighter.name}`).join(". ")}
        </p>
      )}
      <section className="ov-panel min-h-0 flex-1 overflow-hidden rounded-[1.2vw] border-2 border-line bg-panel" aria-label={`${page.division} bracket`} data-ov-bracket>
        <div className="h-full p-[2cqh]" style={{ fontSize: `min(calc(90cqh / (${tallest} * 3.9 + 3.5)), calc(96cqw / (${across} * ${perColumn})))` }}>
          <BracketDiagram rounds={page.rounds} bronze={page.bronze} showStatus={false} />
        </div>
      </section>
    </div>
  );
}
