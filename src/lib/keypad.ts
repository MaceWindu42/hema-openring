// The on-screen keypad for the event code, for ring station touchscreens
// that have no keyboard plugged in. The keys, what each one does to the
// code, and when the keypad is open. The page part is
// src/components/start/CodeKeypad.tsx.
//
// An event code is 4 to 12 letters or numbers (checkCode in
// src/lib/server/desk.ts), so the keypad has the 26 letters and the 10
// digits, Delete, and Continue. Codes are compared without regard to case,
// so the keypad types capitals.

export const CODE_MAX_LENGTH = 12;

// The rows as on a phone or a laptop, so the letters are where people
// expect them. Delete ends the third row and Continue the fourth.
export const CODE_KEY_ROWS: readonly (readonly string[])[] = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["Z", "X", "C", "V", "B", "N", "M"],
];

export type KeypadKey = string | "delete";

// What the code becomes when a key is pressed. A letter or digit is added
// at the end (up to the longest a code can be) and Delete takes the last
// character off. Anything else changes nothing.
export function pressKey(code: string, key: KeypadKey): string {
  if (key === "delete") return code.slice(0, -1);
  const character = key.toUpperCase();
  if (!/^[A-Z0-9]$/.test(character)) return code;
  if (code.length >= CODE_MAX_LENGTH) return code;
  return code + character;
}

// Whether the keypad is open. A choice made on this screen (Show or Hide
// the keypad, remembered in the browser) wins. Otherwise it is open on a
// touchscreen ("coarse" pointer) and closed where there is only a mouse or
// a touchpad, which nearly always comes with a keyboard. It is never
// offered on a narrow screen: phones bring their own keyboard, and the keys
// would be too small for a finger there. A ring station's own browser (the
// server knows its address, see src/lib/server/stations.ts) is the
// exception: it has no keyboard of its own, so the keypad is open there by
// itself, also on a 7 inch screen turned upright (480 wide).
export function keypadOpen({ coarse, wide, saved, station = false }: { coarse: boolean; wide: boolean; saved: "shown" | "hidden" | null; station?: boolean }): boolean {
  if (!wide && !station) return false;
  if (saved === "shown") return true;
  if (saved === "hidden") return false;
  return coarse || station;
}

// Where the choice is kept in the browser.
export const KEYPAD_STORAGE_KEY = "openring-keypad";

export function readSaved(value: string | null): "shown" | "hidden" | null {
  return value === "shown" || value === "hidden" ? value : null;
}
