// Clock times and "today" in the event's time zone (finding M10 of the
// design review). The server in Docker runs on UTC while the hall is not:
// the desk's first drawing on the server and the browser's must agree, or
// React reports error 418 and the first paint shows the wrong times, and
// the running day must turn over at the hall's midnight, not the server's.
import { afterEach, describe, expect, it } from "vitest";
import { addDays, clockAt, eventZone, isTimeZone, localDate, momentOf, ownTimeZone, setShownTimeZone, shownTimeZone, wallClock } from "./event-days";
import { clockTime } from "./queue";

afterEach(() => setShownTimeZone(undefined));

describe("the event's time zone", () => {
  it("knows real zones and refuses made-up ones", () => {
    expect(isTimeZone("Europe/London")).toBe(true);
    expect(isTimeZone("America/Los_Angeles")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
  });

  it("uses the server's own zone for an event from an earlier version", () => {
    expect(eventZone("", "Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(eventZone("Europe/Berlin", "Asia/Tokyo")).toBe("Europe/Berlin");
    expect(eventZone("Nowhere/At_All", "Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(isTimeZone(ownTimeZone())).toBe(true);
  });
});

describe("clock times", () => {
  // 18:30 UTC on 25 November 2026.
  const AT = Date.UTC(2026, 10, 25, 18, 30);

  it("are the hall's whatever zone this computer is in", () => {
    expect(clockAt(AT, "UTC", true)).toBe("18:30");
    expect(clockAt(AT, "America/Los_Angeles", true)).toBe("10:30");
    expect(clockAt(AT, "Pacific/Auckland", true)).toBe("07:30");
    expect(clockAt(Date.UTC(2026, 10, 25, 0, 5), "UTC", true)).toBe("00:05");
    expect(clockAt(AT, "UTC")).toBe("6:30 pm");
    expect(clockAt(AT, "America/Los_Angeles")).toBe("10:30 am");
  });

  it("follow the zone the desk was told, so the server and the browser draw the same", () => {
    setShownTimeZone("America/Los_Angeles");
    expect(shownTimeZone()).toBe("America/Los_Angeles");
    expect(clockTime(AT)).toBe("10:30 am");
    setShownTimeZone("Europe/London");
    expect(clockTime(AT)).toBe("6:30 pm");
    // An unknown zone is not taken: the device's own time is used instead.
    setShownTimeZone("Nowhere/At_All");
    expect(shownTimeZone()).toBeUndefined();
  });
});

describe("dates", () => {
  it("turn over at the hall's midnight", () => {
    // 03:00 UTC on 21 November is still the 20th in California.
    const early = Date.UTC(2026, 10, 21, 3, 0);
    expect(localDate(early, "UTC")).toBe("2026-11-21");
    expect(localDate(early, "America/Los_Angeles")).toBe("2026-11-20");
    expect(wallClock(early, "America/Los_Angeles")).toEqual({ year: 2026, month: 11, day: 20, hour: 19, minute: 0 });
  });

  it("turn a time of day in the hall into the right moment, across a change of the clocks", () => {
    expect(momentOf("2026-11-21", "09:30", "UTC")).toBe(Date.UTC(2026, 10, 21, 9, 30));
    expect(momentOf("2026-11-21", "09:30", "America/Los_Angeles")).toBe(Date.UTC(2026, 10, 21, 17, 30));
    // Summer time in London: 09:30 there is 08:30 UTC.
    expect(momentOf("2026-07-04", "09:30", "Europe/London")).toBe(Date.UTC(2026, 6, 4, 8, 30));
    // The morning the clocks go back in New Zealand (5 April 2026).
    expect(momentOf("2026-04-05", "12:00", "Pacific/Auckland")).toBe(Date.UTC(2026, 3, 5, 0, 0));
  });

  it("add days by the calendar", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
  });
});
