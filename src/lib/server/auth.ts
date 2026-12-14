// Who is asking: the organiser, a check-in helper, a ring device, or anyone
// at all.
//
// Organiser pages need the organiser sign-in. A check-in helper signs in the
// same way but may only do check-in and gear and read Today: every desk
// address is organisers only unless it asks for requireDeskUser instead of
// requireOrganiser. Scoring needs a device that entered the event code.
// Scoreboards are open to anyone on the network. Both sign-ins are a signed
// cookie that page scripts cannot read.
import type { Device, Tournament } from "@/generated/prisma/client";
import { HELPER_REFUSED, ORGANISER_ROLE, staffRole, type StaffRole } from "@/lib/staff-roles";
import { getDb, type DbOrTx } from "./db";
import { HttpError, clientAddress } from "./http";
import { deviceSeenAt, noteDeviceSeen, noteJoinedAddress, noteRingSeen } from "./presence";
import { getSecret } from "./secret";
import { signToken, verifyToken } from "./tokens";
import { noteRingAddress } from "./updates";

export const ORGANISER_COOKIE = "openring_organiser";
export const DEVICE_COOKIE = "openring_device";

const ORGANISER_DAYS = 7;
const DEVICE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

function cookieHeader(name: string, value: string, maxAgeSeconds: number): string {
  // No "Secure" flag: the app is used over plain http on a private network.
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

// "epoch" is the organiser's signInEpoch: the cookie stops working once the
// password is changed or reset, or the organiser is removed.
export function organiserCookie(staffId: string, epoch = 0, now = Date.now()): string {
  const token = signToken({ t: "org", id: staffId, exp: now + ORGANISER_DAYS * DAY_MS, e: epoch }, getSecret());
  return cookieHeader(ORGANISER_COOKIE, token, ORGANISER_DAYS * 24 * 60 * 60);
}

export function deviceCookie(deviceId: string, now = Date.now()): string {
  const token = signToken({ t: "dev", id: deviceId, exp: now + DEVICE_DAYS * DAY_MS }, getSecret());
  return cookieHeader(DEVICE_COOKIE, token, DEVICE_DAYS * 24 * 60 * 60);
}

export function clearCookie(name: string): string {
  return cookieHeader(name, "", 0);
}

export async function getTournament(db: DbOrTx): Promise<Tournament | null> {
  return db.tournament.findUnique({ where: { id: "main" } });
}

// Someone signed in at the desk: an organiser or a check-in helper. The role
// is read from the data file on every request, so a change of role counts
// at once.
export interface DeskUser {
  id: string;
  name: string;
  role: StaffRole;
}

// Whoever is signed in at the desk for a cookie value, whatever their role,
// or null. Only for what a check-in helper may do too.
export async function deskUserFromToken(token: string | null | undefined): Promise<DeskUser | null> {
  const data = verifyToken(token, getSecret());
  if (!data || data.t !== "org") return null;
  const db = await getDb();
  const staff = await db.staff.findUnique({ where: { id: data.id } });
  if (!staff || staff.signInEpoch !== (data.e ?? 0)) return null;
  return { id: staff.id, name: staff.name, role: staffRole(staff.role) };
}

// The signed-in organiser for a cookie value, or null. A check-in helper's
// sign-in does not count here.
export async function organiserFromToken(token: string | null | undefined): Promise<DeskUser | null> {
  const user = await deskUserFromToken(token);
  return user && user.role === ORGANISER_ROLE ? user : null;
}

// The ring device for a cookie value, or null. A device stops counting when
// the event code has been changed since it entered the code.
export async function deviceFromToken(token: string | null | undefined, touch = true): Promise<Device | null> {
  const data = verifyToken(token, getSecret());
  if (!data || data.t !== "dev") return null;
  const db = await getDb();
  const [device, tournament] = await Promise.all([db.device.findUnique({ where: { id: data.id } }), getTournament(db)]);
  if (!device || !tournament || device.codeEpoch !== tournament.codeEpoch) return null;
  // Note that the device is alive. This is kept in memory, never written
  // to the data file: see presence.ts.
  if (touch) noteDeviceSeen(device.id);
  return { ...device, lastSeenAt: new Date(deviceSeenAt(device)) };
}

export function organiserFromRequest(request: Request) {
  return organiserFromToken(readCookie(request, ORGANISER_COOKIE));
}

export function deskUserFromRequest(request: Request) {
  return deskUserFromToken(readCookie(request, ORGANISER_COOKIE));
}

export async function deviceFromRequest(request: Request, touch = true) {
  const device = await deviceFromToken(readCookie(request, DEVICE_COOKIE), touch);
  // A ring station's own program finds out from this which screen it is,
  // and that it has joined the event (see stations.ts). In memory only.
  if (device && touch) noteJoinedAddress(clientAddress(request), device.id, device.codeEpoch);
  return device;
}

// The default for every desk address: organisers only. Nobody signed in is
// a 401 (the page goes to sign in), a check-in helper a 403.
export async function requireOrganiser(request: Request): Promise<DeskUser> {
  const user = await requireDeskUser(request);
  if (user.role !== ORGANISER_ROLE) throw new HttpError(403, HELPER_REFUSED);
  return user;
}

// Anyone signed in at the desk, a check-in helper included. Use it only for
// what a helper may do: check-in and gear, reading Today, and their own
// password. Everything else uses requireOrganiser.
export async function requireDeskUser(request: Request): Promise<DeskUser> {
  const user = await deskUserFromRequest(request);
  if (!user) throw new HttpError(401, "Sign in as the organiser first.");
  return user;
}

// True if the device is set as the scorekeeper for a ring. One device can
// hold several rings: see DeviceRing in the data model.
export async function deviceHasRing(db: DbOrTx, deviceId: string, ringNumber: number): Promise<boolean> {
  const claim = await db.deviceRing.findUnique({ where: { deviceId_ringNumber: { deviceId, ringNumber } } });
  return claim !== null;
}

// The device, if it entered the event code and has claimed this ring. Asking
// also notes, in memory, that this ring's scorekeeper is alive, which is
// what the scoreboards and the overview go by.
export async function requireRingDevice(request: Request, ringNumber: number): Promise<Device> {
  const device = await deviceFromRequest(request);
  if (!device) throw new HttpError(401, "This screen needs the event code before it can score.");
  const db = await getDb();
  const claim =
    device.role === "ring" ? await db.deviceRing.findUnique({ where: { deviceId_ringNumber: { deviceId: device.id, ringNumber } } }) : null;
  if (!claim) {
    throw new HttpError(403, `This screen is not set as the scorekeeper for ring ${ringNumber}.`);
  }
  noteRingSeen(device.id, ringNumber);
  // So a ring station at this address does not update while its ring has
  // a match running (see station-update.ts). In memory only.
  noteRingAddress(clientAddress(request), ringNumber);
  return device;
}
