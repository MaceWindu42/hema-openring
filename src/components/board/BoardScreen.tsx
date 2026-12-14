// What a ring's scoreboard draws, from the board state and the time. No
// fetching and no timers here: Board.tsx does that. Kept apart so a test
// can draw every state.
//
// Broadcast style for a TV across a hall: a band along the top with the
// logo, the division, the stage, the clock and the ring; two large panels
// in the corners' colours with the names and scores; a slim bar under them
// with the last action in plain words; and along the bottom, under each
// corner, who fights in that corner next ("On deck"). Sizes are the TV steps in
// docs/DESIGN.md (text-tv-*), so 1920 by 1080 and 1280 by 720 match.
import type { ReactNode } from "react";
import type { LinkStatus } from "@/lib/client/link-health";
import { lookOr, lookStyle, type Look } from "@/lib/look";
import { idleRingWords, nextInCorner, pairWhere, scoreboardOnDeck } from "@/lib/on-deck";
import { WINNER_VIEW_MS, type BoardMatch, type BoardState, type FighterInfo, type LastResult } from "@/lib/ring-types";
import { formatClock } from "@/lib/scoring/describe";
import { FullScreenButton } from "../FullScreenButton";
import { LogoOrMark, OpenRingMark } from "../OpenRingMark";
import { Icon, type IconName } from "../ui/icons";
import { MATCH_STATE_TONE, STATE_TONE_CLASSES, matchStateOf } from "@/lib/match-state-tone";

// How long the last action stays in the bar before it fades.
export const LAST_ACTION_MS = 6_000;

export function BoardScreen({
  board,
  serverNow,
  link,
  actionAgeMs,
}: {
  board: BoardState;
  serverNow: number;
  link: LinkStatus;
  // How long ago this screen first saw the last action.
  actionAgeMs: number;
}) {
  if (board.splashUntil !== null && serverNow < board.splashUntil) {
    return (
      <Frame>
        <div className="m-auto flex flex-col items-center text-center">
          <OpenRingMark className="h-[min(8vw,14vh)] w-[min(8vw,14vh)]" />
          <p className="digits mt-[3vh] pb-[0.08em] text-[min(18vw,32vh)] font-black leading-[1.15]">Ring {board.ringNumber}</p>
          <p className="mt-[3vh] text-tv-body text-soft">This screen is the scoreboard for ring {board.ringNumber}</p>
        </div>
      </Frame>
    );
  }

  const marks = <Marks link={link} scorekeeperConnected={board.scorekeeperConnected} />;

  // For a few seconds after a result is confirmed, show who won. It clears
  // by itself when the time is up, when the next match starts, or when the
  // organiser reopens the match (the result is then no longer the last one).
  const justFinished =
    board.lastResult !== null &&
    serverNow - board.lastResult.finishedAt < WINNER_VIEW_MS &&
    (board.current === null || !board.current.started);
  if (justFinished && board.lastResult) {
    return (
      <Frame marks={marks}>
        <TopBand board={board} rehearsal={board.lastResult.rehearsal === true} />
        <WinnerView last={board.lastResult} fallback={board.look} />
      </Frame>
    );
  }

  if (!board.current) {
    const idle = idleRingWords(board.toCome);
    const [icon, title, detail]: [IconName | null, string, string | null] = board.gearRound
      ? ["gear", "Gear check", "The first match starts once its fighters have had their gear checked."]
      : board.waitingFor
        ? ["wait", board.waitingFor, "The next match here starts when they are free."]
        : [null, idle.title, idle.detail];
    return (
      <Frame marks={marks}>
        <TopBand board={board} />
        <div className="m-auto flex max-w-[80vw] flex-col items-center gap-[2.5vh] text-center" data-board-idle>
          {icon ? (
            <span className={`grid h-[min(9vw,16vh)] w-[min(9vw,16vh)] place-items-center rounded-full ${board.gearRound ? "bg-info-soft text-info" : "bg-raised text-soft"}`}>
              <Icon name={icon} className="h-1/2 w-1/2" />
            </span>
          ) : (
            <LogoOrMark src={board.look?.logo} className="h-[min(10vw,18vh)] max-w-[30vw] rounded-tv" />
          )}
          <p className={`text-tv-title font-bold ${board.gearRound ? "text-info" : ""}`} {...(board.gearRound ? { "data-board-gear-round": true } : {})}>
            {title}
          </p>
          {detail && <p className="text-tv-body text-soft">{detail}</p>}
          {board.lastResult && <ResultLine last={board.lastResult} />}
        </div>
      </Frame>
    );
  }

  if (!board.current.started) return <GetReady board={board} match={board.current} serverNow={serverNow} marks={marks} />;

  return (
    <LiveMatch board={board} match={board.current} serverNow={serverNow} marks={marks} actionAgeMs={actionAgeMs} />
  );
}

