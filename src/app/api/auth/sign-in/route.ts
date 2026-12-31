// Organiser sign-in.
import { z } from "zod";
import { organiserCookie } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { HttpError, assertSameOrigin, clientAddress, ok, readJson, route } from "@/lib/server/http";
import { hashPassword, verifyPassword } from "@/lib/server/password";
import { clearFailures, isBlocked, recordFailure } from "@/lib/server/ratelimit";
import { staffRole } from "@/lib/staff-roles";

const schema = z.object({
  name: z.string("Enter your sign-in name.").trim().min(1, "Enter your sign-in name.").max(60),
  password: z.string("Enter your password.").min(1, "Enter your password.").max(200),
});

// Checked against when the name is unknown, so that a wrong name takes as
// long to refuse as a wrong password.
let decoy: Promise<string> | null = null;

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const key = `sign-in:${clientAddress(request)}`;
  const input = await readJson(request, schema);
  if (isBlocked(key)) throw new HttpError(429, "Too many wrong tries. Wait a minute, then try again.");
  // Counted before the password is checked, which takes a moment, so many
  // tries sent at once are counted too. A right one clears the count.
  recordFailure(key);
  const db = await getDb();
  const staff = (await db.staff.findMany()).find((row) => row.name.toLowerCase() === input.name.toLowerCase());
  decoy ??= hashPassword("not a real password");
  const matches = await verifyPassword(input.password, staff ? staff.passwordHash : await decoy);
  if (!staff || !matches) throw new HttpError(401, "That name and password do not match.");
  clearFailures(key);
  // With the organiser's current sign-in epoch: a cookie made with an older
  // one is refused (see organiserFromToken), so after a password change or
  // reset every fresh sign-in would have been sent back to the sign-in page.
  // The role says where the page goes next: a check-in helper to Check-in.
  return ok({ ok: true, role: staffRole(staff.role) }, { headers: { "Set-Cookie": organiserCookie(staff.id, staff.signInEpoch) } });
});
