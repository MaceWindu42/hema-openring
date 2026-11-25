// The ring station update the server holds, as ring stations fetch it:
//
//   GET /station-update/manifest       the signed manifest (version, and
//                                      the SHA-256 of kiosk.tar.gz). The
//                                      station says who it is and which
//                                      version it has (?station=NAME&
//                                      version=V), and the answer says in
//                                      X-OpenRing-Busy whether a match is
//                                      running on a ring scored from that
//                                      station, so it never updates then.
//   GET /station-update/manifest.sig   the manifest's Ed25519 signature
//   GET /station-update/kiosk.tar.gz   the station's files
//
// Over the plain address and the secure one alike, with no sign-in: the
// files are public, and the station checks the signature against the key
// built into it before it installs anything. See installer/README.md.
import fs from "node:fs";
import { getDb } from "./db";
import { clientAddress } from "./http";
import { noteStation, ringsAtAddress, stationFile } from "./updates";

const NONE = "This server holds no ring station update.\n";

function notFound(): Response {
  return new Response(NONE, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

function read(name: "manifest" | "manifest.sig" | "kiosk.tar.gz", maxBytes: number): Buffer | null {
  try {
    const file = stationFile(name);
    // Only known when the app runs, so the build tool must not trace it.
    const stat = fs.statSync(/*turbopackIgnore: true*/ file);
    if (!stat.isFile() || stat.size > maxBytes) return null;
    return fs.readFileSync(/*turbopackIgnore: true*/ file);
  } catch {
    return null;
  }
}

// True when a match has started, and is not finished, on a ring a
// scorekeeper page at this address has been scoring.
export async function stationBusy(address: string): Promise<boolean> {
  const rings = ringsAtAddress(address);
  if (rings.length === 0) return false;
  try {
    const db = await getDb();
    const running = await db.match.findFirst({
      where: { status: "queued", startedAt: { not: null }, ring: { number: { in: rings } } },
      select: { id: true },
    });
    return running !== null;
  } catch {
    // When in doubt, a station waits for its next look.
    return true;
  }
}

export async function manifestResponse(request: Request): Promise<Response> {
  const manifest = read("manifest", 16 * 1024);
  const address = clientAddress(request);
  const query = new URL(request.url).searchParams;
  noteStation({ name: query.get("station") ?? "", version: query.get("version") ?? "", address });
  if (!manifest) return notFound();
  const busy = await stationBusy(address);
  return new Response(new Uint8Array(manifest), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-OpenRing-Busy": busy ? "yes" : "no",
    },
  });
}

export function fileResponse(name: "manifest.sig" | "kiosk.tar.gz"): Response {
  const bytes = read(name, 20 * 1024 * 1024);
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": name === "manifest.sig" ? "application/octet-stream" : "application/gzip",
      "Content-Length": String(bytes.length),
      "Cache-Control": "no-store",
    },
  });
}
