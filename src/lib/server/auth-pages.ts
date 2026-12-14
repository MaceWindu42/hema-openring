// The same sign-in checks as auth.ts, for pages (which read cookies through
// Next.js instead of from a Request).
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ORGANISER_ROLE } from "@/lib/staff-roles";
import { DEVICE_COOKIE, ORGANISER_COOKIE, deskUserFromToken, deviceFromToken, organiserFromToken, type DeskUser } from "./auth";

export async function organiserFromCookies() {
  const jar = await cookies();
  return organiserFromToken(jar.get(ORGANISER_COOKIE)?.value);
}

// An organiser or a check-in helper.
export async function deskUserFromCookies() {
  const jar = await cookies();
  return deskUserFromToken(jar.get(ORGANISER_COOKIE)?.value);
}

export async function deviceFromCookies() {
  const jar = await cookies();
  return deviceFromToken(jar.get(DEVICE_COOKIE)?.value);
}

// For a desk page: the signed-in organiser. Nobody signed in goes to the
// sign-in page, and a check-in helper to the page that says they cannot
// open this one. The default for every desk page.
export async function requireOrganiserPage(): Promise<DeskUser> {
  const user = await requireDeskUserPage();
  if (user.role !== ORGANISER_ROLE) redirect("/desk/not-allowed");
  return user;
}

// For the few desk pages a check-in helper may open too: Today, Check-in
// and Help.
export async function requireDeskUserPage(): Promise<DeskUser> {
  const user = await deskUserFromCookies();
  if (!user) redirect("/sign-in");
  return user;
}
