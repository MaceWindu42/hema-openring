import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/setup/SignInForm";
import { getTournament } from "@/lib/server/auth";
import { deskUserFromCookies } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { ORGANISER_ROLE } from "@/lib/staff-roles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Organiser sign-in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ already?: string }> }) {
  if (!(await getTournament(await getDb()))) redirect("/setup");
  // Already signed in: an organiser goes to Today, a check-in helper to Check-in.
  const user = await deskUserFromCookies();
  if (user) redirect(user.role === ORGANISER_ROLE ? "/desk" : "/desk/check-in");
  // From the setup page, when the event had already been set up.
  const notice = (await searchParams).already
    ? "This event is already set up. Sign in with the organiser name and password chosen at setup."
    : null;
  return <SignInForm notice={notice} />;
}
