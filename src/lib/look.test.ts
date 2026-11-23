import { describe, expect, it } from "vitest";
import { CORNER_PRESETS, DEFAULT_CORNERS, contrast, cornerWarnings, lookStyle, needsEdge, normaliseColour, textOn } from "./look";

// An en dash or an em dash, written by number so this file has none in it.
const LONG_DASH = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);

const pair = (red: string, blue: string, names = ["Red", "Blue"]) => ({ red: { name: names[0], colour: red }, blue: { name: names[1], colour: blue } });

describe("colours", () => {
  it("reads the usual ways of writing a colour", () => {
    expect(normaliseColour("#C8102E")).toBe("#c8102e");
    expect(normaliseColour("c8102e")).toBe("#c8102e");
    expect(normaliseColour(" #fa0 ")).toBe("#ffaa00");
    expect(normaliseColour("red")).toBeNull();
    expect(normaliseColour("#12345")).toBeNull();
    expect(normaliseColour("url(x)")).toBeNull();
  });

  it("works out contrast as the accessibility guidelines do", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("writes white on dark colours and black on light ones", () => {
    expect(textOn(DEFAULT_CORNERS.red.colour)).toBe("#ffffff");
    expect(textOn(DEFAULT_CORNERS.blue.colour)).toBe("#ffffff");
    expect(textOn("#f2c200")).toBe("#000000");
    expect(textOn("#f2f2f2")).toBe("#000000");
    expect(textOn("#111111")).toBe("#ffffff");
  });

  it("draws an edge round a colour that would vanish into the dark background", () => {
    expect(needsEdge("#111111")).toBe(true);
    expect(needsEdge("#000000")).toBe(true);
    expect(needsEdge(DEFAULT_CORNERS.red.colour)).toBe(false);
    expect(lookStyle(pair("#111111", "#f2f2f2"))).toMatchObject({ "--color-red": "#111111", "--color-on-red": "#ffffff", "--color-on-blue": "#000000" });
  });
});

describe("warnings about a pair of corners", () => {
  it("has nothing to say about the usual red and blue, or about any ready-made pair", () => {
    expect(cornerWarnings(DEFAULT_CORNERS)).toEqual([]);
    for (const preset of CORNER_PRESETS) expect(cornerWarnings(preset.corners), preset.label).toEqual([]);
  });

  it("warns when the two colours look alike", () => {
    expect(cornerWarnings(pair("#c8102e", "#b5122b"))).toEqual(["Red and Blue look very alike. People across the hall may not tell the two corners apart."]);
  });

  it("warns about red and green for people who are colour blind", () => {
    const words = cornerWarnings(pair("#c8102e", "#1b5e20", ["Red", "Green"]));
    expect(words).toHaveLength(1);
    expect(words[0]).toMatch(/colour blind/);
  });

  it("warns when names would be hard to read on a colour", () => {
    const words = cornerWarnings(pair("#808080", "#1d5fd6", ["Grey", "Blue"]));
    expect(words).toEqual(["Names on Grey may be hard to read: the colour is neither light nor dark enough for black or white writing."]);
  });

  it("warns when both corners have the same name", () => {
    expect(cornerWarnings(pair("#c8102e", "#1d5fd6", ["Gold", "gold"]))).toContain("The two corners have the same name.");
  });

  it("never uses a long dash", () => {
    const all = [cornerWarnings(pair("#c8102e", "#c8102f")), cornerWarnings(pair("#808080", "#808081"))].flat().join(" ");
    expect(all).not.toMatch(LONG_DASH);
  });
});
