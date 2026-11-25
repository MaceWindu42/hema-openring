import type { Metadata } from "next";
import { SettingsPage } from "@/components/desk/SettingsPage";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings" };

// "?tab=looks" opens on one part of the settings.
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  return <SettingsPage initial={await deskPageData()} tab={tab} />;
}
