import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuidePage } from "@/components/desk/GuidePage";
import { GUIDES } from "@/lib/app";
import { readGuide } from "@/lib/server/guides";
import { deskPageData } from "../../../load-desk";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  const { name } = await params;
  return { title: GUIDES.find((guide) => guide.slug === name)?.title ?? "Guide" };
}

export default async function Page({ params }: { params: Promise<{ name: string }> }) {
  // A check-in helper may read the guides too: they are part of Help.
  const data = await deskPageData({ helpers: true });
  const document = await readGuide((await params).name);
  if (!document) notFound();
  return <GuidePage initial={data} document={document} />;
}
