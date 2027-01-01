import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_NAME, APP_VERSION, GUIDES, guideHref } from "./app";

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

describe("the guides on the server", () => {
  it("each have their own address and a file that ships with the app", () => {
    expect(new Set(GUIDES.map((guide) => guide.slug)).size).toBe(GUIDES.length);
    for (const guide of GUIDES) {
      expect(guide.slug).toMatch(/^[a-z0-9-]+$/);
      expect(existsSync(path.resolve(import.meta.dirname, "../../docs", guide.file)), guide.file).toBe(true);
    }
  });

  it("are linked inside the app, and anything else on the project's website", () => {
    expect(guideHref("setup/2-server.md", "where-things-are-on-the-server")).toBe("/desk/help/guide/server#where-things-are-on-the-server");
    expect(guideHref("PRIVACY.md")).toMatch(/^https:\/\/github\.com\//);
  });
});
