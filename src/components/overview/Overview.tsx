"use client";

// The overview screen: every ring at once, for a TV placed away from the
// rings. Nothing on it needs a click. It reads the public picture of the
// event once a second and draws it, turns its own pages, and carries on by
// itself if the server goes away and comes back.
//
// What to show is worked out in src/lib/overview.ts. This file only draws.
// Sizes are pixels on a 1080p screen times --px, and a ring's tile sizes
// itself from its own box (see overview.css).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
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
  heldShort,
  shortName,
  howItEnded,
  pageIndexAt,
  resultLine,
  ringList,
  STRIP_PER_LINE,
  startScorecards,
  stepScorecards,
  type Announcement,
  type DueNext,
  type OverviewPage,
  type PoolCard,
  type RingTile,
  type ScorecardQueue,
  type TileLayout,
} from "@/lib/overview";
import { MATCH_STATE_TONE, MATCH_STATE_WORDS, STATE_TONE_CLASSES, matchStateOf, type StateTone } from "@/lib/match-state-tone";
import { describeOverviewView, EVERYTHING, readOverviewView, type OverviewView } from "@/lib/overview-view";
import { lookStyle, type Look } from "@/lib/look";
import { lookForDivision, type PublicCurrent, type PublicFighter, type PublicResult, type PublicState, type PublicWaiting } from "@/lib/public-types";
import { formatClock } from "@/lib/scoring/describe";
import { divisionAndStage } from "@/lib/tournament/stage";
import { FullScreenButton } from "../FullScreenButton";
import { Logo } from "../Logo";
import { OpenRingMark } from "../OpenRingMark";
import { BracketTree, treeSize } from "../division/Bracket";
import { placeText } from "../division/Placings";
import { numberText, poolProgress } from "../division/PoolTable";
import { stillToComeLine } from "@/lib/to-come";
import { linkStatusOf, useNow, usePublicState } from "../use-public-state";
import "./overview.css";

// How often the screen checks in, which is also how soon it picks up a new
// setting from the desk.
const CHECK_IN_MS = 4000;

// A size in pixels on a 1080p screen.
const px = (value: number) => `calc(${value} * var(--px))`;

