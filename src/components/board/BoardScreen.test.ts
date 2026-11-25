// The scoreboard draws its corner panels in the division's colours, from
// lookStyle in src/lib/look.ts, never in colours written into the page.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_CORNERS, type Look } from "@/lib/look";
import type { BoardMatch, BoardState } from "@/lib/ring-types";
import { BoardScreen, LAST_ACTION_MS, ScorePanels } from "./BoardScreen";

const GOLD_AND_BLACK: Look = { red: { name: "Gold", colour: "#f2c200" }, blue: { name: "Black", colour: "#111111" }, logo: null };
const NOW = 1_000_000;

function match(look: Look, extra: Partial<BoardMatch> = {}): BoardMatch {
  return {
    id: "m1",
    division: "Open longsword",
    stage: "Pool B",
    red: { name: "Freya Lindqvist", club: "Northgate Fechtschule" },
    blue: { name: "Rowan Pike", club: "Harbour Sword Guild" },
    look,
    started: true,
    score: { red: 7, blue: 4 },
    doubles: 1,
    penalties: { red: { calls: 0, lastLabel: null }, blue: { calls: 1, lastLabel: "Warning" } },
    clock: { running: false, elapsedMs: 60_000, anchorAt: null },
    timeLimitMs: 180_000,
    suddenDeathFromMs: null,
    lastExchange: "Gold: high, 3 points",
    lastAction: { id: "e9", text: "Freya Lindqvist: high, 3 points" },
    clockNotice: null,
    finishText: null,
    phase: "regular",
    onHold: false,
    call: null,
    ...extra,
  };
}

function board(current: BoardMatch | null, extra: Partial<BoardState> = {}): BoardState {
  return {
    serverNow: NOW,
    tournamentName: "Spring Open",
    look: { ...DEFAULT_CORNERS, logo: null },
    ringNumber: 2,
    splashUntil: null,
    scorekeeperConnected: true,
    current,
    onDeck: null,
    queued: 0,
    lastResult: null,
    waitingFor: null,
    ...extra,
  };
}

const draw = (state: BoardState, actionAgeMs = 0) =>
  renderToStaticMarkup(createElement(BoardScreen, { board: state, serverNow: NOW, link: "online", actionAgeMs }));

describe("the scoreboard's corner panels", () => {
  it("take their colours and text colours from the division's look", () => {
    const html = renderToStaticMarkup(createElement(ScorePanels, { match: match(GOLD_AND_BLACK) }));
    expect(html).toContain("--color-red:#f2c200");
    expect(html).toContain("--color-on-red:#000000");
    expect(html).toContain("--color-blue:#111111");
    expect(html).toContain("--color-on-blue:#ffffff");
    // A colour as dark as the background gets a light edge.
    expect(html).toContain("--color-blue-edge:rgb(255 255 255 / 0.7)");
    expect(html).toMatch(/class="[^"]*corner-red[^"]*" data-corner="red"/);
    expect(html).toMatch(/class="[^"]*corner-blue[^"]*" data-corner="blue"/);
    expect(html).toContain(">Gold<");
    expect(html).toContain(">Black<");
  });

  it("never write the standard red and blue into the page", () => {
    const html = draw(board(match(GOLD_AND_BLACK)));
    expect(html).not.toContain(DEFAULT_CORNERS.red.colour);
    expect(html).not.toContain(DEFAULT_CORNERS.blue.colour);
  });

  it("use the standard colours for a division with the standard look", () => {
    const html = draw(board(match({ ...DEFAULT_CORNERS, logo: null })));
    expect(html).toContain(`--color-red:${DEFAULT_CORNERS.red.colour}`);
    expect(html).toContain(`--color-blue:${DEFAULT_CORNERS.blue.colour}`);
  });

  it("colour the winner screen in the winner's colour", () => {
    const html = draw(
      board(null, {
        lastResult: {
          matchId: "m1",
          red: { name: "Freya Lindqvist", club: "" },
          blue: { name: "Rowan Pike", club: "" },
          score: { red: 7, blue: 4 },
          winner: "red",
          reason: "lead",
          finishedAt: NOW - 1000,
          text: "Freya Lindqvist wins",
          look: GOLD_AND_BLACK,
        },
      }),
    );
    expect(html).toContain('data-winner="red"');
    expect(html).toContain("--color-red:#f2c200");
    expect(html).toContain("Freya Lindqvist");
  });
});

describe("the scoreboard's last action bar", () => {
  it("names the fighter, then keeps the action in quieter words so the bar is never empty", () => {
    const fresh = draw(board(match(GOLD_AND_BLACK)), 0);
    expect(fresh).toContain("Freya Lindqvist: high, 3 points");
    expect(fresh).not.toContain("data-action-quiet");
    const old = draw(board(match(GOLD_AND_BLACK)), LAST_ACTION_MS + 1);
    expect(old).toContain("data-action-quiet");
    expect(old).toContain("Last action");
    expect(old).toContain("Freya Lindqvist: high, 3 points");
  });

  it("keeps a medical hold showing however old it is, in the info colour", () => {
    const html = draw(board(match(GOLD_AND_BLACK, { onHold: true })), LAST_ACTION_MS * 10);
    expect(html).toContain("Medical hold: the match is paused");
    expect(html).not.toContain("data-action-quiet");
    expect(html).toMatch(/border-info bg-info[^"]*"[^>]*data-action-bar/);
  });
});

describe("the scoreboard's words", () => {
  it("writes sudden death in sentence case", () => {
    const html = draw(board(match(GOLD_AND_BLACK, { phase: "suddenDeath" })), 0);
    expect(html).toContain("data-sudden-death");
    expect(html).toMatch(/<span class="text-tv-name font-black">Sudden death<\/span>/);
  });

  it("shows the stage under the division, and no event name in its place when there is no stage", () => {
    expect(draw(board(match(GOLD_AND_BLACK)), 0)).toContain("Pool B");
    const handMade = draw(board(match(GOLD_AND_BLACK, { stage: null })), 0);
    expect(handMade).not.toContain("Spring Open");
  });
});
