import type { Metadata } from "next";
import { PlayClient } from "@/components/scale-hero/PlayClient";

export const metadata: Metadata = { title: "Scale Hero — Practice — hub" };

export default function ScaleHeroPage() {
  return <PlayClient />;
}
