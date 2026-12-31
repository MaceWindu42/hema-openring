// Small helpers shared by every address under /api.
import { z } from "zod";
import { noteServerError } from "./usage-counts";

// An error whose message is safe and useful to show to the person using
// the screen.
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const noStore = { "Cache-Control": "no-store" };

export function ok(data: unknown, init?: { status?: number; headers?: Record<string, string> }): Response {
  return Response.json(data, { status: init?.status ?? 200, headers: { ...noStore, ...init?.headers } });
}

export function fail(status: number, message: string, headers?: Record<string, string>): Response {
  return Response.json({ error: message }, { status, headers: { ...noStore, ...headers } });
}

// Wraps a handler so that every failure comes back as a short message in
// plain words instead of a crash page.
export function route<Args extends unknown[]>(
  handler: (request: Request, ...args: Args) => Promise<Response>,
): (request: Request, ...args: Args) => Promise<Response> {
  return async (request, ...args) => {
    try {
      return await handler(request, ...args);
    } catch (error) {
      if (error instanceof HttpError) return fail(error.status, error.message);
      if (error instanceof z.ZodError) {
        const first = error.issues[0];
        return fail(400, first ? first.message : "Some of what was sent could not be read.");
      }
      console.error("[api]", request.method, new URL(request.url).pathname, error);
      noteServerError(request.method, new URL(request.url).pathname, error);
      return fail(500, "Something went wrong on the server. Try again.");
    }
  };
}

// Refuses requests that change something when they come from another site.
// A browser always says where such a request came from.
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {
    originHost = null;
  }
  if (!host || originHost !== host) {
    throw new HttpError(403, "This request came from another site and was refused.");
  }
}

const MAX_JSON_BYTES = 512 * 1024;

export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) throw new HttpError(413, "That is too much to send in one go.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "What was sent could not be read.");
  }
  return schema.parse(body);
}

// Reads the positive whole number in an address such as /api/rings/3/board.
export function ringNumberFrom(value: string): number {
  if (!/^[1-9][0-9]{0,2}$/.test(value)) throw new HttpError(404, "There is no ring with that number.");
  return Number(value);
}

// Set for every request by real-address.ts, so a visitor cannot choose it.
export function clientAddress(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
