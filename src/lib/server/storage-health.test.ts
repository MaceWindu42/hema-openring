import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { POLL_BOUNDS, pollWaitMs } from "@/lib/poll-hint";
import { forgetStorageHealth, noteStallMs, noteWriteMs, pollHeaders, probeOnce, SLOW_WRITE_MS, storageHealth, suggestedPollMs, WINDOW } from "./storage-health";

afterEach(() => forgetStorageHealth());

describe("how quickly the server's storage writes", () => {
  it("counts as fast before anything has been timed", () => {
    expect(storageHealth()).toEqual({ storage: "fast", writeMs: null, stallMs: null });
    expect(pollHeaders("score")).toEqual({ "X-Poll-Ms": "2000" });
  });

  it("is fast on a drive that writes in a few milliseconds", () => {
    for (let i = 0; i < WINDOW; i += 1) noteWriteMs(2 + (i % 3));
    expect(storageHealth().storage).toBe("fast");
    expect(suggestedPollMs("board")).toBe(POLL_BOUNDS.board.fastMs);
  });

  it("is slow on a stick, and asks every kind of screen to wait longer", () => {
    for (let i = 0; i < WINDOW; i += 1) noteWriteMs(i % 2 === 0 ? 5 : 400);
    expect(storageHealth()).toEqual({ storage: "slow", writeMs: 400, stallMs: null });
    expect(suggestedPollMs("score")).toBe(3000);
    expect(suggestedPollMs("board")).toBe(3000);
    expect(suggestedPollMs("overview")).toBe(3000);
    expect(suggestedPollMs("live")).toBe(15_000);
    expect(suggestedPollMs("desk")).toBe(12_000);
    expect(pollHeaders("board")).toEqual({ "X-Poll-Ms": "3000" });
  });

  it("is not called slow for one odd write", () => {
    for (let i = 0; i < WINDOW - 1; i += 1) noteWriteMs(3);
    noteWriteMs(2000);
    expect(storageHealth().storage).toBe("fast");
  });

  it("is slow while the server was held up for a second or more, even with quick writes", () => {
    for (let i = 0; i < WINDOW; i += 1) noteWriteMs(3);
    noteStallMs(40);
    expect(storageHealth().storage).toBe("fast");
    noteStallMs(4000);
    expect(storageHealth()).toMatchObject({ storage: "slow", stallMs: 4000 });
    for (let i = 0; i < WINDOW; i += 1) noteStallMs(30);
    expect(storageHealth()).toMatchObject({ storage: "fast", stallMs: 30 });
  });

  it("recovers by itself once the storage is quick again", () => {
    for (let i = 0; i < WINDOW; i += 1) noteWriteMs(SLOW_WRITE_MS * 10);
    expect(storageHealth().storage).toBe("slow");
    for (let i = 0; i < WINDOW; i += 1) noteWriteMs(3);
    expect(storageHealth().storage).toBe("fast");
  });

  it("times a real small write", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-probe-"));
    const ms = await probeOnce(folder);
    expect(ms).not.toBeNull();
    expect(ms as number).toBeGreaterThanOrEqual(0);
    expect(await probeOnce(path.join(folder, "missing", "deeper"))).toBeNull();
  });
});

describe("a screen following the server's suggested wait", () => {
  it("keeps within its own bounds", () => {
    expect(pollWaitMs("score", null)).toBe(2000);
    expect(pollWaitMs("score", "3000")).toBe(3000);
    // A scorekeeper never waits more than 3 seconds, whatever it is told.
    expect(pollWaitMs("score", "60000")).toBe(3000);
    expect(pollWaitMs("board", "100")).toBe(1000);
    expect(pollWaitMs("board", "nonsense")).toBe(1000);
    expect(pollWaitMs("live", "15000")).toBe(15_000);
    expect(pollWaitMs("overview", "4000")).toBe(3000);
  });
});
