"use client";

// The scoreboard for one ring, for a TV facing the fighters and the crowd.
// It only reads: it asks the server for the ring's state once a second (up
// to every 3 seconds while the server's storage is slow, as the server
// says) and draws it. If the server stops answering it says so, so nobody
// mistakes an old score for the current one.
import { useEffect, useState } from "react";
import { freshLink, linkAnswered, linkFailed, linkSent, linkStatus, offlineAfterMs, type LinkFacts } from "@/lib/client/link-health";
import { POLL_BOUNDS, POLL_HEADER, pollWaitMs } from "@/lib/poll-hint";
import { NO_MORE_MATCHES, pairText, scoreboardOnDeck } from "@/lib/on-deck";
import { divisionAndStage } from "@/lib/tournament/stage";
import { WINNER_VIEW_MS, type BoardMatch, type BoardState, type FighterInfo, type LastResult } from "@/lib/ring-types";
import { lookOr, lookStyle, type Look } from "@/lib/look";
import { formatClock } from "@/lib/scoring/describe";
import { FullScreenButton } from "../FullScreenButton";
import { Logo } from "../Logo";

// How long one request may wait for its answer.
const REQUEST_TIMEOUT_MS = 8000;

interface Live {
  board: BoardState;
  // The server's clock minus this screen's clock.
  offsetMs: number;
  receivedAt: number;
}

