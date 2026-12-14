// The scoreboard draws its corner panels in the division's colours, from
// lookStyle in src/lib/look.ts, never in colours written into the page.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_CORNERS, type Look } from "@/lib/look";
import type { BoardMatch, BoardState } from "@/lib/ring-types";
import { BoardScreen, LAST_ACTION_MS, ScorePanels, fittingSize } from "./BoardScreen";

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

describe("who is on deck on the scoreboard", () => {
  const next = {
    division: "Open longsword",
    stage: "Pool B",
    red: { name: "Linnea Storm", club: "Three Rivers Sword School" },
    blue: { name: "Oscar Whitlow", club: "" },
    look: { ...DEFAULT_CORNERS, logo: null },
  };

  it("names the next fighter under each corner, red on the left, in the next match's own colours", () => {
    const html = draw(board(match(GOLD_AND_BLACK), { onDeck: next, queued: 2 }));
    const red = html.indexOf('data-on-deck-side="red"');
    const blue = html.indexOf('data-on-deck-side="blue"');
    expect(red).toBeGreaterThan(-1);
    expect(blue).toBeGreaterThan(red);
    expect(html).toContain(">Linnea Storm<");
    expect(html).toContain(">Three Rivers Sword School<");
    expect(html).toContain(">Oscar Whitlow<");
    // The current match is Gold and Black; the next one is red and blue.
    expect(html).toMatch(new RegExp(`--color-red:${DEFAULT_CORNERS.red.colour}[^"]*"[^>]*data-on-deck="true">`));
    expect(html).not.toContain("Linnea Storm against Oscar Whitlow");
  });

  it("names the second corner's fighter before their club, as in the first corner", () => {
    const html = draw(board(match(GOLD_AND_BLACK), { onDeck: { ...next, blue: { name: "Ines Varga", club: "Hollow Oak" } }, queued: 2 }));
    const line = html.slice(html.indexOf('data-on-deck-side="blue"'));
    expect(line.indexOf(">Ines Varga<")).toBeGreaterThan(-1);
    expect(line.indexOf(">Ines Varga<")).toBeLessThan(line.indexOf(">Hollow Oak<"));
    expect(line.indexOf(">Hollow Oak<")).toBeLessThan(line.indexOf("data-corner-chip"));
  });

  it("keeps one line in the middle when no pair is on deck", () => {
    const html = draw(board(match(GOLD_AND_BLACK), { onDeck: null, queued: 2 }));
    expect(html).not.toContain("data-on-deck-side");
    expect(html).toContain("On deck: the next match here is waiting for a fighter who is on another ring");
  });

  it("names the pair on deck per corner while the fighters get ready", () => {
    const html = draw(board(match(GOLD_AND_BLACK, { started: false }), { onDeck: next, queued: 2 }));
    expect(html).toContain("data-on-deck-panel");
    expect(html).toContain("On deck: Pool B");
    expect(html).toContain('data-on-deck-side="red"');
    expect(html).toContain(">Linnea Storm<");
  });
});

describe("a long name on the scoreboard", () => {
  const sizes = [["big", 9.5], ["smaller", 5]] as const;

  it("keeps the largest size when the name fits in two lines with no word broken", () => {
    expect(fittingSize("Freya Lindqvist", 88, 2, sizes)).toBe("big");
  });

  it("takes a smaller size when a word would be broken in the middle or it needs three lines", () => {
    expect(fittingSize("Maximiliana Featherstonehaugh-Oyelaran", 88, 2, sizes)).toBe("smaller");
    expect(fittingSize("Anna Maria Lena Rosa Viktoria Bell", 88, 2, sizes)).toBe("smaller");
  });

  it("breaks a double name after its hyphen rather than in a word", () => {
    expect(fittingSize("Bartholomew Achterberg-Vandersloot", 88, 3, sizes)).toBe("big");
  });

  it("falls back to the smallest size when nothing fits", () => {
    expect(fittingSize("Supercalifragilisticexpialidociously-Longname", 20, 1, sizes)).toBe("smaller");
  });

  it("shows the winner's very long name smaller rather than broken in the middle of a word", () => {
    const html = draw(
      board(null, {
        lastResult: {
          matchId: "m1",
          red: { name: "Maximiliana Featherstonehaugh-Oyelaran", club: "" },
          blue: { name: "Rowan Pike", club: "" },
          score: { red: 7, blue: 4 },
          winner: "red",
          reason: "lead",
          finishedAt: NOW - 1000,
          text: "Maximiliana Featherstonehaugh-Oyelaran wins",
          look: GOLD_AND_BLACK,
        },
      }),
    );
    expect(html).toMatch(/text-tv-title"[^>]*data-winner-name/);
  });
});

describe("a medical hold on the scoreboard", () => {
  it("says how long the match has been on hold", () => {
    const html = draw(board(match(GOLD_AND_BLACK, { onHold: true, holdSince: NOW - 134_000 })));
    expect(html).toContain('Medical hold: the match is paused. On hold for <span class="digits">2:14</span>');
  });
});
