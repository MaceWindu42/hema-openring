// The app works with no internet, so its typeface is bundled and nothing
// asks a font service for one: not the source, and not the built CSS.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..", "..");

function filesUnder(folder: string, ending: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).flatMap((name) => {
    const full = path.join(folder, name);
    return statSync(full).isDirectory() ? filesUnder(full, ending) : full.endsWith(ending) ? [full] : [];
  });
}

// A url(...) in CSS that leaves this server: http, https or "//host".
const OUTSIDE_URL = /url\(\s*["']?(?:https?:)?\/\//i;
const FONT_SERVICES = /fonts\.googleapis|fonts\.gstatic|use\.typekit|fonts\.bunny|rsms\.me/i;

describe("the bundled typeface", () => {
  it("is a local file with its licence beside it", () => {
    const font = readFileSync(path.join(root, "public", "fonts", "InterVariable.woff2"));
    expect(font.subarray(0, 4).toString("latin1")).toBe("wOF2");
    const licence = readFileSync(path.join(root, "public", "fonts", "LICENSE-Inter.txt"), "utf8");
    expect(licence).toContain("SIL Open Font License");
  });

  it("is loaded with next/font/local, never from a font service", () => {
    const layout = readFileSync(path.join(root, "src", "app", "layout.tsx"), "utf8");
    expect(layout).toContain('from "next/font/local"');
    expect(layout).not.toContain("next/font/google");
    const sources = [...filesUnder(path.join(root, "src"), ".tsx"), ...filesUnder(path.join(root, "src"), ".ts")].filter(
      (file) => !file.endsWith(".test.ts"),
    );
    for (const file of sources) expect(readFileSync(file, "utf8"), file).not.toMatch(FONT_SERVICES);
  });

  it("has no outside address in any style sheet in the source", () => {
    for (const file of filesUnder(path.join(root, "src"), ".css")) {
      const css = readFileSync(file, "utf8");
      expect(css, file).not.toMatch(OUTSIDE_URL);
      expect(css, file).not.toMatch(FONT_SERVICES);
    }
  });

  // Only when the app has been built (npm run build): every font the built
  // CSS asks for is served by this server.
  const built = filesUnder(path.join(root, ".next", "static"), ".css");
  it.skipIf(built.length === 0)("has no outside address in the built CSS", () => {
    let fontFaces = 0;
    for (const file of built) {
      const css = readFileSync(file, "utf8");
      expect(css, file).not.toMatch(OUTSIDE_URL);
      expect(css, file).not.toMatch(FONT_SERVICES);
      fontFaces += css.match(/@font-face/g)?.length ?? 0;
    }
    expect(fontFaces).toBeGreaterThan(0);
  });
});
