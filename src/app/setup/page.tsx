import crypto from "node:crypto";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupForm } from "@/components/setup/SetupForm";
import { getTournament } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { todayDate } from "@/lib/event-days";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up your event" };

// A code that is easy to read aloud and type: no 0, O, 1 or I.
function suggestCode(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (const byte of crypto.randomBytes(6)) code += letters[byte % letters.length];
  return code;
}

export default async function SetupPage() {
  if (await getTournament(await getDb())) redirect("/desk");
  return <SetupForm suggestedCode={suggestCode()} today={todayDate()} />;
}
