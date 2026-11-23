// The look of an event or a division: what the two corners are called, their
// colours, and a logo. The scoring record always calls the two sides "red"
// and "blue". Only what the screens show changes with the look.
//
// Also the colour sums behind it: which text colour reads on a corner's
// colour, and whether two colours are too alike (also for people who are
// colour blind). The desk warns with these and never refuses a choice.
//
// No server-only imports: used by pages in the browser as well.
import type { CSSProperties } from "react";

export interface Corner {
  // "Red", "Gold", "White". Shown on every screen in place of red or blue.
  name: string;
  // "#c8102e": always six hex digits, lower case.
  colour: string;
}

export interface Corners {
  red: Corner;
  blue: Corner;
}

export interface Look extends Corners {
  // The address of the logo picture, or null for none.
  logo: string | null;
}

// The look every event had before looks could be changed, and still has
// until the organiser changes it. The colours are the ones the screens
// have always used.
export const DEFAULT_CORNERS: Corners = {
  red: { name: "Red", colour: "#c8102e" },
  blue: { name: "Blue", colour: "#1d5fd6" },
};

export const DEFAULT_LOOK: Look = { ...DEFAULT_CORNERS, logo: null };

// The longest corner name. Long enough for "Silver" or "Purple", short
// enough to sit above a name on a phone.
export const CORNER_NAME_MAX = 16;

// Ready-made pairs. Each reads on a TV across a hall and stays easy to tell
// apart for the common kinds of colour blindness. A test checks every one.
export const CORNER_PRESETS: { id: string; label: string; corners: Corners }[] = [
  { id: "red-blue", label: "Red and blue", corners: DEFAULT_CORNERS },
  { id: "black-white", label: "Black and white", corners: { red: { name: "Black", colour: "#111111" }, blue: { name: "White", colour: "#f2f2f2" } } },
  { id: "yellow-blue", label: "Yellow and blue", corners: { red: { name: "Yellow", colour: "#f2c200" }, blue: { name: "Blue", colour: "#1d5fd6" } } },
  { id: "orange-blue", label: "Orange and blue", corners: { red: { name: "Orange", colour: "#e86a10" }, blue: { name: "Blue", colour: "#1d5fd6" } } },
  { id: "green-purple", label: "Green and purple", corners: { red: { name: "Green", colour: "#136b2b" }, blue: { name: "Purple", colour: "#7b2cbf" } } },
];

// The page background every screen uses (see globals.css).
const BACKGROUND = "#0a0c10";

// "#ABC" or "#aabbcc" (with or without the #) as "#aabbcc", or null when it
// is not a colour.
export function normaliseColour(input: string): string | null {
  const text = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(text)) return `#${text[0]}${text[0]}${text[1]}${text[1]}${text[2]}${text[2]}`;
  if (/^[0-9a-f]{6}$/.test(text)) return `#${text}`;
  return null;
}

function channels(colour: string): [number, number, number] {
  const hex = normaliseColour(colour) ?? "#000000";
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255) as [number, number, number];
}

const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);

function linear(colour: string): [number, number, number] {
  return channels(colour).map(toLinear) as [number, number, number];
}

function luminanceOf([r, g, b]: [number, number, number]): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// The contrast ratio between two colours, from 1 (the same) to 21 (black on
// white), as the web's accessibility guidelines define it.
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminanceOf(linear(a)), luminanceOf(linear(b))].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// White or black, whichever reads better on the colour.
export function textOn(colour: string): "#ffffff" | "#000000" {
  return contrast(colour, "#ffffff") >= contrast(colour, "#000000") ? "#ffffff" : "#000000";
}

// A colour this close to the dark page background gets a light edge, so a
// black corner still shows as a box.
export function needsEdge(colour: string): boolean {
  return contrast(colour, BACKGROUND) < 1.6;
}

// How different two colours look, as a distance in the CIE Lab colour
// space: under about 25 they are easy to confuse across a hall.
function lab([r, g, b]: [number, number, number]): [number, number, number] {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

function distance(a: [number, number, number], b: [number, number, number]): number {
  const [la, lb] = [lab(a), lab(b)];
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
}

// How a colour looks to someone with the two common kinds of red-green
// colour blindness (after Viénot, Brettel and Mollon, 1999).
const SIMULATIONS: [number, number, number][][] = [
  // Protanopia
  [
    [0.11238, 0.88762, 0],
    [0.11238, 0.88762, 0],
    [0.00401, -0.00401, 1],
  ],
  // Deuteranopia
  [
    [0.29275, 0.70725, 0],
    [0.29275, 0.70725, 0],
    [-0.02234, 0.02234, 1],
  ],
];

function simulate(matrix: [number, number, number][], colour: [number, number, number]): [number, number, number] {
  return matrix.map((row) => Math.min(1, Math.max(0, row[0] * colour[0] + row[1] * colour[1] + row[2] * colour[2]))) as [number, number, number];
}

export const TOO_ALIKE = 25;
export const TOO_ALIKE_COLOUR_BLIND = 20;
// The web's guidelines ask for 4.5 to 1 for ordinary text, and black or
// white writing always reaches that on some colour. A screen across a hall
// needs more, so mid-tone colours, where neither black nor white stands
// out, get a warning.
export const READABLE = 5.5;

// Plain words for anything about a pair of corners that may be hard to
// read. Empty when there is nothing to say. These are warnings: the choice
// is still saved.
export function cornerWarnings(corners: Corners): string[] {
  const warnings: string[] = [];
  const { red, blue } = corners;
  const a = linear(red.colour);
  const b = linear(blue.colour);
  if (distance(a, b) < TOO_ALIKE) {
    warnings.push(`${red.name} and ${blue.name} look very alike. People across the hall may not tell the two corners apart.`);
  } else if (SIMULATIONS.some((matrix) => distance(simulate(matrix, a), simulate(matrix, b)) < TOO_ALIKE_COLOUR_BLIND)) {
    warnings.push(`${red.name} and ${blue.name} may look alike to people who are colour blind. Red with green is the usual problem.`);
  }
  for (const corner of [red, blue]) {
    if (contrast(corner.colour, textOn(corner.colour)) < READABLE) {
      warnings.push(`Names on ${corner.name} may be hard to read: the colour is neither light nor dark enough for black or white writing.`);
    }
  }
  if (red.name.trim().toLowerCase() === blue.name.trim().toLowerCase()) {
    warnings.push("The two corners have the same name.");
  }
  return warnings;
}

// The CSS settings that colour everything inside an element for this look:
// bg-red, corner-red, btn-red, text-on-red and the rest read them.
export function lookStyle(look: Corners): CSSProperties {
  const style: Record<string, string> = {};
  for (const side of ["red", "blue"] as const) {
    const colour = normaliseColour(look[side].colour) ?? DEFAULT_CORNERS[side].colour;
    style[`--color-${side}`] = colour;
    style[`--color-on-${side}`] = textOn(colour);
    style[`--color-${side}-edge`] = needsEdge(colour) ? "rgb(255 255 255 / 0.7)" : "transparent";
  }
  return style as CSSProperties;
}

// The two corner names, for wording a match: "Gold: 3 points".
export function cornerNames(look: Corners | null | undefined): { red: string; blue: string } {
  return { red: look?.red.name ?? DEFAULT_CORNERS.red.name, blue: look?.blue.name ?? DEFAULT_CORNERS.blue.name };
}

// A look that arrived from an older screen or server may be missing.
export function lookOr(look: Look | null | undefined, fallback: Look = DEFAULT_LOOK): Look {
  return look ?? fallback;
}
