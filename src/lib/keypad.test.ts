import { describe, expect, it } from "vitest";
import { checkCode } from "./server/desk";
import { CODE_KEY_ROWS, CODE_MAX_LENGTH, keypadOpen, pressKey, readSaved } from "./keypad";

describe("the event code keypad", () => {
  it("has every letter and digit once, and nothing else", () => {
    const keys = CODE_KEY_ROWS.flat();
    expect(keys).toHaveLength(36);
    expect(new Set(keys).size).toBe(36);
    expect([...keys].sort().join("")).toBe("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  });

  it("types a code the server accepts", () => {
    let code = "";
    for (const key of ["R", "I", "N", "G", "4", "2"]) code = pressKey(code, key);
    expect(code).toBe("RING42");
    expect(checkCode(code)).toBe("RING42");
  });

  it("the longest code it can type is still a good code", () => {
    let code = "";
    for (const key of CODE_KEY_ROWS.flat()) code = pressKey(code, key);
    expect(code).toHaveLength(CODE_MAX_LENGTH);
    expect(checkCode(code)).toBe(code);
  });

  it("stops at 12 characters", () => {
    const full = "ABCDEFGHJKLM";
    expect(pressKey(full, "N")).toBe(full);
    expect(pressKey(full, "delete")).toBe("ABCDEFGHJKL");
  });

  it("types capitals, and ignores anything that cannot be in a code", () => {
    expect(pressKey("AB", "c")).toBe("ABC");
    for (const odd of ["-", " ", "!", "", "AB", "é", "Enter"]) expect(pressKey("AB", odd)).toBe("AB");
  });

  it("Delete takes off the last character, and does nothing to an empty code", () => {
    expect(pressKey("AB7", "delete")).toBe("AB");
    expect(pressKey("", "delete")).toBe("");
  });

  it("is open on a touchscreen and closed with a mouse, unless the person chose", () => {
    expect(keypadOpen({ coarse: true, wide: true, saved: null })).toBe(true);
    expect(keypadOpen({ coarse: false, wide: true, saved: null })).toBe(false);
    expect(keypadOpen({ coarse: true, wide: true, saved: "hidden" })).toBe(false);
    expect(keypadOpen({ coarse: false, wide: true, saved: "shown" })).toBe(true);
  });

  it("is never open on a narrow screen such as a phone, which has its own keyboard", () => {
    expect(keypadOpen({ coarse: true, wide: false, saved: null })).toBe(false);
    expect(keypadOpen({ coarse: true, wide: false, saved: "shown" })).toBe(false);
  });

  it("is open by itself on a ring station, which has no keyboard, also upright and narrow", () => {
    expect(keypadOpen({ coarse: false, wide: false, saved: null, station: true })).toBe(true);
    expect(keypadOpen({ coarse: false, wide: true, saved: null, station: true })).toBe(true);
    expect(keypadOpen({ coarse: false, wide: false, saved: "hidden", station: true })).toBe(false);
  });

  it("reads back only a choice it wrote", () => {
    expect(readSaved("shown")).toBe("shown");
    expect(readSaved("hidden")).toBe("hidden");
    expect(readSaved(null)).toBe(null);
    expect(readSaved("yes")).toBe(null);
  });
});
