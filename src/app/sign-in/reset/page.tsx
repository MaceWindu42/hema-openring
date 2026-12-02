import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/components/setup/ResetPasswordForm";
import { getTournament } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { screenCodeAvailable } from "@/lib/server/reset-code";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forgot the password?" };

export default async function ResetPage() {
  if (!(await getTournament(await getDb()))) redirect("/setup");
  return <ResetPasswordForm onStick={screenCodeAvailable()} />;
}
