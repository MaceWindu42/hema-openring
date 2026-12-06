// When the Updates tab last looked, in the event's zone and on the event's
// clock, like every other time on the desk; the version order; test
// versions and the feedback form.
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { setShownHour24 } from "./event-days";
import { compareVersions, feedbackUrl, isTestVersion, whenText } from "./updates-view";

afterEach(() => setShownHour24(false));

describe("when the updater last looked", () => {
  const now = new Date(Date.UTC(2026, 10, 21, 18, 0, 0));

  it("says today on the event's clock: 12-hour with am and pm, or 24-hour", () => {
    expect(whenText("2026-11-21T17:53:00Z", now, "UTC")).toBe("today at 5:53 pm");
    expect(whenText("2026-11-21T17:53:00Z", now, "Europe/Berlin")).toBe("today at 6:53 pm");
    setShownHour24(true);
    expect(whenText("2026-11-21T17:53:00Z", now, "UTC")).toBe("today at 17:53");
    expect(whenText("2026-11-21T05:03:00Z", now, "UTC")).not.toMatch(/AM|PM|am|pm/);
  });

  it("names the day when it was not today, in the event's zone", () => {
    expect(whenText("2026-11-20T09:05:00Z", now, "UTC")).toBe("Fri 20 Nov at 9:05 am");
    // 23:30 in London is already the next day in Auckland.
    expect(whenText("2026-11-20T23:30:00Z", now, "Pacific/Auckland")).toBe("Sat 21 Nov at 12:30 pm");
  });

  it("says never for no time or one it cannot read", () => {
    expect(whenText("", now, "UTC")).toBe("never");
    expect(whenText("not a time", now, "UTC")).toBe("never");
  });
});

// The same table the server's and the ring stations' scripts are checked
// against (installer/pi/test/unit-test.sh).
const cases = fs
  .readFileSync(path.join(process.cwd(), "installer", "version-order-cases.txt"), "utf8")
  .split("\n")
  .filter((line) => line.trim() !== "" && !line.startsWith("#"))
  .map((line) => line.trim().split(/\s+/) as [string, string, string]);

describe("the version order", () => {
  it("has the cases to check", () => {
    expect(cases.length).toBeGreaterThan(20);
    for (const [, order] of cases) expect(["<", "=", ">"]).toContain(order);
  });

  it.each(cases)("%s %s %s", (a, order, b) => {
    const want = order === "<" ? -1 : order === ">" ? 1 : 0;
    expect(compareVersions(a, b)).toBe(want);
    expect(compareVersions(b, a)).toBe(want === 0 ? 0 : -want);
  });

  it("puts a test version before its release and after the release before", () => {
    const sorted = ["0.4.1", "0.4.0", "0.4.0-test.10", "0.3.0", "0.4.0-test.3"].sort(compareVersions);
    expect(sorted).toEqual(["0.3.0", "0.4.0-test.3", "0.4.0-test.10", "0.4.0", "0.4.1"]);
  });
});

describe("test versions", () => {
  it("knows a test version from a release", () => {
    expect(isTestVersion("0.4.0-test.12")).toBe(true);
    expect(isTestVersion("0.4.0")).toBe(false);
    expect(isTestVersion("")).toBe(false);
    expect(isTestVersion("unknown")).toBe(false);
  });

  it("opens the feedback form with the version filled in, and nothing else about the server", () => {
    const url = new URL(feedbackUrl("0.4.0-test.12"));
    expect(url.origin + url.pathname).toBe("https://github.com/MaceWindu42/hema-openring/issues/new");
    expect(url.searchParams.get("template")).toBe("test-feedback.yml");
    expect(url.searchParams.get("version")).toBe("0.4.0-test.12");
    expect(url.searchParams.get("title")).toBe("Test version 0.4.0-test.12: ");
    expect([...url.searchParams.keys()].sort()).toEqual(["template", "title", "version"]);
    expect(new URL(feedbackUrl('0.4.0"&labels=x')).searchParams.get("version")).toBe("0.4.0labelsx");
  });

  it("matches the form's version field", () => {
    const form = fs.readFileSync(path.join(process.cwd(), ".github", "ISSUE_TEMPLATE", "test-feedback.yml"), "utf8");
    expect(form).toMatch(/\n {4}id: version\n/);
  });
});