export function Board({ ringNumber }: { ringNumber: number }) {
  const [live, setLive] = useState<Live | null>(null);
  const [missing, setMissing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [link, setLink] = useState<LinkFacts>(() => freshLink(Date.now()));
  const [pollMs, setPollMs] = useState(POLL_BOUNDS.board.fastMs);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    // The next request is only planned when this one has finished, so
    // requests never pile up behind a slow server.
    const poll = async () => {
      const sentAt = Date.now();
      setLink((before) => linkSent(before, sentAt));
      const controller = new AbortController();
      const giveUp = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let waitMs: number = POLL_BOUNDS.board.fastMs;
      try {
        const response = await fetch(`/api/rings/${ringNumber}/board`, { cache: "no-store", signal: controller.signal });
        waitMs = pollWaitMs("board", response.headers.get(POLL_HEADER));
        if (response.status === 404) {
          if (!stopped) {
            setMissing(true);
            setLink((before) => linkAnswered(before, Date.now()));
          }
        } else if (response.ok) {
          const board = (await response.json()) as BoardState;
          const receivedAt = Date.now();
          if (!stopped) {
            setMissing(false);
            setLive({ board, offsetMs: board.serverNow - (sentAt + receivedAt) / 2, receivedAt });
            setLink((before) => linkAnswered(before, receivedAt));
          }
        } else if (!stopped) {
          setLink(linkFailed);
        }
      } catch {
        // No answer. The mark appears once that has lasted long enough.
        if (!stopped) setLink(linkFailed);
      } finally {
        clearTimeout(giveUp);
      }
      if (!stopped) {
        setPollMs(waitMs);
        timer = setTimeout(poll, waitMs);
      }
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [ringNumber]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);

  if (!live) {
    return (
      <Frame>
        <div className="m-auto text-center">
          <p className="text-[clamp(2rem,6vw,5rem)] font-bold">Ring {ringNumber}</p>
          <p className="mt-4 text-[clamp(1rem,2.5vw,2rem)] text-soft">
            {missing ? "This ring is not set up. Ask the organiser how many rings there are." : "Connecting to the server"}
          </p>
        </div>
      </Frame>
    );
  }

  const { board, offsetMs } = live;
  const serverNow = now + offsetMs;
  // "Reconnecting" only after several answers in a row are missing, not
  // after one slow one (see link-health.ts).
  const status = linkStatus(link, now, offlineAfterMs(pollMs, REQUEST_TIMEOUT_MS));
  const stale = status === "offline";

  if (board.splashUntil !== null && serverNow < board.splashUntil) {
    return (
      <Frame>
        <div className="m-auto text-center">
          <p className="text-[clamp(4rem,24vw,22rem)] font-black leading-none">Ring {board.ringNumber}</p>
          <p className="mt-4 text-[clamp(1rem,3vw,2.5rem)] text-soft">This screen is the scoreboard for ring {board.ringNumber}</p>
        </div>
      </Frame>
    );
  }

  const marks = (
    <div className="pointer-events-none fixed right-3 top-3 z-10 flex flex-col items-end gap-2">
      {stale && (
        <p className="rounded-full bg-warn px-4 py-1 text-[clamp(0.9rem,1.4vw,1.4rem)] font-bold text-black" role="status">
          Reconnecting
        </p>
      )}
      {status === "slow" && (
        <p className="rounded-full border-2 border-warn bg-black/60 px-4 py-1 text-[clamp(0.9rem,1.4vw,1.4rem)] font-bold text-white" role="status">
          Slow connection
        </p>
      )}
      {!stale && board.scorekeeperConnected === false && (
        <p className="rounded-full bg-warn px-4 py-1 text-[clamp(0.9rem,1.4vw,1.4rem)] font-bold text-black" role="status">
          Scorekeeper not connected: score may be behind
        </p>
      )}
    </div>
  );

  // For a few seconds after a result is confirmed, show who won. It clears
  // by itself when the time is up, when the next match starts, or when the
  // organiser reopens the match (the result is then no longer the last one).
  const justFinished =
    board.lastResult !== null &&
    serverNow - board.lastResult.finishedAt < WINNER_VIEW_MS &&
    (board.current === null || !board.current.started);
  if (justFinished && board.lastResult) {
    return (
      <Frame>
        {marks}
        <Banner board={board} />
        <WinnerView last={board.lastResult} fallback={board.look} />
      </Frame>
    );
  }

  if (!board.current) {
    return (
      <Frame>
        {marks}
        <Banner board={board} />
        <div className="m-auto p-6 text-center">
          {board.gearRound ? (
            <>
              <p className="text-[clamp(2rem,5vw,4.5rem)] font-bold text-accent" data-board-gear-round>
                Gear check
              </p>
              <p className="mt-[2vh] text-[clamp(1rem,2.2vw,2.2rem)] text-soft">The first match starts once its fighters have had their gear checked.</p>
            </>
          ) : board.waitingFor ? (
            <>
              <p className="text-[clamp(1.8rem,4.6vw,4.2rem)] font-bold">{board.waitingFor}</p>
              <p className="mt-[2vh] text-[clamp(1rem,2.2vw,2.2rem)] text-soft">The next match here starts when they are free.</p>
            </>
          ) : (
            <p className="text-[clamp(2rem,5vw,4.5rem)] font-bold">{NO_MORE_MATCHES}</p>
          )}
          {board.lastResult && <ResultLine board={board} />}
        </div>
      </Frame>
    );
  }

  if (!board.current.started) {
    const call = board.current.call;
    const callLeft = call && call.endsAt !== null ? Math.max(0, call.endsAt - serverNow) : null;
    return (
      <Frame>
        {marks}
        <Banner board={board} />
        <div className="flex flex-1 flex-col justify-center gap-[2vh] p-[2vw]">
          {board.lastResult && <ResultLine board={board} />}
          <p className="text-center text-[clamp(1.5rem,4vw,3.5rem)] font-bold text-accent">{board.current.gearCheck || board.gearRound ? "Up next: gear check" : "Up next"}</p>
          <div className="grid grid-cols-2 gap-[2vw]" style={lookStyle(board.current.look)}>
            <NextFighter side="red" corner={board.current.look.red.name} fighter={board.current.red} />
            <NextFighter side="blue" corner={board.current.look.blue.name} fighter={board.current.blue} />
          </div>
          {call && (
            <p className="rounded-[1.5vw] bg-accent px-[2vw] py-[1vh] text-center text-[clamp(1.3rem,min(4vw,7vh),4rem)] font-black text-black" role="status">
              Final call: {call.name} to ring {board.ringNumber}
              {callLeft !== null && <span className="digits"> {callLeft > 0 ? formatClock(callLeft + 999) : "Time is up"}</span>}
            </p>
          )}
          {!call && board.waitingFor && (
            <p className="text-center text-[clamp(1rem,2.2vw,2.2rem)] text-soft">An earlier match is on hold. {board.waitingFor}.</p>
          )}
          {board.onDeck && (
            <p className="text-center text-[clamp(1.1rem,2.6vw,2.4rem)]">
              <span className="text-soft">On deck: </span>
              {pairText(board.onDeck, board.current.division)}
            </p>
          )}
        </div>
      </Frame>
    );
  }

  return (
    <Frame>
      {marks}
      <Banner board={board} />
      <Scores match={board.current} serverNow={serverNow} onDeck={scoreboardOnDeck(board, board.current.division)} />
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ink">
      <FullScreenButton />
      {children}
    </div>
  );
}

// The line along the top: the logo (the division's, or the event's), the
// ring, and the division or the event's name. It sits above the scores and
// never over them. The logo is no taller than two lines of this text.
function Banner({ board }: { board: BoardState }) {
  const logo = board.current?.look.logo ?? board.look?.logo ?? null;
  return (
    <div className="flex items-center justify-between gap-4 px-[2vw] pt-[1.2vh] text-[clamp(1rem,1.8vw,1.8rem)] text-soft">
      <div className="flex min-w-0 shrink-0 items-center gap-[1vw]">
        {logo && <Logo src={logo} className="h-[clamp(1.6rem,min(4.5vw,6vh),4rem)] max-w-[14vw]" />}
        <p className="font-bold text-white">Ring {board.ringNumber}</p>
      </div>
      <p className="truncate pr-[14vw]">{board.current ? divisionAndStage(board.current.division, board.current.stage) : board.tournamentName}</p>
    </div>
  );
}

function ResultLine({ board }: { board: BoardState }) {
  const last = board.lastResult;
  if (!last) return null;
  return (
    <p className="text-center text-[clamp(1.1rem,2.4vw,2.2rem)]">
      <span className="text-soft">Last match: </span>
      {last.text}, {last.score.red} to {last.score.blue}
    </p>
  );
}

// Who won, large and in their colour. A forfeit or a match stopped because
// a fighter could not continue is stated plainly instead, with no fanfare.
function WinnerView({ last, fallback }: { last: LastResult; fallback: Look | undefined }) {
  const score = `${last.score.red} to ${last.score.blue}`;
  const plain = last.reason === "forfeit" || last.reason === "couldNotContinue" || last.winner === "doubleLoss";
  if (plain) {
    return (
      <div className="winner-in m-auto flex max-w-[90vw] flex-col items-center gap-[3vh] p-[3vw] text-center">
        <p className="text-[clamp(1.5rem,4.5vw,4.5rem)] font-bold leading-tight">{last.text}</p>
        {last.reason !== "forfeit" && <p className="digits text-[clamp(1.2rem,3vw,3rem)] text-soft">Score: {score}</p>}
      </div>
    );
  }
  if (last.winner === "draw") {
    return (
      <div className="winner-in m-auto flex flex-col items-center gap-[2vh] p-[3vw] text-center">
        <p className="text-[clamp(3rem,14vw,13rem)] font-black leading-none">Draw</p>
        <p className="digits text-[clamp(1.5rem,5vw,5rem)] font-bold">{score}</p>
        <p className="text-[clamp(1rem,2.4vw,2.4rem)] text-soft">
          {last.red.name} and {last.blue.name}
        </p>
      </div>
    );
  }
  const winner = last.winner === "red" ? last.red : last.blue;
  const own = last.winner === "red" ? last.score.red : last.score.blue;
  const other = last.winner === "red" ? last.score.blue : last.score.red;
  return (
    <div
      className={`winner-in m-[2vw] flex flex-1 flex-col items-center justify-center gap-[2vh] rounded-[3vw] p-[3vw] text-center ${last.winner === "red" ? "corner-red" : "corner-blue"}`}
      style={lookStyle(lookOr(last.look ?? fallback))}
    >
      <p className="text-[clamp(1.2rem,3vw,3rem)] font-bold uppercase tracking-widest">Winner</p>
      <p className="max-w-full break-words text-[clamp(2.5rem,min(11vw,22vh),11rem)] font-black leading-none">{winner.name}</p>
      <p className="max-w-full break-words text-[clamp(1.2rem,3vw,3rem)]">{winner.club}</p>
      <p className="digits text-[clamp(2rem,7vw,7rem)] font-black">
        {own} to {other}
      </p>
    </div>
  );
}

function NextFighter({ side, corner, fighter }: { side: "red" | "blue"; corner: string; fighter: FighterInfo }) {
  return (
    <div className={`flex min-w-0 flex-col items-center rounded-[2vw] p-[2vw] text-center ${side === "red" ? "corner-red" : "corner-blue"}`}>
      <p className="text-[clamp(0.9rem,1.6vw,1.6rem)] font-bold uppercase tracking-widest">{corner}</p>
      <p className="max-w-full break-words text-[clamp(1.6rem,5vw,5rem)] font-bold leading-tight">{fighter.name}</p>
      <p className="max-w-full break-words text-[clamp(1rem,2.2vw,2.2rem)]">{fighter.club}</p>
    </div>
  );
}

// "onDeck" is the strip along the bottom naming the pair to come. It is
// one line of small type, so the names, the score and the clock stay the
// largest things on the screen.
function Scores({ match, serverNow, onDeck }: { match: BoardMatch; serverNow: number; onDeck: string }) {
  let reading = match.clock.elapsedMs;
  if (match.clock.running && match.clock.anchorAt !== null) reading += Math.max(0, serverNow - match.clock.anchorAt);
  if (match.timeLimitMs !== null) reading = Math.min(reading, match.timeLimitMs);
  const shown = match.timeLimitMs === null ? Math.max(0, reading - (match.suddenDeathFromMs ?? 0)) : match.timeLimitMs - reading;
  const timeUp = match.timeLimitMs !== null && reading >= match.timeLimitMs;
  const clockNotice = match.clockNotice && serverNow < match.clockNotice.until ? match.clockNotice.text : null;

  const suddenDeath = match.phase === "suddenDeath" && !match.finishText && !match.onHold;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[1.5vh] p-[1.5vw]">
      {suddenDeath && (
        <p className="attention rounded-[1.5vw] bg-accent px-[2vw] py-[0.4vh] text-center text-black" data-sudden-death>
          <span className="text-[clamp(1.4rem,min(4.4vw,7vh),4.6rem)] font-black uppercase leading-tight tracking-wider">Sudden death</span>
          <span className="ml-[1.5vw] text-[clamp(0.9rem,min(2.2vw,3.6vh),2.4rem)] font-bold">The first clean hit wins</span>
        </p>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-[1.5vw]" style={lookStyle(match.look)}>
        <ScorePanel side="red" corner={match.look.red.name} fighter={match.red} score={match.score.red} penalties={match.penalties.red} compact={suddenDeath} />
        <ScorePanel side="blue" corner={match.look.blue.name} fighter={match.blue} score={match.score.blue} penalties={match.penalties.blue} compact={suddenDeath} />
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[2vw] rounded-[1.5vw] border border-line bg-panel px-[2vw] py-[0.5vh]">
        <p className="text-[clamp(1rem,min(2vw,3.5vh),2rem)] text-soft">
          Doubles: <span className="digits font-bold text-white">{match.doubles}</span>
        </p>
        <div className="text-center">
          <p className={`digits text-[clamp(2.5rem,min(11vw,15vh),10rem)] font-black leading-none ${timeUp ? "text-accent" : ""}`}>
            {formatClock(shown)}
          </p>
          <p className="text-[clamp(0.9rem,min(1.6vw,2.6vh),1.6rem)] text-soft">
            {match.onHold
              ? "Medical hold"
              : match.phase === "overtime"
                ? "Overtime"
                : match.phase === "suddenDeath"
                  ? "Sudden death"
                  : timeUp
                    ? "Time is up"
                    : match.clock.running
                      ? "Clock running"
                      : "Clock stopped"}
          </p>
        </div>
        <p />
      </div>
      <p
        className={`min-h-[1.4em] rounded-[1.5vw] px-[2vw] py-[1vh] text-center text-[clamp(1.1rem,min(3.2vw,5vh),3.2rem)] font-bold ${
          match.finishText || match.onHold || clockNotice ? "bg-accent text-black" : "bg-panel"
        }`}
      >
        {match.onHold
          ? "Medical hold: the match is paused"
          : (clockNotice ?? match.finishText ?? match.lastExchange ?? "Fight")}
      </p>
      <p className="truncate px-[2vw] text-center text-[clamp(0.9rem,min(2vw,3.2vh),2rem)] text-soft" data-on-deck>
        {onDeck}
      </p>
    </div>
  );
}

function ScorePanel({
  side,
  corner,
  fighter,
  score,
  penalties,
  compact = false,
}: {
  side: "red" | "blue";
  corner: string;
  fighter: FighterInfo;
  score: number;
  penalties: { calls: number; lastLabel: string | null };
  // Smaller digits, to leave room for the sudden death banner.
  compact?: boolean;
}) {
  return (
    <div className={`flex min-h-0 min-w-0 flex-col items-center justify-between overflow-hidden rounded-[2vw] p-[1.2vw] text-center ${side === "red" ? "corner-red" : "corner-blue"}`}>
      <div className="max-w-full">
        <p className="text-[clamp(0.8rem,min(1.5vw,2.4vh),1.5rem)] font-bold uppercase tracking-widest">{corner}</p>
        <p className="max-w-full break-words text-[clamp(1.2rem,min(4.2vw,6.5vh),4.2rem)] font-bold leading-tight">{fighter.name}</p>
        <p className="max-w-full break-words text-[clamp(0.9rem,min(2vw,3.2vh),2rem)]">{fighter.club}</p>
      </div>
      <p className={`digits font-black leading-[0.9] ${compact ? "text-[clamp(3.5rem,min(20vw,22vh),20rem)]" : "text-[clamp(4rem,min(24vw,30vh),24rem)]"}`}>{score}</p>
      <p className="min-h-[1.4em] text-[clamp(0.9rem,min(1.9vw,3vh),1.9rem)]">
        {penalties.calls > 0 ? `Penalties: ${penalties.calls} (${penalties.lastLabel ?? ""})` : " "}
      </p>
    </div>
  );
}
