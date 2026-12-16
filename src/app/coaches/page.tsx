import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getBrand } from "@/lib/brand-server";
import { CoachSite } from "./CoachSite";

export const metadata: Metadata = {
  title: "For coaches | Impact Coaching App",
  description: "Your own branded coaching app, built by a prep coach. Look around every screen. 5 founding spots, first month free.",
};

// The same page as the platform's home (src/app/page.tsx), kept here so links already shared still work.
export default async function CoachesPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { IS_IMPACT } = await getBrand();
  if (!IS_IMPACT) notFound();
  return <CoachSite {...await searchParams} />;
}
