import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_NAME, APP_VERSION } from "./app";

describe("app identity", () => {
  it("takes its version from package.json", () => {
    const pkg = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../package.json"), "utf8")) as { version: string };
    expect(APP_VERSION).toBe(pkg.version);
  });

  it("has a plain version number the installers can use in file names", () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("keeps its name", () => {
    expect(APP_NAME).toBe("HEMA OpenRing");
  });
});
