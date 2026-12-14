// The QR code on the poster and the fighter schedule: made in the page with
// no internet, with the standard's white border and its three corner
// squares, and small enough for a phone to read from a metre away.
import { describe, expect, it } from "vitest";
import { encode } from "uqr";

describe("the live page's QR code", () => {
  it("is a small code with a four-square border and the three corner squares", () => {
    const qr = encode("http://192.168.100.200:3400/live", { ecc: "M", border: 4 });
    // Version 3 (29 squares) or smaller, plus the border either side.
    expect(qr.version).toBeLessThanOrEqual(3);
    expect(qr.size).toBe(qr.version * 4 + 17 + 8);
    const at = (x: number, y: number) => qr.data[y + 4][x + 4];
    const inner = qr.size - 8;
    // Each corner square: a dark ring of 7, a light ring, a dark middle of 3.
    for (const [x0, y0] of [
      [0, 0],
      [inner - 7, 0],
      [0, inner - 7],
    ]) {
      for (let i = 0; i < 7; i++) {
        expect([at(x0 + i, y0), at(x0 + i, y0 + 6), at(x0, y0 + i), at(x0 + 6, y0 + i)]).toEqual([true, true, true, true]);
      }
      expect(at(x0 + 1, y0 + 1)).toBe(false);
      expect(at(x0 + 3, y0 + 3)).toBe(true);
    }
    // The border is white all round.
    expect(qr.data[0].every((dark) => !dark)).toBe(true);
    expect(qr.data[qr.size - 1].every((dark) => !dark)).toBe(true);
  });
});
