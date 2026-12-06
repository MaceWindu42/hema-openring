// How the event writes clock times: in its own time zone, never the
// device's, and on the 12-hour clock with am and pm ("3:01 pm", the
// default) or the 24-hour clock ("15:01"), as the organiser chose on the
// desk. A ring station in Reno ran on UTC and said "resting until 03:01" at
// 7 pm: the ring now writes the time from the ring's picture, which says
// the event's zone and clock.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { clockAt, clockText, ownTimeZone, setShownHour24, setShownTimeZone, timeOfDayText } from "./event-days";
import { clockTime, restLengthText, restingText, restSoFarText } from "./queue";

afterEach(() => {
  setShownTimeZone(undefined);
  setShownHour24(false);
});

describe("a time of day", () => {
  it("is on the 12-hour clock with am and pm by default", () => {
    expect(timeOfDayText(15, 1)).toBe("3:01 pm");
    expect(timeOfDayText(9, 5)).toBe("9:05 am");
    expect(timeOfDayText(12, 0)).toBe("12:00 pm");
    expect(timeOfDayText(0, 5)).toBe("12:05 am");
    expect(timeOfDayText(23, 59)).toBe("11:59 pm");
  });

  it("is on the 24-hour clock when the event says so", () => {
    expect(timeOfDayText(15, 1, true)).toBe("15:01");
    expect(timeOfDayText(0, 5, true)).toBe("00:05");
    expect(timeOfDayText(9, 30, true)).toBe("09:30");
  });

  it("has a plain space before am and pm, never a narrow one, in lower case", () => {
    for (const text of [timeOfDayText(15, 1), clockAt(Date.UTC(2026, 10, 21, 22, 1), "America/Los_Angeles")]) {
      expect(text).toMatch(/^\d{1,2}:\d{2} [ap]m$/);
      expect(text).not.toMatch(/[  ]/);
    }
  });

  it("kept as text, such as when the hall closes, is written the event's way", () => {
    expect(clockText("18:30")).toBe("6:30 pm");
    expect(clockText("09:30")).toBe("9:30 am");
    expect(clockText("18:30", true)).toBe("18:30");
    expect(clockText("")).toBe("");
    expect(clockText("soon")).toBe("soon");
    setShownHour24(true);
    expect(clockText("18:30")).toBe("18:30");
  });

  it("follows the clock the desk was told, as the zone does", () => {
    const at = Date.UTC(2026, 10, 25, 18, 30);
    setShownTimeZone("America/Los_Angeles");
    expect(clockTime(at)).toBe("10:30 am");
    setShownHour24(true);
    expect(clockTime(at)).toBe("10:30");
    // A page outside the desk passes the event's own.
    expect(clockTime(at, { zone: "Europe/London", hour24: false })).toBe("6:30 pm");
  });
});

describe("resting until, on a ring station that runs on UTC", () => {
  const before = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "UTC";
  });
  afterAll(() => {
    process.env.TZ = before;
  });

  // The rest ends at 03:01 UTC on 22 November 2026: 7:01 pm on the 21st in
  // Reno (Pacific time).
  const UNTIL = Date.UTC(2026, 10, 22, 3, 1);
  const rest = { name: "Rowan Pike", until: UNTIL };

  it("shows the event's Pacific time, not the station's own", () => {
    expect(restingText(rest, 0, { zone: "America/Los_Angeles", hour24: false })).toBe("Rowan Pike is resting until 7:01 pm");
    expect(restingText(rest, 0, { zone: "America/Los_Angeles", hour24: true })).toBe("Rowan Pike is resting until 19:01");
  });

  it("was the station's own UTC time when nothing said the event's zone", () => {
    // Only meaningful where this test can move the computer's zone.
    if (ownTimeZone() !== "UTC") return;
    expect(restingText(rest)).toBe("Rowan Pike is resting until 3:01 am");
  });

  it("moves the time onto this device's clock first, then writes it in the event's zone", () => {
    // This device's clock is 2 minutes behind the server's.
    expect(restingText(rest, 2 * 60_000, { zone: "America/Los_Angeles", hour24: false })).toBe("Rowan Pike is resting until 6:59 pm");
  });
});

describe("how much rest a fighter has had", () => {
  it("is said in whole minutes of the event's rest time", () => {
    const until = 1_000_000_000;
    expect(restSoFarText({ name: "Rowan Pike", until }, 300, until - 2 * 60_000)).toBe("Rowan Pike has rested 3 minutes of the 5 minutes the event gives between fights");
    expect(restSoFarText({ name: "Rowan Pike", until }, 300, until - 4 * 60_000 - 30_000)).toBe("Rowan Pike has rested less than a minute of the 5 minutes the event gives between fights");
    expect(restSoFarText({ name: "Rowan Pike", until }, 270, until - 60_000)).toBe("Rowan Pike has rested 3 minutes of the 4 minutes 30 seconds the event gives between fights");
    expect(restLengthText(60_000)).toBe("1 minute");
    expect(restLengthText(61_000)).toBe("1 minute 1 second");
  });
});
