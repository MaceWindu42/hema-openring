// Ring devices: admitting a screen with the event code, and letting it claim
// a ring or the overview.
import type { Device } from "@/generated/prisma/client";
import type { DeviceInfo } from "@/lib/ring-types";
import { deviceFromRequest, getTournament, organiserFromRequest } from "./auth";
import type { Db } from "./db";
import { normaliseCode } from "./desk";
import { HttpError } from "./http";

// "Chrome on Linux" from a browser's description of itself.
export function describeBrowser(userAgent: string): string {
  const system = /Android/i.test(userAgent)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(userAgent)
      ? "iPhone or iPad"
      : /Windows/i.test(userAgent)
        ? "Windows"
        : /Mac OS X|Macintosh/i.test(userAgent)
          ? "Mac"
          : /CrOS/i.test(userAgent)
            ? "Chromebook"
            : /Linux/i.test(userAgent)
              ? "Linux"
              : "";
  const browser = /Edg\//i.test(userAgent)
    ? "Edge"
    : /Firefox\//i.test(userAgent)
      ? "Firefox"
      : /Chrome\/|Chromium\//i.test(userAgent)
        ? "Chrome"
        : /Safari\//i.test(userAgent)
          ? "Safari"
          : "";
  if (browser && system) return `${browser} on ${system}`;
  return browser || system || "";
}

async function nextLabel(db: Db, userAgent: string): Promise<string> {
  const labels = new Set((await db.device.findMany({ select: { label: true } })).map((row) => row.label.split(",")[0]));
  let number = 1;
  while (labels.has(`Screen ${number}`)) number += 1;
  const browser = describeBrowser(userAgent);
  return browser ? `Screen ${number}, ${browser}` : `Screen ${number}`;
}

// Admits this browser as a ring device. It needs the right event code,
// unless the organiser is signed in on it. Returns the device row.
export async function registerDevice(
  db: Db,
  request: Request,
  code: string | undefined,
): Promise<{ device: Device; isNew: boolean } | "wrong code"> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");

  const existing = await deviceFromRequest(request);
  if (existing) return { device: existing, isNew: false };

  const organiser = await organiserFromRequest(request);
  if (!organiser && (!code || normaliseCode(code) !== tournament.eventCode)) return "wrong code";

  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 200);
  const device = await db.device.create({
    data: { label: await nextLabel(db, userAgent), userAgent, codeEpoch: tournament.codeEpoch },
  });
  return { device, isNew: true };
}

export async function claimRole(
  db: Db,
  device: Device,
  input: { role: "ring" | "overview" | "none"; ringNumber?: number },
): Promise<Device> {
  const tournament = await getTournament(db);
  if (!tournament) throw new HttpError(409, "The event has not been set up yet.");
  if (input.role === "ring") {
    const ringNumber = input.ringNumber ?? 0;
    if (!Number.isInteger(ringNumber) || ringNumber < 1 || ringNumber > tournament.ringCount) {
      throw new HttpError(400, "There is no ring with that number. Ask the organiser how many rings are set.");
    }
    return db.device.update({
      where: { id: device.id },
      data: { role: "ring", ringNumber, claimedAt: new Date(), lastSeenAt: new Date() },
    });
  }
  return db.device.update({
    where: { id: device.id },
    data: { role: input.role, ringNumber: null, claimedAt: input.role === "overview" ? new Date() : null },
  });
}

// What a screen needs to know about itself when it starts up.
export async function deviceInfo(db: Db, request: Request): Promise<DeviceInfo> {
  const tournament = await getTournament(db);
  if (!tournament) {
    return {
      setUp: false,
      tournamentName: null,
      ringCount: 0,
      admitted: false,
      organiser: false,
      device: null,
      serverNow: Date.now(),
    };
  }
  const [device, organiser] = await Promise.all([deviceFromRequest(request), organiserFromRequest(request)]);
  return {
    setUp: true,
    tournamentName: tournament.name,
    ringCount: tournament.ringCount,
    admitted: device !== null,
    organiser: organiser !== null,
    device: device
      ? {
          id: device.id,
          label: device.label,
          role: device.role as "none" | "ring" | "overview",
          ringNumber: device.ringNumber,
        }
      : null,
    serverNow: Date.now(),
  };
}
