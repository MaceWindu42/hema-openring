import { describe, expect, it } from "vitest";
import { utcOffsetMinutes } from "./utc-offset";

describe("a zone's distance from UTC", () => {
  const winter = Date.UTC(2026, 10, 29, 19, 5, 30);
  const summer = Date.UTC(2026, 6, 1, 12, 0, 0);

  it("is negative west of Greenwich and positive east of it", () => {
    expect(utcOffsetMinutes(winter, "America/New_York")).toBe(-300);
    expect(utcOffsetMinutes(winter, "Europe/Berlin")).toBe(60);
    expect(utcOffsetMinutes(winter, "UTC")).toBe(0);
  });

  it("follows summer time", () => {
    expect(utcOffsetMinutes(summer, "America/New_York")).toBe(-240);
    expect(utcOffsetMinutes(summer, "Europe/London")).toBe(60);
  });

  it("handles zones a part of an hour away, and across midnight", () => {
    expect(utcOffsetMinutes(winter, "Asia/Kolkata")).toBe(330);
    expect(utcOffsetMinutes(Date.UTC(2026, 10, 29, 23, 30), "Pacific/Auckland")).toBe(780);
    expect(utcOffsetMinutes(Date.UTC(2026, 10, 29, 2, 0), "America/Los_Angeles")).toBe(-480);
  });
});