// Before the first answer from the server: the ring, and that it is
// connecting, or that the ring does not exist.
export function ConnectingScreen({ ringNumber, missing }: { ringNumber: number; missing: boolean }) {
  return (
    <Frame>
      <div className="m-auto flex flex-col items-center gap-[2.5vh] p-[3vw] text-center" role="status">
        <OpenRingMark className="h-[min(8vw,14vh)] w-[min(8vw,14vh)]" />
        <p className="text-tv-title font-bold">Ring {ringNumber}</p>
        <p className="flex items-center gap-[1vw] text-tv-body text-soft">
          {missing ? (
            <>
              <Icon name="alert" className="h-[1em] w-[1em] text-warn" />
              This ring is not set up. Ask the organiser how many rings there are.
            </>
          ) : (
            "Connecting to the server"
          )}
        </p>
      </div>
    </Frame>
  );
}

function Frame({ children, marks }: { children: ReactNode; marks?: ReactNode }) {
  return (
    <div className="relative flex h-dvh flex-col gap-[1.4vh] overflow-hidden bg-ink p-[1.4vh]">
      <FullScreenButton />
      {children}
      {marks}
    </div>
  );
}

// Connection trouble, in a slim row along the bottom: a TV should not shout
// about it, but nobody should trust an old score either.
function Marks({ link, scorekeeperConnected }: { link: LinkStatus; scorekeeperConnected: boolean | null }) {
  const stale = link === "offline";
  const chips: { key: string; icon: IconName; text: string; tone: string }[] = [];
  if (stale) chips.push({ key: "offline", icon: "reconnecting", text: "Reconnecting", tone: "border-warn text-white" });
  if (link === "slow") chips.push({ key: "slow", icon: "reconnecting", text: "Slow connection", tone: "border-line text-soft" });
  if (!stale && scorekeeperConnected === false) {
    chips.push({ key: "scorekeeper", icon: "alert", text: "Scorekeeper not connected: score may be behind", tone: "border-warn text-white" });
  }
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-[1vw] pr-[10vw]" data-board-marks>
      {chips.map((chip) => (
        <p key={chip.key} className={`flex items-center gap-[0.6vw] rounded-full border-2 bg-panel/95 px-[1vw] py-[0.5vh] text-tv-caption font-semibold ${chip.tone}`} role="status">
          <Icon name={chip.icon} className="h-[1em] w-[1em] text-warn" />
          {chip.text}
        </p>
      ))}
    </div>
  );
}

