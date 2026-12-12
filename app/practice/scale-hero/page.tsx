import type { Metadata } from "next";
import { LadderClient } from "@/components/scale-hero/LadderClient";

export const metadata: Metadata = { title: "Scale Hero — Practice — hub" };

export default function ScaleHeroPage() {
  return <LadderClient />;
}
