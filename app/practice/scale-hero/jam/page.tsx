import type { Metadata } from "next";
import { JamClient } from "@/components/scale-hero/JamClient";
import { jamFromQuery } from "@/lib/scale-hero/jamParams";

export const metadata: Metadata = { title: "Jam — Scale Hero — hub" };

export default function JamPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  return <JamClient initial={jamFromQuery(searchParams)} />;
}