// The band along the top: the logo (the division's, the event's, or the
// OpenRing mark), the division and the stage, something in the middle (the
// clock while a match is on) and the ring.
function TopBand({ board, match, middle, rehearsal }: { board: BoardState; match?: BoardMatch; middle?: ReactNode; rehearsal?: boolean }) {
  const logo = (match ?? board.current)?.look.logo ?? board.look?.logo ?? null;
  const division = match ?? board.current;
  // The rehearsal's practice match (or its result just confirmed) is
  // marked, so nobody in the hall takes it for a real one.
  const practice = rehearsal ?? division?.rehearsal === true;
  return (
    <header className="grid min-h-[9vh] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-[2vw] rounded-tv border border-line bg-panel px-[1.4vw] py-[1vh] shadow-card">
      <div className="flex min-w-0 items-center gap-[1vw]">
        <LogoOrMark src={logo} className="h-[min(4.2vw,7.5vh)] max-w-[12vw] rounded-[0.5vw]" />
        <div className="min-w-0">
          {practice && (
            <p className="mb-[0.4vh] inline-flex rounded-full border border-info bg-info-soft px-[1vw] text-tv-caption font-bold" data-board-rehearsal>
              Rehearsal: not a real match
            </p>
          )}
          <p className="truncate text-tv-body font-bold" title={division ? division.division : board.tournamentName}>
            {division ? division.division : board.tournamentName}
          </p>
          {/* The stage, when the match has one. A match added by hand has
              none, and the line is left out rather than filled with the
              event's name, so the line always means the same thing. */}
          {(division ? division.stage : "Scoreboard") && (
            <p className="truncate text-tv-caption text-soft" title={(division ? division.stage : "Scoreboard") ?? undefined}>
              {division ? division.stage : "Scoreboard"}
            </p>
          )}
        </div>
      </div>
      <div className="flex justify-center">{middle}</div>
      <div className="flex justify-end">
        <p className="digits rounded-full bg-raised px-[1.4vw] py-[0.6vh] text-tv-body font-bold">Ring {board.ringNumber}</p>
      </div>
    </header>
  );
}

function ResultLine({ last }: { last: LastResult }) {
  return (
    <p className="text-tv-body">
      <span className="text-soft">{last.rehearsal ? "Last match (rehearsal, not a real result): " : "Last match: "}</span>
      {last.text}, <span className="digits">{last.score.red} to {last.score.blue}</span>
    </p>
  );
}

// ---------------------------------------------------------------------------
// Get ready: the next pair, a final call and who is on deck
// ---------------------------------------------------------------------------

function GetReady({ board, match, serverNow, marks }: { board: BoardState; match: BoardMatch; serverNow: number; marks: ReactNode }) {
  const call = match.call;
  const callLeft = call && call.endsAt !== null ? Math.max(0, call.endsAt - serverNow) : null;
  return (
    <Frame marks={marks}>
      <TopBand
        board={board}
        match={match}
        middle={
          <p
            className={`flex items-center gap-[0.8vw] rounded-full px-[1.6vw] py-[0.6vh] text-tv-body font-bold ${
              STATE_TONE_CLASSES[match.gearCheck ? MATCH_STATE_TONE.gearCheck : "accent"].band
            }`}
          >
            <Icon name={match.gearCheck ? "gear" : "timer"} className="h-[1em] w-[1em]" />
            {match.gearCheck ? "Up next: gear check" : "Get ready"}
          </p>
        }
      />
      <div className="grid min-h-0 flex-[3] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-[1.4vw]" style={lookStyle(match.look)}>
        <NextFighter side="red" corner={match.look.red.name} fighter={match.red} />
        <p className="self-center text-tv-body font-bold text-soft">against</p>
        <NextFighter side="blue" corner={match.look.blue.name} fighter={match.blue} />
      </div>
      {call && (
        <div className="flex items-center justify-between gap-[2vw] rounded-tv bg-accent px-[2vw] py-[1.4vh] text-on-accent" role="status" data-final-call>
          <p className="flex min-w-0 items-center gap-[1vw] text-tv-name font-black">
            <Icon name="call" className="h-[1em] w-[1em]" />
            <span className="min-w-0 break-words">
              Final call: {call.name} to ring {board.ringNumber}
            </span>
          </p>
          {callLeft !== null && (
            <p className="digits shrink-0 text-tv-clock font-black">{callLeft > 0 ? formatClock(callLeft + 999) : "Time is up"}</p>
          )}
        </div>
      )}
      {!call && board.waitingFor && <p className="text-center text-tv-body text-soft">An earlier match is on hold. {board.waitingFor}.</p>}
      {/* What else is worth knowing while the fighters get ready: the last
          result here and who is on deck, large enough to read across the
          hall, in the room the corner blocks no longer need. */}
      {(board.lastResult || board.onDeck) && (
        <div className={`grid min-h-0 flex-1 gap-[1.4vw] ${board.lastResult && board.onDeck ? "grid-cols-2" : "grid-cols-1"}`} data-get-ready-info>
          {board.lastResult && (
            <InfoPanel label={board.lastResult.rehearsal ? "Last match (rehearsal)" : "Last match"}>
              {board.lastResult.text},{" "}
              <span className="digits">
                {board.lastResult.score.red} to {board.lastResult.score.blue}
              </span>
            </InfoPanel>
          )}
          {board.onDeck && <OnDeckPanel onDeck={board.onDeck} currentDivision={match.division} />}
        </div>
      )}
    </Frame>
  );
}