export function Overview() {
  const live = usePublicState("overview");
  const now = useNow(250);
  const [view, setView] = useState<OverviewView>(EVERYTHING);
  // "Show its name" from the desk: this screen's name and, on this
  // browser's clock, until when to show it.
  const [named, setNamed] = useState<{ label: string; until: number } | null>(null);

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
        .then((info: { device?: { role?: string; label?: string; overviewView?: unknown; showNameUntil?: number | null } | null; serverNow?: number } | null) => {
          if (!info) return;
          const next = info.device?.role === "overview" && info.device.overviewView ? readOverviewView(JSON.stringify(info.device.overviewView)) : EVERYTHING;
          setView((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
          const until = info.device?.role === "overview" ? info.device.showNameUntil : null;
          if (typeof until === "number" && typeof info.serverNow === "number" && until > info.serverNow) {
            // "Screen 4, Chrome on Linux": the name is the part before the comma.
            setNamed({ label: (info.device?.label ?? "").split(",")[0].trim(), until: Date.now() + (until - info.serverNow) });
          }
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
  const covering = pageForCards?.kind === "rings" && pageForCards.tiles.some((tile) => tile.main.kind === "live");
  const scorecard = useScorecard(state, view, live.offsetMs, covering);
  if (!state) {
    return (
      <Frame>
        <div className="m-auto flex flex-col items-center text-center" style={{ padding: px(60) }} role="status">
          <OpenRingMark className="h-[min(7.3vw,13vh)] w-[min(7.3vw,13vh)] mb-[2.6vh]" />
          <p className="font-bold" style={{ fontSize: px(48) }}>
            {APP_NAME}
          </p>
          <p className="font-bold text-accent" style={{ fontSize: px(64), marginTop: px(24) }}>
            {live.notSetUp ? "The event has not been set up yet" : "Connecting to the server"}
          </p>
          <p className="text-soft" style={{ fontSize: px(32), marginTop: px(24) }}>
            {live.notSetUp ? "The organiser sets the event up at the server. This screen will carry on by itself after that." : "This screen keeps trying by itself."}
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
  const lost = link === "offline";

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
      <header className="flex shrink-0 items-center" style={{ gap: px(24), padding: `${px(12)} ${px(18)} 0`, height: px(66), fontSize: px(30) }}>
        {state.look?.logo && (
          <span className="flex shrink-0" style={{ height: px(46) }}>
            <Logo src={state.look.logo} className="h-full max-w-[16vw]" />
          </span>
        )}
        <p className="min-w-0 flex-1 truncate font-bold" title={viewText ? `${state.tournamentName}. ${viewText}` : state.tournamentName}>
          {state.tournamentName}
          {viewText && <span className="font-normal text-soft">. {viewText}</span>}
        </p>
        {lost && (
          <p className="shrink-0 rounded-full bg-warn font-bold text-black" style={{ padding: `${px(4)} ${px(18)}` }} role="status">
            Reconnecting
          </p>
        )}
        {link === "slow" && (
          <p className="shrink-0 rounded-full border-2 border-warn font-bold" style={{ padding: `${px(4)} ${px(18)}` }} role="status">
            Slow connection
          </p>
        )}
        {pages.length > 1 && (
          <p className="flex shrink-0 items-center" style={{ gap: px(10) }} aria-label={`Page ${index + 1} of ${pages.length}`}>
            {pages.map((item, position) => (
              <span key={item.key} className={`block rounded-full ${position === index ? "bg-accent" : "bg-line"}`} style={{ width: px(14), height: px(14) }} />
            ))}
          </p>
        )}
      </header>

      <main className="flex min-h-0 flex-1 flex-col" style={{ padding: px(16) }}>
        {!page && (
          <div className="m-auto text-center">
            <p className="font-bold" style={{ fontSize: px(72) }}>
              {view.show === "everything" ? "No matches are on or waiting" : "Nothing to show here yet"}
            </p>
            <p className="text-soft" style={{ fontSize: px(34), marginTop: px(20) }}>
              {view.show === "everything" ? "Rings appear here by themselves as soon as they have matches." : `This screen is set to show: ${lowerFirst(viewText ?? "")}. It fills in by itself.`}
            </p>
          </div>
        )}
        {page?.kind === "rings" && <RingsPage page={page} state={state} serverNow={serverNow} lost={lost} />}
        {page?.kind === "pools" && <PoolsPage page={page} />}
        {page?.kind === "bracket" && <BracketPage page={page} look={lookForDivision(state, page.divisionId)} />}
      </main>

      {announcement && <AnnouncementBar announcement={announcement} state={state} serverNow={serverNow} />}
      {scorecard && <Scorecard result={scorecard} state={state} />}
      {named && now < named.until && <ScreenName label={named.label} />}
    </Frame>
  );
}

// This screen's own name, over everything, while the desk asks for it
// ("Show its name" on Rings and screens), so the TV can be told apart.
function ScreenName({ label }: { label: string }) {
  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-ink text-center" style={{ padding: px(60), gap: px(32) }} role="status" data-ov-screen-name>
      <p className="font-bold uppercase tracking-label text-soft" style={{ fontSize: px(48) }}>
        This screen is
      </p>
      <p className="max-w-full break-words font-black leading-none text-accent" style={{ fontSize: px(200) }}>
        {label || "Overview screen"}
      </p>
      <p className="text-soft" style={{ fontSize: px(40) }}>
        Rename it or choose what it shows on the desk, under Rings and screens.
      </p>
    </div>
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

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="ov-root flex h-dvh flex-col overflow-hidden bg-ink">
      <FullScreenButton />
      {children}
    </div>
  );
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

// Which looks to draw with: the event's, and each division's.
type Looks = Pick<PublicState, "look" | "divisionLooks">;

// ---------------------------------------------------------------------------
// The rings page
// ---------------------------------------------------------------------------

function RingsPage({ page, state, serverNow, lost }: { page: Extract<OverviewPage, { kind: "rings" }>; state: Looks; serverNow: number; lost: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ gap: px(16) }}>
      <div
        className="grid min-h-0 flex-1"
        style={{
          gap: px(16),
          gridTemplateColumns: `repeat(${page.layout.columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${page.layout.rows}, minmax(0, 1fr))`,
        }}
      >
        {page.tiles.map((tile) => (
          <Tile key={tile.number} tile={tile} state={state} serverNow={serverNow} lost={lost} layout={page.layout} />
        ))}
      </div>
      {page.strip && <Strip pairs={page.strip} />}
      {page.idle.length > 0 && (
        <p className="shrink-0 truncate text-soft" style={{ fontSize: px(30), lineHeight: px(40) }} data-ov-idle title={`${ringList(page.idle)}: no matches waiting`}>
          {ringList(page.idle)}: no matches waiting
        </p>
      )}
    </div>
  );
}

// The match a tile is about, for its look and its heading.
function tileMatch(tile: RingTile): PublicCurrent | PublicWaiting | PublicResult {
  return tile.main.kind === "finished" ? tile.main.result : tile.main.match;
}

function Tile({ tile, state, serverNow, lost, layout }: { tile: RingTile; state: Looks; serverNow: number; lost: boolean; layout: TileLayout }) {
  const { lines, clubs, wrap } = layout;
  const match = tileMatch(tile);
  const look = lookForDivision(state, match.divisionId);
  // A division with a logo of its own shows it beside the ring number.
  const ownLogo = look.logo && look.logo !== state.look?.logo ? look.logo : null;
  const main = tile.main;
  const live = main.kind === "live" ? main.match : null;
  // A match under way but nothing heard from the ring's screen lately: the
  // score could be minutes old, so it is not shown.
  const notConnected = live !== null && (lost || tile.connected !== true);
  const call = main.kind === "next" && main.match.call && callShowing(main.match.call, serverNow) ? main.match.call : null;
  const shown = live ? clockShown(live, serverNow) : null;
  const label = live && shown ? clockLabel(live, shown.timeUp, serverNow) : null;
  // Anything that changes what happens at the ring is a chip people notice,
  // in the colour every screen gives that state (src/lib/match-state-tone.ts).
  const liveState = live && shown ? matchStateOf({ onHold: live.onHold, finishText: live.finishText, phase: live.phase, timeUp: shown.timeUp }) : null;

  let chip: { text: string; tone: StateTone } | null = null;
  if (notConnected) chip = { text: MATCH_STATE_WORDS.notConnected, tone: MATCH_STATE_TONE.notConnected };
  // "Result to be confirmed" is cut to "To confirm": it has to fit a tile
  // one of twelve.
  else if (liveState && label) chip = { text: liveState === "toConfirm" ? "To confirm" : label, tone: MATCH_STATE_TONE[liveState] };
  else if (main.kind === "finished") chip = { text: "Just finished", tone: "good" };
  else if (main.kind === "next" && !call) chip = { text: "Next, get ready", tone: "neutral" };
  else if (main.kind === "held") chip = { text: "Waiting", tone: "warn" };

  // The small lines underneath: the pairs to come, then why one waits. On a
  // small tile the names are shortened ("K. Embergate") to fit one line; on
  // a roomy one they are whole and may take two lines. While a fighter is
  // being called they are left out, so the call has the room.
  const small: ReactNode[] = call
    ? []
    : tile.lines.map((line) => {
        const whole = `${line.match.red.name} against ${line.match.blue.name}`;
        return (
          <p key={line.match.id} className={`ov-u-line ${wrap ? "line-clamp-2" : "truncate"}`} title={`${line.label}: ${whole}`}>
            <span className="font-bold text-soft">{line.label}: </span>
            {wrap ? whole : `${shortName(line.match.red.name)}, ${shortName(line.match.blue.name)}`}
          </p>
        );
      });
  if (tile.held) {
    small.push(
      <p key="held" className="ov-u-line truncate text-warn" title={tile.held}>
        {heldShort(tile.held)}
      </p>,
    );
  }
  if (small.length === 0 && main.kind !== "held" && !call) {
    const toCome = stillToComeLine(tile.toCome);
    small.push(
      <p key="none" className={`ov-u-line ${wrap ? "line-clamp-2" : "truncate"} ${toCome ? "text-soft" : "text-faint"}`} title={toCome ?? undefined}>
        {toCome ?? "No more matches waiting"}
      </p>,
    );
  }

  return (
    <section
      className="ov-tile ov-u-radius min-h-0 min-w-0 overflow-hidden border border-line bg-panel shadow-[var(--shadow-card)]"
      style={{ ...lookStyle(look), borderRadius: px(18), borderColor: live && !notConnected ? "var(--color-line)" : undefined }}
      aria-label={`Ring ${tile.number}`}
      data-ov-tile={tile.number}
      data-ov-main={main.kind}
    >
      <div className="ov-tile-in">
        <div className="ov-u-gap flex shrink-0 items-center">
          <p className="ov-u-ring shrink-0 font-black leading-none">Ring {tile.number}</p>
          {ownLogo && (
            <span className="flex shrink-0" style={{ height: "calc(30 * var(--u))" }}>
              <Logo src={ownLogo} className="h-full max-w-[20cqw]" />
            </span>
          )}
          {wrap ? (
            <span className="min-w-0 flex-1" />
          ) : (
            <p className="ov-u-small line-clamp-2 min-w-0 flex-1 leading-[1.05] text-soft" title={divisionAndStage(match.division, match.stage)}>
              {divisionAndStage(match.division, match.stage)}
            </p>
          )}
          {live && shown && !notConnected && (
            <p className={`ov-u-clock digits shrink-0 font-black leading-none ${shown.timeUp ? "text-accent" : live.clock.running ? "" : "text-soft"}`}>{formatClock(shown.ms)}</p>
          )}
        </div>
        {/* A roomy tile (a few rings on the screen) gives the division and stage a line of their own, up to two, so
            "Bronze match" is never cut off. */}
        {wrap && (
          <p className="ov-u-small line-clamp-2 shrink-0 break-words leading-[1.1] text-soft" title={divisionAndStage(match.division, match.stage)} data-ov-stage>
            {divisionAndStage(match.division, match.stage)}
          </p>
        )}
        {call ? (
          // The call takes the chip's place: who is called, and the time
          // left, which never wraps.
          <p
            className={`ov-u-line flex w-full min-w-0 shrink-0 items-center rounded-full font-black leading-none ${STATE_TONE_CLASSES[MATCH_STATE_TONE.finalCall].band}`}
            style={{ padding: "0.12em 0.6em", gap: "0.5em" }}
            data-ov-call
          >
            <span className="min-w-0 flex-1 truncate" title={finalCallText(call.name, tile.number)}>
              {/* The called fighter is ringed just below and named in the bar, so the chip keeps room for the countdown. */}
              Final call
            </span>
            {call.endsAt !== null && (
              <span className="digits shrink-0">{call.endsAt > serverNow ? formatClock(call.endsAt - serverNow + 999) : "Time is up"}</span>
            )}
          </p>
        ) : (
          chip && <Chip tone={chip.tone}>{chip.text}</Chip>
        )}

        <div className="flex min-h-0 flex-1 flex-col justify-center-safe" style={{ gap: "calc(6 * var(--u))" }}>
          {main.kind === "live" && (
            <>
              <FighterRow corner="red" fighter={main.match.red} clubs={clubs} wrap={wrap} score={notConnected ? null : main.match.score.red} />
              <FighterRow corner="blue" fighter={main.match.blue} clubs={clubs} wrap={wrap} score={notConnected ? null : main.match.score.blue} />
            </>
          )}
          {main.kind === "finished" && (
            <>
              <FighterRow corner="red" fighter={main.result.red} clubs={clubs} wrap={wrap} score={main.result.score.red} won={main.result.winner === "red"} lost={main.result.winner === "blue" || main.result.winner === "doubleLoss"} />
              <FighterRow corner="blue" fighter={main.result.blue} clubs={clubs} wrap={wrap} score={main.result.score.blue} won={main.result.winner === "blue"} lost={main.result.winner === "red" || main.result.winner === "doubleLoss"} />
            </>
          )}
          {(main.kind === "next" || main.kind === "held") && (
            <>
              <FighterRow corner="red" fighter={main.match.red} clubs={clubs} wrap={wrap} called={call?.side === "red"} quiet={main.kind === "held"} />
              <FighterRow corner="blue" fighter={main.match.blue} clubs={clubs} wrap={wrap} called={call?.side === "blue"} quiet={main.kind === "held"} />
            </>
          )}
          {main.kind === "held" && main.match.waitingFor && (
            <p className="ov-u-line truncate font-bold text-warn" title={main.match.waitingFor}>
              {heldShort(main.match.waitingFor)}
            </p>
          )}
          {main.kind === "finished" && <p className="ov-u-line truncate text-soft">{howItEnded(main.result.reason)}</p>}
        </div>

        {small.length > 0 && (
          <div className="shrink-0 border-t border-line" style={{ paddingTop: "calc(4 * var(--u))" }}>
            {/* Whole pairs take two lines each, so a roomy tile shows two of them and keeps room for the names above. */}
            {small.slice(0, wrap ? Math.min(lines, 2) : lines)}
          </div>
        )}
      </div>
    </section>
  );
}

function Chip({ tone, children }: { tone: StateTone; children: string }) {
  const look = tone === "good" ? "bg-[var(--color-good-soft)] text-good" : STATE_TONE_CLASSES[tone].band;
  return (
    <p className={`ov-u-small w-fit max-w-full shrink-0 truncate rounded-full font-black uppercase leading-none tracking-label ${look}`} style={{ padding: "0.12em 0.6em" }} title={children}>
      {children}
    </p>
  );
}

// One fighter on a tile: a bar in their corner's colour, the name, the club
// small, and the score in a block of the corner's colour.
function FighterRow({
  corner,
  fighter,
  score,
  won,
  lost,
  called,
  quiet,
  clubs = true,
  wrap = false,
}: {
  corner: "red" | "blue";
  fighter: PublicFighter;
  // Whether the tile has room for the club under the name.
  clubs?: boolean;
  // Whether a long name may take two lines rather than be cut short.
  wrap?: boolean;
  score?: number | null;
  won?: boolean;
  lost?: boolean;
  called?: boolean;
  quiet?: boolean;
}) {
  return (
    <div className={`ov-u-gap flex min-h-0 min-w-0 items-center ${lost ? "opacity-50" : ""} ${quiet ? "opacity-75" : ""} ${called ? "ov-called" : ""}`} style={{ borderRadius: "calc(8 * var(--u))" }}>
      <span className={`ov-u-bar shrink-0 self-stretch ${corner === "red" ? "dot-red" : "dot-blue"}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-baseline" style={{ gap: "0.3em" }}>
          <span className={`ov-u-name min-w-0 leading-[1.15] ${wrap ? "line-clamp-2 break-words" : "truncate"} ${won ? "font-black" : "font-bold"}`} title={fighter.name}>
            {fighter.name}
          </span>
          {won && (
            <span className="ov-u-small shrink-0 text-accent" aria-label="Winner">
              {"◀"}
            </span>
          )}
        </p>
        {clubs && fighter.club && (
          <p className="ov-u-small truncate leading-[1.2] text-soft" title={fighter.club}>
            {fighter.club}
          </p>
        )}
      </div>
      {score !== undefined && score !== null && (
        <p className={`ov-u-score digits shrink-0 text-center font-black leading-none ${corner === "red" ? "corner-red" : "corner-blue"}`} style={{ borderRadius: "calc(10 * var(--u))", padding: "0.08em 0.15em" }}>
          {score}
        </p>
      )}
    </div>
  );
}

// "Who goes where": the pair due next on every ring, so a fighter finds
// their name and where to be.
function Strip({ pairs }: { pairs: DueNext[] }) {
  return (
    <section className="shrink-0 border border-line bg-panel" style={{ borderRadius: px(18), padding: `${px(10)} ${px(18)}` }} aria-label="Who goes where" data-ov-strip>
      <p className="font-bold uppercase tracking-label text-soft" style={{ fontSize: px(29), lineHeight: px(34) }}>
        Who goes where next
      </p>
      <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.min(STRIP_PER_LINE, pairs.length)}, minmax(0, 1fr))`, columnGap: px(24) }}>
        {pairs.map((pair) => (
          <p key={pair.ringNumber} className="truncate" style={{ fontSize: px(30), lineHeight: px(44) }} title={`Ring ${pair.ringNumber}: ${pair.red.name}, ${pair.blue.name}`}>
            <span className="font-black text-accent">Ring {pair.ringNumber}</span>{" "}
            <span className="font-semibold">
              {pair.red.name}, {pair.blue.name}
            </span>
          </p>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Announcements and scorecards
// ---------------------------------------------------------------------------

function AnnouncementBar({ announcement, state, serverNow }: { announcement: Announcement; state: Looks; serverNow: number }) {
  const text = { fontSize: px(52), lineHeight: 1.1 };
  if (announcement.kind === "finalCall") {
    const left = announcement.endsAt === null ? null : Math.max(0, announcement.endsAt - serverNow);
    return (
      <div className="flex shrink-0 items-center justify-center bg-accent text-black" style={{ gap: px(48), padding: `${px(12)} ${px(32)}` }} role="status">
        <p className="min-w-0 text-center font-black" style={text}>
          {finalCallText(announcement.name, announcement.ringNumber)}
        </p>
        {left !== null && (
          <p className="digits shrink-0 font-black" style={text}>
            {formatClock(left + 999)}
          </p>
        )}
      </div>
    );
  }
  const { result } = announcement;
  const tone = result.reason === "forfeit" ? "bg-raised" : result.winner === "red" ? "corner-red" : result.winner === "blue" ? "corner-blue" : "bg-raised";
  return (
    <div className={`flex shrink-0 items-center justify-center ${tone}`} style={{ ...lookStyle(lookForDivision(state, result.divisionId)), padding: `${px(12)} ${px(32)}` }} role="status">
      <p className="min-w-0 text-center font-black" style={text}>
        Ring {announcement.ringNumber}: {resultLine(result)}
      </p>
    </div>
  );
}

// A match's result over the page for a few seconds: both fighters with
// their corner colours and scores, the winner, how it ended, and the
// division and stage.
function Scorecard({ result, state }: { result: PublicResult; state: Looks }) {
  const look = lookForDivision(state, result.divisionId);
  const side = (corner: "red" | "blue") => {
    const fighter = result[corner];
    const decided = result.winner === "red" || result.winner === "blue";
    const won = result.winner === corner;
    return (
      <div className={`flex min-w-0 items-center bg-raised ${decided && won ? "border-good" : "border-line"}`} style={{ gap: px(28), borderRadius: px(20), padding: px(28), borderWidth: decided && won ? px(6) : 1 }}>
        <span className={`shrink-0 self-stretch ${corner === "red" ? "dot-red" : "dot-blue"}`} style={{ width: px(14), borderRadius: px(8) }} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-bold uppercase tracking-label text-soft" style={{ fontSize: px(30) }}>
            {look[corner].name}
            {won ? ", winner" : ""}
          </p>
          <p className="line-clamp-2 break-words font-black" style={{ fontSize: px(72), lineHeight: 1.1 }} title={fighter.name}>
            {fighter.name}
          </p>
          {fighter.club && (
            <p className="truncate text-soft" style={{ fontSize: px(34) }} title={fighter.club}>
              {fighter.club}
            </p>
          )}
        </div>
        <p className={`digits shrink-0 text-center font-black leading-none ${corner === "red" ? "corner-red" : "corner-blue"}`} style={{ fontSize: px(170), minWidth: "1.4em", borderRadius: px(24), padding: "0.08em 0.12em" }}>
          {result.score[corner]}
        </p>
      </div>
    );
  };
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center bg-black/70" style={{ padding: `${px(40)} ${px(80)}` }} role="status" data-ov-scorecard>
      <div
        className="winner-in flex max-h-full w-full flex-col border border-line bg-panel shadow-[var(--shadow-card)]"
        style={{ ...lookStyle(look), maxWidth: px(1600), gap: px(24), borderRadius: px(32), padding: px(40), borderTop: `${px(8)} solid var(--color-accent)` }}
      >
        <div className="flex flex-wrap items-baseline justify-between" style={{ columnGap: px(40) }}>
          <p className="truncate font-black" style={{ fontSize: px(52) }} title={`Ring ${result.ringNumber} ${divisionAndStage(result.division, result.stage)}`}>
            <span className="text-accent">Ring {result.ringNumber}</span> {divisionAndStage(result.division, result.stage)}
          </p>
          <p className="font-bold text-soft" style={{ fontSize: px(40) }}>
            {howItEnded(result.reason)}
          </p>
        </div>
        <div className="grid min-h-0" style={{ gap: px(20) }}>
          {side("red")}
          {side("blue")}
        </div>
        <p className="text-center font-black" style={{ fontSize: px(48), lineHeight: 1.15 }}>
          {result.text}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pools and brackets
// ---------------------------------------------------------------------------

function PageTitle({ division, what, part, children }: { division: string; what: string; part: string | null; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-baseline" style={{ gap: px(24), height: px(48) }}>
      <p className="min-w-0 flex-1 truncate font-black leading-none" style={{ fontSize: px(44) }} title={`${division} ${what}${part ? `, ${part}` : ""}`}>
        <span className="text-accent">{division}</span> <span className="text-soft">{what}</span>
        {part && <span className="text-soft">, {part}</span>}
      </p>
      {children}
    </div>
  );
}

// Some of a division's pools, each a card with its progress and table, in
// columns (see packPools in src/lib/overview.ts). Each card is as tall as
// its rows, so no card stands half empty; names are 34 pixels high on a
// 1080p TV and clubs and headings the TV's caption size.
function PoolsPage({ page }: { page: Extract<OverviewPage, { kind: "pools" }> }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ gap: px(12) }}>
      <PageTitle division={page.division} what={page.final ? "final pool" : page.part ? `pools ${page.part}` : "pools"} part={null} />
      <div className="flex min-h-0 flex-1" style={{ gap: px(16) }}>
        {page.stacks.map((stack) => (
          <PoolStack key={stack.map((pool) => pool.number).join("-")}>
            {stack.map((pool) => (
              <PoolCardView key={pool.number} pool={pool} columns={page.columns} clubs={page.clubs} squeeze={page.squeeze} />
            ))}
          </PoolStack>
        ))}
      </div>
    </div>
  );
}

// A column of pool cards. The page is planned for the whole screen, so
// when an announcement bar takes the bottom of it the column is drawn a
// little smaller until the bar goes, rather than losing its last rows.
function PoolStack({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const outer = box.current;
    const content = inner.current;
    if (!outer || !content || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      const needed = content.scrollHeight;
      const room = outer.clientHeight;
      setScale(needed > room + 1 && needed > 0 ? Math.max(0.8, room / needed) : 1);
    };
    const watch = new ResizeObserver(fit);
    watch.observe(outer);
    watch.observe(content);
    fit();
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="min-h-0 min-w-0 flex-1 overflow-hidden">
      <div ref={inner} className="flex h-full origin-top-left flex-col" style={{ gap: px(16), transform: scale < 1 ? `scale(${scale})` : undefined, width: scale < 1 ? `${100 / scale}%` : undefined }}>
        {children}
      </div>
    </div>
  );
}

function PoolCardView({ pool, columns, clubs, squeeze }: { pool: PoolCard; columns: { label: string; hint: string }[]; clubs: boolean; squeeze: boolean }) {
  const key = columns[0] ?? null;
  const fighting = new Set(pool.fighting);
  const advancing = new Set(pool.advancing ?? []);
  const withdrawn = new Set(pool.withdrawn);
  const started = pool.rows.some((row) => row.fought > 0);
  const share = pool.total > 0 ? Math.min(1, pool.done / pool.total) : 0;
  const num = "digits w-[2.2em] whitespace-nowrap pl-[0.5em] text-right";
  // The TV's caption size, as a share of the 34 pixel names.
  const small = { fontSize: "0.853em", lineHeight: 1.1 };
  // A pool too big for the page fills it, and its text shrinks to fit.
  const size = squeeze ? `min(calc(34 * var(--px)), calc(100cqh / (${Math.max(2, pool.rows.length)} * ${clubs ? 2.36 : 1.42} + 4.3)))` : "calc(34 * var(--px))";
  return (
    <section
      className={`min-w-0 overflow-hidden border border-line bg-panel shadow-[var(--shadow-card)] ${squeeze ? "ov-box min-h-0 flex-1" : "shrink-0"}`}
      style={{ borderRadius: px(18) }}
      aria-label={pool.name}
      data-ov-pool={pool.number}
    >
      <div className="flex h-full flex-col" style={{ padding: "0.45em 0.8em", fontSize: size }}>
        <div className="flex items-baseline justify-between" style={{ gap: "0.6em" }}>
          <p className="truncate font-black" style={{ fontSize: "1.25em", lineHeight: 1.15 }} title={`${pool.name}, ring ${pool.ringNumber}`}>
            {pool.name}
            <span className="font-semibold text-soft">, ring {pool.ringNumber}</span>
          </p>
          {pool.finished ? (
            <p className="shrink-0 rounded-full bg-[var(--color-good-soft)] font-bold text-good" style={{ ...small, padding: "0.1em 0.6em" }}>
              Pool finished
            </p>
          ) : (
            <p className="shrink-0 text-soft" style={small}>
              {poolProgress(pool)}
            </p>
          )}
        </div>
        <div className="overflow-hidden rounded-full bg-raised" style={{ height: "0.22em", marginTop: "0.35em" }} aria-hidden="true">
          <div className={`h-full rounded-full ${share >= 1 ? "bg-good" : "bg-info"}`} style={{ width: `${Math.round(share * 100)}%` }} />
        </div>
        <table className="w-full border-collapse text-left" style={{ marginTop: "0.35em" }}>
          <caption className="sr-only">{pool.name} table</caption>
          <thead>
            <tr className="text-soft" style={{ fontSize: "0.853em", lineHeight: 1.2 }}>
              <th scope="col" className="w-[2.1em] font-semibold">
                <span className="sr-only">Place</span>
              </th>
              <th scope="col" className="font-semibold">
                Name
              </th>
              <th scope="col" className="w-[2.6em] pl-[0.5em] text-right font-semibold" title="Wins">
                W
              </th>
              <th scope="col" className="w-[2.6em] pl-[0.5em] text-right font-semibold" title="Losses">
                L
              </th>
              {key && (
                <th scope="col" className="whitespace-nowrap pl-[0.8em] text-right font-semibold" title={key.hint}>
                  {key.label}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {pool.rows.map((row) => {
              const now = fighting.has(row.fighter.id);
              const goes = advancing.has(row.fighter.id);
              const out = withdrawn.has(row.fighter.id);
              return (
                <tr
                  key={row.fighter.id}
                  className={`border-t border-line ${now ? "bg-[var(--color-accent-soft)]" : ""}`}
                  data-fighting={now || undefined}
                  data-advancing={goes || undefined}
                  data-withdrawn={out || undefined}
                >
                  <td className={`digits font-black ${now ? "text-accent" : goes ? "text-good" : "text-soft"}`} style={{ padding: "0.12em 0.3em 0.12em 0.2em" }}>
                    {started ? `${row.rank}${row.tied ? "=" : ""}` : ""}
                  </td>
                  <td className="w-full max-w-0" style={{ padding: "0.12em 0" }}>
                    {/* The name gives way first, so a mark after it is never cut off. */}
                    <p className="flex min-w-0 items-baseline font-bold leading-[1.15]" style={{ gap: "0.3em" }}>
                      <span className={`min-w-0 truncate ${out ? "text-soft" : ""}`} title={row.fighter.name}>
                        {row.fighter.name}
                      </span>
                      {now && <span className="shrink-0 font-black text-accent">on now</span>}
                      {goes && <span className="shrink-0 font-black text-good">goes on</span>}
                      {out && <span className="shrink-0 font-black text-warn">withdrawn</span>}
                    </p>
                    {clubs && row.fighter.club && (
                      <p className="truncate text-soft" style={small} title={row.fighter.club}>
                        {row.fighter.club}
                      </p>
                    )}
                  </td>
                  <td className={num}>{row.wins}</td>
                  <td className={num}>{row.losses}</td>
                  {key && <td className="digits whitespace-nowrap pl-[0.8em] text-right font-semibold">{numberText(row.values[0])}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        {pool.finished && pool.levelAtCut && (
          <p className="mt-auto pt-[0.3em] text-warn" style={small}>
            People are level at the cut. The desk settles who goes on.
          </p>
        )}
      </div>
    </section>
  );
}

// A division's bracket, or one section of a big one, as a tree as large as
// the page allows.
function BracketPage({ page, look }: { page: Extract<OverviewPage, { kind: "bracket" }>; look: Look }) {
  // A part of a double elimination bracket names itself: "Open longsword
  // losers bracket, ring 2" rather than "Open longsword bracket, losers
  // bracket, ring 2".
  const own = page.part ? /^(winners bracket|losers bracket|grand final)(?:, (.*))?$/.exec(page.part) : null;
  const rounds = own?.[1] === "grand final" ? page.rounds.map((round) => (round.round === 0 ? { ...round, name: "If needed" } : round)) : page.rounds;
  const size = treeSize(rounds, page.bronze, page.window);
  const fit: CSSProperties = {
    // As large as fits, but never so large that a short section looks odd.
    fontSize: `min(calc(100cqh / ${size.height + 0.6}), calc(100cqw / ${size.width + 0.6}), calc(52 * var(--px)))`,
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ ...lookStyle(look), gap: px(12) }}>
      <PageTitle division={page.division} what={own ? own[1] : "bracket"} part={[own ? (own[2] ?? null) : page.part, page.window ? lowerFirst(page.window.label) : null].filter(Boolean).join(", ") || null}>
        {page.podium && page.podium.length > 0 && (
          <p className="max-w-[55%] shrink truncate font-bold" style={{ fontSize: px(30) }} data-ov-podium>
            <span className={page.final ? "text-good" : "text-warn"}>{page.final ? "Final placings: " : "Provisional placings: "}</span>
            {page.podium.map((placing) => `${placeText(placing)} ${placing.fighter.name}`).join(". ")}
          </p>
        )}
      </PageTitle>
      <section className="ov-box min-h-0 flex-1 overflow-hidden border border-line bg-panel" style={{ borderRadius: px(18), padding: px(20) }} aria-label={`${page.division} bracket`} data-ov-bracket>
        <div className="ov-box h-full w-full">
          <div className="flex h-full w-full items-center justify-center" style={fit}>
            <BracketTree rounds={rounds} bronze={page.bronze} window={page.window} />
          </div>
        </div>
      </section>
    </div>
  );
}
