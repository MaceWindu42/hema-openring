// The server's plain number address for posters: from the address a page
// was opened at when that is a number, else the last number a screen used.
import { beforeEach, describe, expect, it } from "vitest";
import { forgetPlainAddress, knownPlainAddress, noteHost, plainNumberAddress } from "./plain-address";

beforeEach(() => forgetPlainAddress());

describe("the plain number address", () => {
  it("is http, a number and the app's port, whatever address a page was opened at", () => {
    expect(plainNumberAddress("192.168.1.10:3400")).toBe("http://192.168.1.10:3400");
    // The secure address (no port, or 443) and the plain web port go to 3400.
    expect(plainNumberAddress("192.168.1.10")).toBe("http://192.168.1.10:3400");
    expect(plainNumberAddress("192.168.1.10:443")).toBe("http://192.168.1.10:3400");
    expect(plainNumberAddress("192.168.1.10:80")).toBe("http://192.168.1.10:3400");
    // Another port the server was started on is kept.
    expect(plainNumberAddress("10.0.0.5:8080")).toBe("http://10.0.0.5:8080");
  });

  it("is not a name, the computer itself, or something that is not an address", () => {
    for (const host of ["openring.local:3400", "openring.local", "localhost:3400", "127.0.0.1:3400", "0.0.0.0:3400", "[fd00::5]:3400", "300.1.1.1:3400", "", null, undefined, "192.168.1.10:99999"]) {
      expect(plainNumberAddress(host)).toBeNull();
    }
  });

  it("is learnt from the screens that reach the server by number, for a desk opened at a name", () => {
    expect(knownPlainAddress("openring.local")).toBeNull();
    noteHost("openring.local:3400");
    noteHost("localhost:3400");
    expect(knownPlainAddress("openring.local")).toBeNull();
    noteHost("192.168.1.10:3400");
    expect(knownPlainAddress("openring.local")).toBe("http://192.168.1.10:3400");
    // The page's own number counts first.
    expect(knownPlainAddress("10.1.1.1:3400")).toBe("http://10.1.1.1:3400");
  });
});