function InfoPanel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex min-h-0 min-w-0 flex-col justify-center gap-[0.6vh] rounded-tv border border-line bg-panel px-[2vw] py-[1.2vh]">
      <p className="text-tv-caption font-semibold text-soft">{label}</p>
      <p className="break-words text-tv-body font-semibold">{children}</p>
    </section>
  );
}

// The pair on deck while the fighters get ready, one line per corner with
// the corner's colour, so it reads the same way as the lines under the
// corners during a match.
function OnDeckPanel({ onDeck, currentDivision }: { onDeck: NonNullable<BoardState["onDeck"]>; currentDivision: string }) {
  const where = pairWhere(onDeck, currentDivision);
  return (
    <section className="flex min-h-0 min-w-0 flex-col justify-center gap-[0.8vh] rounded-tv border border-line bg-panel px-[2vw] py-[1.2vh]" style={lookStyle(onDeck.look)} data-on-deck-panel>
      <p className="text-tv-caption font-semibold text-soft">On deck{where ? `: ${where}` : ""}</p>
      {(["red", "blue"] as const).map((side) => (
        <p key={side} className="flex min-w-0 items-center gap-[0.8vw] text-tv-body font-semibold" data-on-deck-side={side}>
          <CornerChip side={side} corner={onDeck.look[side].name} />
          <span className="min-w-0 break-words" data-on-deck-name>
            {onDeck[side].name}
          </span>
          {onDeck[side].club && <ClubIfRoom club={onDeck[side].club} endAligned={false} />}
        </p>
      ))}
    </section>
  );
}

// A club after a name on one line: shortened with an ellipsis when it is
// long, and left out when there is no room for a useful part of it (it
// drops to a second line that is hidden), rather than shown as a letter
// or two. The name before it is never shortened.
// "endAligned": the line is set to the right, as under the second corner.
// The club then follows the name as on the left, and takes only the room
// it needs, giving way first when there is not enough.
function ClubIfRoom({ club, endAligned }: { club: string; endAligned: boolean }) {
  return (
    <span className={`flex h-[1.25em] min-w-0 flex-wrap self-center overflow-hidden text-left text-tv-caption font-normal leading-[1.25] text-soft ${endAligned ? "flex-1 max-w-fit" : "flex-1"}`} data-club>
      <span className="h-full w-0" />
      <span className="min-w-[10vw] flex-1 truncate">{club}</span>
    </span>
  );
}

