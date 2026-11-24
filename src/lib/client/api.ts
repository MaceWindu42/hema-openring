// Calls the server from a page. Addresses are always relative, so a page
// talks to whichever server it was loaded from and no host name is ever
// written into the code.

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    // True when there was no answer at all (no network, or the server is off).
    public offline: boolean,
    // True when a heavy action gave up waiting: the server may well finish it.
    public timedOut = false,
  ) {
    super(message);
  }
}

// How long an ordinary request waits. The frequent ones (keeping a page
// fresh, the scorekeeper's sends, which have their own offline queue) want
// to give up quickly.
export const DEFAULT_TIMEOUT_MS = 10_000;
// How long a heavy one-off action waits: setup, the made-up tournament, the
// people import, drawing pools, making brackets, the website link. On a
// server running from a slow USB stick these can take well over 10 seconds.
export const HEAVY_TIMEOUT_MS = 120_000;

export const NO_ANSWER = "The server did not answer. Check the connection and try again.";
export const TAKING_LONGER = "The server is taking longer than usual. Wait a moment, then reload the page to see whether it finished.";

export async function api<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown; timeoutMs?: number; heavy?: boolean } = {},
): Promise<T> {
  const controller = new AbortController();
  let gaveUp = false;
  const timer = setTimeout(
    () => {
      gaveUp = true;
      controller.abort();
    },
    options.timeoutMs ?? (options.heavy ? HEAVY_TIMEOUT_MS : DEFAULT_TIMEOUT_MS),
  );
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    // A heavy action that ran out of time has probably reached the server,
    // which is still working on it: saying it "did not answer" would be wrong.
    if (gaveUp && options.heavy) throw new ApiError(TAKING_LONGER, 0, true, true);
    throw new ApiError(NO_ANSWER, 0, true);
  } finally {
    clearTimeout(timer);
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message =
      data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : "Something went wrong. Try again.";
    throw new ApiError(message, response.status, false);
  }
  return data as T;
}

// Keys for what a ring screen keeps on the device itself.
export const storageKeys = {
  queue: (ringNumber: number) => `openring.ring.${ringNumber}.queue`,
  snapshot: (ringNumber: number) => `openring.ring.${ringNumber}.snapshot`,
};

// How many entries are still waiting on this device for a ring.
export function waitingCount(ringNumber: number): number {
  try {
    const text = window.localStorage.getItem(storageKeys.queue(ringNumber));
    const list: unknown = text ? JSON.parse(text) : [];
    return Array.isArray(list) ? list.length : 0;
  } catch {
    return 0;
  }
}
