// A short "nothing new" answer for pages that ask for the same picture every
// few seconds, such as the organiser desk.
//
// The answer carries an ETag: a fingerprint of everything in it except the
// server's clock ("serverNow"), which changes on every request. A page
// that sends that fingerprint back (If-None-Match) while nothing else has
// changed gets a 304 with no body, and the server's time in X-Server-Time
// so it can keep its clocks right. A desk sitting idle then costs a few
// hundred bytes every few seconds instead of the whole picture.
import crypto from "node:crypto";

const noStore = { "Cache-Control": "no-store" };

export function fingerprint(data: Record<string, unknown>): string {
  const { serverNow: _ignored, ...rest } = data;
  void _ignored;
  return `"${crypto.createHash("sha1").update(JSON.stringify(rest)).digest("hex").slice(0, 24)}"`;
}

export function jsonOrNotModified(request: Request, data: Record<string, unknown>, now = Date.now()): Response {
  const etag = fingerprint(data);
  const headers = { ...noStore, ETag: etag, "X-Server-Time": String(now) };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return Response.json(data, { status: 200, headers });
}