// The largest of the TV sizes at which a name fits in a box without a word
// broken in the middle and in at most "lines" lines. "width" is the box's
// width as a share of the screen's (vw); each size is given with its
// height in vw, and a letter is taken as about 0.62 of that (Inter, bold).
export function fittingSize<T extends string>(name: string, width: number, lines: number, sizes: readonly (readonly [T, number])[]): T {
  const words = name.trim().split(/\s+|(?<=-)/).filter(Boolean);
  for (const [size, vw] of sizes) {
    const perLine = Math.floor(width / (vw * 0.62));
    if (words.some((word) => word.length > perLine)) continue;
    let used = 1;
    let line = 0;
    for (const word of words) {
      const add = line === 0 ? word.length : line + 1 + word.length;
      if (add <= perLine) line = add;
      else {
        used += 1;
        line = word.length;
      }
    }
    if (used <= lines) return size;
  }
  return sizes[sizes.length - 1][0];
}

// A corner's name on its colour, small: which end of the ring a name
// belongs to. The colour comes from the look set on a parent (lookStyle).
function CornerChip({ side, corner }: { side: "red" | "blue"; corner: string }) {
  return (
    <span className={`shrink-0 rounded-full px-[0.9vw] py-[0.2vh] text-tv-caption font-bold uppercase leading-tight tracking-label ${side === "red" ? "corner-red" : "corner-blue"}`} data-corner-chip>
      {corner}
    </span>
  );
}

