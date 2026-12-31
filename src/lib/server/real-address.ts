// Which address a request really came from.
//
// The app reads the visitor's address from the X-Forwarded-For header (see
// clientAddress in http.ts): Next.js fills it in from the connection, but
// only when the request does not already carry one. So anybody could write
// their own, and count as someone new on every try at a password, or as a
// ring station.
//
// This sets the header for every request before Next.js sees it. A request
// from Caddy, in front of the app for the secure address, keeps the address
// Caddy saw. Any other gets the address of the connection itself.
//
// Caddy is known by a key, not by its address: behind Docker, some visitors
// come from the same address as Caddy does. caddy-run (docker/https) makes a
// new key at each start and leaves it where the app can read it, next to the
// certificate. It is never served: /certificate offers named files only.
import crypto from "node:crypto";
import diagnostics from "node:diagnostics_channel";
import fs from "node:fs";
import type { IncomingMessage } from "node:http";
import path from "node:path";
import { certificateFile } from "./certificate";

const KEY_HEADER = "x-openring-proxy-key";
const READ_AGAIN_MS = 1000;

let kept: { key: string; at: number } | null = null;

function proxyKey(now: number): string {
  if (kept && now - kept.at < READ_AGAIN_MS) return kept.key;
  let key = "";
  try {
    key = fs.readFileSync(/*turbopackIgnore: true*/ path.join(path.dirname(certificateFile()), "proxy-key"), "utf8").trim();
  } catch {
    // No secure address on this server.
  }
  kept = { key: /^[0-9a-f]{64}$/.test(key) ? key : "", at: now };
  return kept.key;
}

function isProxy(given: string | string[] | undefined, now: number): boolean {
  if (typeof given !== "string" || !/^[0-9a-f]{64}$/.test(given)) return false;
  const key = proxyKey(now);
  return key !== "" && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
}

export function setRealAddress(request: Pick<IncomingMessage, "headers" | "socket">, now = Date.now()): void {
  const headers = request.headers;
  // The last one is what Caddy itself wrote.
  const forwarded = isProxy(headers[KEY_HEADER], now) ? String(headers["x-forwarded-for"] ?? "").split(",").at(-1)?.trim() : "";
  delete headers[KEY_HEADER];
  headers["x-forwarded-for"] = forwarded || request.socket.remoteAddress || "unknown";
}

// Node.js announces every request here before the server handles it.
export function startRealAddresses(): void {
  const holder = globalThis as unknown as { __openringRealAddresses?: boolean };
  if (holder.__openringRealAddresses) return;
  holder.__openringRealAddresses = true;
  diagnostics.subscribe("http.server.request.start", (message) => setRealAddress((message as { request: IncomingMessage }).request));
}

// Forgets the key it read. For tests.
export function forgetProxyKey(): void {
  kept = null;
}
