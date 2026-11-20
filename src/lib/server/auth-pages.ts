// The same sign-in checks as auth.ts, for pages (which read cookies through
// Next.js instead of from a Request).
import { cookies } from "next/headers";
import { DEVICE_COOKIE, ORGANISER_COOKIE, deviceFromToken, organiserFromToken } from "./auth";

export async function organiserFromCookies() {
  const jar = await cookies();
  return organiserFromToken(jar.get(ORGANISER_COOKIE)?.value);
}

export async function deviceFromCookies() {
  const jar = await cookies();
  return deviceFromToken(jar.get(DEVICE_COOKIE)?.value);
}
