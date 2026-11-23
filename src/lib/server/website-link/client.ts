// Talking to the club website: one request at a time, always started from
// here (the website never calls the hall, section 2 of the agreement).
//
// The access code goes in the Authorization header and nowhere else: never
// in an address, a log line or a message. Every problem comes back as a
// LinkError whose message is written here in plain words, so nothing the
// request carried can end up on a screen.
import { APP_NAME } from "@/lib/app";
import { errorAnswer } from "@/lib/website-link/contract";

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface LinkTarget {
  baseUrl: string;
  accessCode: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

export type LinkErrorKind =
  | "offline"
  | "timeout"
  | "redirect"
  | "unauthenticated"
  | "notFound"
  | "version"
  | "rateLimited"
  | "tooLarge"
  | "invalid"
  | "server";

export class LinkError extends Error {
  constructor(
    public kind: LinkErrorKind,
    message: string,
    public status: number | null = null,
    public retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = "LinkError";
  }
}

// Answers bigger than this are not read: no entrant list comes near it.
const MAX_ANSWER_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

export interface LinkAnswer {
  status: number;
  etag: string | null;
  text: string;
  json: unknown;
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ANSWER_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new LinkError("version", "The website sent far more than expected, so it was not read.");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function retryAfter(response: Response, json: unknown): number | null {
  const header = Number(response.headers.get("retry-after"));
  if (Number.isFinite(header) && header >= 0) return Math.min(header, 3600);
  const parsed = errorAnswer.safeParse(json);
  const seconds = parsed.success ? parsed.data.error.details?.retryAfterSeconds : null;
  return typeof seconds === "number" && seconds >= 0 ? Math.min(seconds, 3600) : null;
}

// One request. "etag" asks for "304 Not Modified" when nothing changed.
export async function callWebsite(target: LinkTarget, method: "GET" | "PUT", path: string, options: { body?: unknown; etag?: string | null } = {}): Promise<LinkAnswer> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${target.accessCode}`,
    Accept: "application/json",
    "User-Agent": `${APP_NAME} scoring link`,
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.etag) headers["If-None-Match"] = options.etag;
  const doFetch = target.fetch ?? (globalThis.fetch as FetchLike);
  let response: Response;
  try {
    response = await doFetch(`${target.baseUrl}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(target.timeoutMs ?? TIMEOUT_MS),
    });
  } catch (problem) {
    const name = problem instanceof Error ? problem.name : "";
    if (name === "TimeoutError" || name === "AbortError") throw new LinkError("timeout", "The website did not answer in time. The connection may be slow or down.");
    throw new LinkError("offline", "Could not reach the website. Check the address, and that this computer has an internet connection.");
  }

  const status = response.status;
  if (status === 304) return { status, etag: response.headers.get("etag"), text: "", json: null };
  if (status >= 300 && status < 400) {
    await response.body?.cancel().catch(() => undefined);
    throw new LinkError("redirect", "The website sent the request to another address. Type the website's own https address, exactly as it is.", status);
  }
  let text = "";
  try {
    text = await readCapped(response);
  } catch (problem) {
    if (problem instanceof LinkError) throw problem;
    throw new LinkError("offline", "The connection to the website dropped part way through an answer.");
  }
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  const code = errorAnswer.safeParse(json).success ? (json as { error: { code: string } }).error.code : null;

  if (status >= 200 && status < 300) {
    if (json === null) throw new LinkError("version", "The website answered, but not in the way the scoring link expects. Check the address: it may not be a website that has the scoring link, version 1.", status);
    return { status, etag: response.headers.get("etag"), text, json };
  }
  if (status === 401) throw new LinkError("unauthenticated", "The website did not accept the access code. Check that it was copied whole, or make a new code on the website and put it in here.", status);
  if (status === 404 && code === "not_found") throw new LinkError("notFound", "The website says this tournament no longer exists. Check with the website's organisers.", status);
  if (status === 404 || status === 405 || status === 410 || (status === 400 && code === null)) {
    throw new LinkError("version", "The website answered, but not as a scoring link, version 1. Check the address, or the website may speak a different version.", status);
  }
  if (status === 429) {
    const seconds = retryAfter(response, json);
    throw new LinkError("rateLimited", `The website asked for fewer requests${seconds === null ? "" : `, for ${Math.ceil(seconds)} seconds`}. Sending carries on by itself after that.`, status, seconds);
  }
  if (status === 413) throw new LinkError("tooLarge", "The website said a send was too large. Smaller sends are being tried.", status);
  if (status === 400) throw new LinkError("invalid", "The website could not read what was sent.", status);
  if (status >= 500) throw new LinkError("server", `The website had a problem of its own (error ${status}). Sending tries again by itself.`, status);
  throw new LinkError("version", `The website gave an answer the scoring link does not expect (error ${status}).`, status);
}
