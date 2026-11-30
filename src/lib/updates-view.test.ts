// When the Updates tab last looked, on the 24-hour clock in the event's
// zone like every other time on the desk.
import { describe, expect, it } from "vitest";
import { whenText } from "./updates-view";

describe("when the updater last looked", () => {
  const now = new Date(Date.UTC(2026, 10, 21, 18, 0, 0));

  it("says today with a 24-hour time, never AM or PM", () => {
    expect(whenText("2026-11-21T17:53:00Z", now, "UTC")).toBe("today at 17:53");
    expect(whenText("2026-11-21T17:53:00Z", now, "Europe/Berlin")).toBe("today at 18:53");
    expect(whenText("2026-11-21T05:03:00Z", now, "UTC")).not.toMatch(/AM|PM/);
  });

  it("names the day when it was not today, in the event's zone", () => {
    expect(whenText("2026-11-20T09:05:00Z", now, "UTC")).toBe("Fri 20 Nov at 09:05");
    // 23:30 in London is already the next day in Auckland.
    expect(whenText("2026-11-20T23:30:00Z", now, "Pacific/Auckland")).toBe("Sat 21 Nov at 12:30");
  });

  it("says never for no time or one it cannot read", () => {
    expect(whenText("", now, "UTC")).toBe("never");
    expect(whenText("not a time", now, "UTC")).toBe("never");
  });
});