function NextFighter({ side, corner, fighter }: { side: "red" | "blue"; corner: string; fighter: FighterInfo }) {
  return (
    <section className={`flex min-w-0 flex-col items-center justify-center gap-[1.2vh] rounded-tv p-[2vw] text-center ${side === "red" ? "corner-red" : "corner-blue"}`} data-corner={side}>
      <p className="text-tv-caption font-bold uppercase tracking-label">{corner}</p>
      <p className={`max-w-full break-words font-bold ${fittingSize(fighter.name, 38, 2, [["text-tv-title", 5], ["text-tv-name", 3.5]] as const)}`}>{fighter.name}</p>
      <p className="max-w-full break-words text-tv-body">{fighter.club}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// The match under way
// ---------------------------------------------------------------------------

function LiveMatch({
  board,
  match,
  serverNow,
  marks,
  actionAgeMs,
}: {
  board: BoardState;
  match: BoardMatch;
  serverNow: number;
  marks: ReactNode;
  actionAgeMs: number;
}) {
  let reading = match.clock.elapsedMs;
  if (match.clock.running && match.clock.anchorAt !== null) reading += Math.max(0, serverNow - match.clock.anchorAt);
  if (match.timeLimitMs !== null) reading = Math.min(reading, match.timeLimitMs);
  const shown = match.timeLimitMs === null ? Math.max(0, reading - (match.suddenDeathFromMs ?? 0)) : match.timeLimitMs - reading;
  const timeUp = match.timeLimitMs !== null && reading >= match.timeLimitMs;
  const suddenDeath = match.phase === "suddenDeath" && !match.finishText && !match.onHold;
  // The state the clock's words are coloured by. A result waiting to be
  // confirmed is shown in the bar below, not by the clock.
  const stateKey = matchStateOf({ onHold: match.onHold, phase: match.phase, timeUp });

  const [clockIcon, clockLabel]: [IconName, string] = match.onHold
    ? ["medical", "Medical hold"]
    : match.phase === "overtime"
      ? ["timer", "Overtime"]
      : match.phase === "suddenDeath"
        ? ["suddenDeath", "Sudden death"]
        : timeUp
          ? ["timer", "Time is up"]
          : match.clock.running
            ? ["start", "Clock running"]
            : ["stop", "Clock stopped"];

  const clock = (
    <div className="flex flex-col items-center" data-board-clock>
      <p className={`digits text-tv-clock font-black ${stateKey === "medicalHold" || stateKey === "timeUp" ? STATE_TONE_CLASSES[MATCH_STATE_TONE[stateKey]].text : ""}`}>
        {formatClock(shown)}
      </p>
      <div className="mt-[0.4vh] flex items-center gap-[0.8vw]">
        <p className={`flex items-center gap-[0.5vw] text-tv-caption font-semibold ${stateKey ? STATE_TONE_CLASSES[MATCH_STATE_TONE[stateKey]].text : "text-soft"}`}>
          <Icon name={clockIcon} className="h-[0.9em] w-[0.9em]" />
          {clockLabel}
        </p>
        <p className="flex items-center gap-[0.5vw] rounded-full bg-raised px-[0.8vw] text-tv-caption text-soft" data-board-doubles>
          <Icon name="double" className="h-[0.9em] w-[0.9em]" />
          Doubles <span className="digits font-bold text-white">{match.doubles}</span>
        </p>
      </div>
    </div>
  );

  return (
    <Frame marks={marks}>
      <TopBand board={board} match={match} middle={clock} />
      {suddenDeath && (
        <p
          className={`flex items-center justify-center gap-[1.2vw] rounded-tv px-[2vw] py-[0.8vh] ${STATE_TONE_CLASSES[MATCH_STATE_TONE.suddenDeath].band}`}
          data-sudden-death
        >
          <Icon name="suddenDeath" className="h-[min(3vw,5.4vh)] w-[min(3vw,5.4vh)]" />
          <span className="text-tv-name font-black">Sudden death</span>
          <span className="text-tv-body font-bold">The first clean hit wins</span>
        </p>
      )}
      <ScorePanels match={match} compact={suddenDeath} />
      <OnDeckRow board={board} match={match} />
      <ActionBar match={match} serverNow={serverNow} actionAgeMs={actionAgeMs} />
    </Frame>
  );
}

// Just under the panels, under each corner: who fights in that corner in
// the next match, in that corner's colour, so each end of the ring can see
// who to get ready. (Not along the very bottom: the full screen button
// shows in the bottom right corner for a few seconds and would cover the
// right-hand name.) The colours and corner names are the next match's own (its
// division may look different). With no pair on deck, one line in the
// middle says why: the next match is waiting for a fighter on another
// ring, matches still to come, or no more matches.
function OnDeckRow({ board, match }: { board: BoardState; match: BoardMatch }) {
  const onDeck = board.onDeck;
  if (!onDeck) {
    return (
      <p className="truncate px-[16vw] text-center text-tv-caption text-soft" data-on-deck>
        {scoreboardOnDeck(board, match.division)}
      </p>
    );
  }
  return (
    <div className="grid shrink-0 grid-cols-2 gap-[1.4vh]" style={lookStyle(onDeck.look)} data-on-deck>
      {(["red", "blue"] as const).map((side) => {
        const next = nextInCorner(onDeck, side);
        if (!next) return null;
        return (
          // The second corner's line is set to the right, with its chip at
          // the right end, but still reads name first, then club.
          <p
            key={side}
            className={`flex min-w-0 items-center gap-[0.8vw] rounded-tv border border-line bg-panel px-[1vw] py-[0.6vh] text-tv-body ${side === "blue" ? "justify-end text-right" : ""}`}
            data-on-deck-side={side}
          >
            {side === "red" && <CornerChip side={side} corner={onDeck.look[side].name} />}
            <span className="min-w-0 break-words">
              <span className="text-soft">On deck: </span>
              <span className="font-bold" data-on-deck-name>
                {next.name}
              </span>
            </span>
            {next.club && <ClubIfRoom club={next.club} endAligned={side === "blue"} />}
            {side === "blue" && <CornerChip side={side} corner={onDeck.look[side].name} />}
          </p>
        );
      })}
    </div>
  );
}

// The two corners side by side, coloured by the division's look.
export function ScorePanels({ match, compact = false }: { match: BoardMatch; compact?: boolean }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 gap-[1.4vh]" style={lookStyle(match.look)} data-score-panels>
      <ScorePanel side="red" corner={match.look.red.name} fighter={match.red} score={match.score.red} penalties={match.penalties.red} compact={compact} />
      <ScorePanel side="blue" corner={match.look.blue.name} fighter={match.blue} score={match.score.blue} penalties={match.penalties.blue} compact={compact} />
    </div>
  );
}

function ScorePanel({
  side,
  corner,
  fighter,
  score,
  penalties,
  compact,
}: {
  side: "red" | "blue";
  corner: string;
  fighter: FighterInfo;
  score: number;
  penalties: { calls: number; lastLabel: string | null };
  // Smaller digits, to leave room for the sudden death band.
  compact: boolean;
}) {
  return (
    <section
      className={`relative flex min-h-0 min-w-0 flex-col items-center overflow-hidden rounded-tv px-[1.6vw] pb-[1.2vh] pt-[1.6vh] text-center ${side === "red" ? "corner-red" : "corner-blue"}`}
      data-corner={side}
    >
      <p className="shrink-0 text-tv-caption font-bold uppercase tracking-label">{corner}</p>
      <p className={`line-clamp-2 max-w-full shrink-0 break-words font-bold ${fittingSize(fighter.name, 45, 2, [["text-tv-name", 3.5], ["text-tv-body", 2.1]] as const)}`} title={fighter.name}>
        {fighter.name}
      </p>
      <p className="max-w-full shrink-0 truncate text-tv-body" data-club>{fighter.club || " "}</p>
      {/* The score fills what is left of the panel. A long name on two
          lines, or the sudden death band, can leave less than the score's
          usual size: it is then drawn smaller (118% of the room's height,
          which its digits, about 0.73 of that, fit in) rather than cut off. */}
      <div className="grid min-h-0 w-full flex-1 place-items-center [container-type:size]">
        <p
          className={`digits font-black ${compact ? "text-tv-score-compact" : "text-tv-score"}`}
          style={{ fontSize: `min(var(--text-tv-score${compact ? "-compact" : ""}), 118cqh)` }}
          data-score
        >
          {score}
        </p>
      </div>
      <div className="flex min-h-[min(2.6vw,4.6vh)] shrink-0 items-center justify-center">
        {penalties.calls > 0 && (
          <p className="flex items-center gap-[0.6vw] rounded-full bg-ink/85 px-[1vw] py-[0.3vh] text-tv-caption font-semibold text-white" data-penalties>
            <Icon name="penalty" className="h-[0.9em] w-[0.9em] text-danger" />
            <span>
              {penalties.calls === 1 ? "1 penalty" : `${penalties.calls} penalties`}
              {penalties.lastLabel && <span className="text-soft">, last: {penalties.lastLabel}</span>}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}

// The slim bar under the panels. A medical hold, a result waiting to be
// confirmed and a clock adjustment stay while they last. The last action
// shows brightly for a few seconds, then stays in grey until the next one.
function ActionBar({ match, serverNow, actionAgeMs }: { match: BoardMatch; serverNow: number; actionAgeMs: number }) {
  const clockNotice = match.clockNotice && serverNow < match.clockNotice.until ? match.clockNotice.text : null;
  const action = match.lastAction?.text ?? match.lastExchange;
  let look = "border-line bg-panel text-white";
  let icon: IconName | null = null;
  let label: string | null = null;
  let text: ReactNode = null;
  // After a few seconds the last action stays, in quieter words, so the bar
  // never stands empty between exchanges and the layout never jumps.
  let quiet = false;
  if (match.onHold) {
    look = `${STATE_TONE_CLASSES[MATCH_STATE_TONE.medicalHold].border} ${STATE_TONE_CLASSES[MATCH_STATE_TONE.medicalHold].band}`;
    icon = "medical";
    // How long the hold has lasted, so everyone in the hall can see it.
    text =
      match.holdSince != null ? (
        <>
          Medical hold: the match is paused. On hold for <span className="digits">{formatClock(Math.max(0, serverNow - match.holdSince))}</span>
        </>
      ) : (
        "Medical hold: the match is paused"
      );
  } else if (match.finishText) {
    look = `${STATE_TONE_CLASSES[MATCH_STATE_TONE.toConfirm].border} ${STATE_TONE_CLASSES[MATCH_STATE_TONE.toConfirm].band}`;
    icon = "done";
    label = "Result to be confirmed";
    text = match.finishText;
  } else if (clockNotice) {
    icon = "clock";
    text = clockNotice;
  } else if (action) {
    text = action;
    quiet = actionAgeMs >= LAST_ACTION_MS;
    if (quiet) {
      look = "border-line bg-panel text-soft";
      label = "Last action";
    }
  }
  return (
    <div
      className={`flex min-h-[min(4.6vw,8.2vh)] items-center justify-center gap-[1vw] rounded-tv border-2 px-[2vw] py-[0.8vh] text-center transition-colors duration-[1200ms] ${look}`}
      role="status"
      data-action-bar
      {...(quiet ? { "data-action-quiet": true } : {})}
    >
      {icon && <Icon name={icon} className="h-[min(2.4vw,4.2vh)] w-[min(2.4vw,4.2vh)]" />}
      {label && <span className="shrink-0 whitespace-nowrap text-tv-body font-bold">{label}:</span>}
      <span className="min-w-0 text-tv-body font-semibold">{text ?? " "}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The winner
// ---------------------------------------------------------------------------

// Who won, large and in their colour. A forfeit or a match stopped because
// a fighter could not continue is stated plainly instead, with no fanfare.
function WinnerView({ last, fallback }: { last: LastResult; fallback: Look | undefined }) {
  const score = `${last.score.red} to ${last.score.blue}`;
  const plain = last.reason === "forfeit" || last.reason === "couldNotContinue" || last.winner === "doubleLoss";
  if (plain) {
    return (
      <div className="winner-in m-auto flex max-w-[86vw] flex-col items-center gap-[3vh] text-center" data-winner="plain">
        <p className="text-tv-title font-bold">{last.text}</p>
        {last.reason !== "forfeit" && <p className="digits text-tv-name text-soft">Score: {score}</p>}
      </div>
    );
  }
  if (last.winner === "draw") {
    return (
      <div className="winner-in m-auto flex flex-col items-center gap-[2vh] text-center" data-winner="draw">
        <p className="text-tv-hero font-black">Draw</p>
        <p className="digits text-tv-title font-bold">{score}</p>
        <p className="text-tv-body text-soft">
          {last.red.name} and {last.blue.name}
        </p>
      </div>
    );
  }
  const side = last.winner === "red" ? "red" : "blue";
  const winner = side === "red" ? last.red : last.blue;
  const own = side === "red" ? last.score.red : last.score.blue;
  const other = side === "red" ? last.score.blue : last.score.red;
  const look = lookOr(last.look ?? fallback);
  return (
    <div
      className={`winner-in flex min-h-0 flex-1 flex-col items-center justify-center gap-[2.4vh] rounded-tv px-[4vw] text-center ${side === "red" ? "corner-red" : "corner-blue"}`}
      style={lookStyle(look)}
      data-winner={side}
    >
      <p className="flex items-center gap-[1vw] text-tv-name font-bold uppercase tracking-label">
        <Icon name="winner" className="h-[0.9em] w-[0.9em]" />
        Winner
      </p>
      <p className={`max-w-full break-words font-black ${fittingSize(winner.name, 88, 2, [["text-tv-hero", 9.5], ["text-tv-title", 5]] as const)}`} data-winner-name>
        {winner.name}
      </p>
      {winner.club && <p className="max-w-full break-words text-tv-body">{winner.club}</p>}
      <p className="digits text-tv-title font-black">
        {own} to {other}
      </p>
    </div>
  );
}
