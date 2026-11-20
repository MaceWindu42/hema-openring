import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/setup/SignInForm";
import { getTournament } from "@/lib/server/auth";
import { organiserFromCookies } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Organiser sign-in" };

export default async function SignInPage() {
  if (!(await getTournament(await getDb()))) redirect("/setup");
  if (await organiserFromCookies()) redirect("/desk");
  return <SignInForm />;
}
