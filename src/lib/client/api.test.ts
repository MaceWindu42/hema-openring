// How long a page waits for the server, and what it says when it gives up.
// On a server running from a slow USB stick, setup and the other heavy
// actions take well over the usual 10 seconds.
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, DEFAULT_TIMEOUT_MS, HEAVY_TIMEOUT_MS, NO_ANSWER, TAKING_LONGER, api } from "./api";

// A server that never answers: the request only ends when it is given up.
function silentServer() {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_path: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    ),
  );
}

// Waits for the request to end, noting when, in fake time.
async function endsAfter(request: Promise<unknown>, stepMs: number, limitMs: number): Promise<{ ms: number; error: unknown }> {
  let ended: { error: unknown } | null = null;
  request.then(
    () => (ended = { error: null }),
    (error: unknown) => (ended = { error }),
  );
  for (let ms = 0; ms <= limitMs; ms += stepMs) {
    await vi.advanceTimersByTimeAsync(stepMs);
    if (ended) return { ms: ms + stepMs, ...(ended as { error: unknown }) };
  }
  throw new Error("The request never ended");
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("waiting for the server", () => {
  it("gives up on an ordinary request after 10 seconds and says the server did not answer", async () => {
    silentServer();
    const { ms, error } = await endsAfter(api("/api/desk"), 1000, 30_000);
    expect(ms).toBe(DEFAULT_TIMEOUT_MS);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(NO_ANSWER);
    expect((error as ApiError).timedOut).toBe(false);
  });

  it("waits two minutes for a heavy action, then says it is taking longer rather than that nothing answered", async () => {
    silentServer();
    const { ms, error } = await endsAfter(api("/api/setup", { body: {}, heavy: true }), 1000, 300_000);
    expect(ms).toBe(HEAVY_TIMEOUT_MS);
    expect(HEAVY_TIMEOUT_MS).toBeGreaterThanOrEqual(120_000);
    expect((error as ApiError).message).toBe(TAKING_LONGER);
    expect((error as ApiError).message).toMatch(/reload the page to see whether it finished/);
    expect((error as ApiError).timedOut).toBe(true);
  });

  it("still says the server did not answer when a heavy action finds no server at all", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    const error = await api("/api/setup", { body: {}, heavy: true }).catch((problem: unknown) => problem);
    expect((error as ApiError).message).toBe(NO_ANSWER);
    expect((error as ApiError).timedOut).toBe(false);
  });

  it("keeps a timeout given by the page", async () => {
    silentServer();
    const { ms } = await endsAfter(api("/api/desk", { timeoutMs: 5000 }), 1000, 30_000);
    expect(ms).toBe(5000);
  });

  it("passes on the server's own words when it refuses", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: "Sign in instead." }), { status: 409 }))));
    const error = await api("/api/setup", { body: {}, heavy: true }).catch((problem: unknown) => problem);
    expect(error).toMatchObject({ message: "Sign in instead.", status: 409, offline: false });
  });
});

describe("which requests are heavy", () => {
  const source = (file: string) => fs.readFileSync(path.resolve(import.meta.dirname, "../../components", file), "utf8");

  it("gives the one-off actions the long wait: setup, the desk's actions, pools and brackets, the import, the planner, the website link", () => {
    expect(source("setup/SetupForm.tsx")).toMatch(/"\/api\/setup", \{[\s\S]{0,200}heavy: true/);
    for (const file of ["desk/use-desk.tsx", "desk/DivisionPage.tsx", "desk/Planner.tsx", "desk/WebsiteLink.tsx"]) {
      expect(source(file), file).toMatch(/\{ body, heavy: true \}/);
    }
    expect(source("desk/People.tsx").match(/heavy: true/g)).toHaveLength(2);
  });

  it("keeps the requests that keep pages fresh short, so a page notices quickly that the server is gone", () => {
    for (const file of ["desk/use-desk.tsx", "desk/DivisionPage.tsx", "desk/Planner.tsx", "desk/WebsiteLink.tsx"]) {
      // api(path, { timeoutMs }), or poll(path, etag, { timeoutMs }) for a
      // page that sends back the fingerprint of what it has.
      const polls = source(file).match(/(?:api<[^>]*>\([^,]+|poll<[^>]*>\([^,]+, [^,]+), \{ timeoutMs: (\d+) \}\)/g) ?? [];
      expect(polls.length, file).toBeGreaterThan(0);
      for (const poll of polls) expect(Number(/timeoutMs: (\d+)/.exec(poll)?.[1]), file).toBeLessThanOrEqual(DEFAULT_TIMEOUT_MS);
    }
  });
});
