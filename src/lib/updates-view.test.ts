// When the Updates tab last looked, in the event's zone and on the event's
// clock, like every other time on the desk.
import { afterEach, describe, expect, it } from "vitest";
import { setShownHour24 } from "./event-days";
import { whenText } from "./updates-view";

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
