import type { Metadata } from "next";
import { FreeClient } from "@/components/scale-hero/FreeClient";
import { fromQuery } from "@/lib/scale-hero/patternParams";

export const metadata: Metadata = { title: "Free play — Scale Hero — hub" };

export default function FreePage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  return <FreeClient initial={fromQuery(searchParams)} />;
}
