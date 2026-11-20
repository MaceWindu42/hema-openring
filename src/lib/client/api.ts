// Calls the server from a page. Addresses are always relative, so a page
// talks to whichever server it was loaded from and no host name is ever
// written into the code.

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    // True when there was no answer at all (no network, or the server is off).
    public offline: boolean,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000);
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
    throw new ApiError("The server did not answer. Check the connection and try again.", 0, true);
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
