import type { Metadata } from "next";
import { EndlessClient } from "@/components/scale-hero/EndlessClient";

export const metadata: Metadata = { title: "Endless — Scale Hero — hub" };

export default function EndlessPage() {
  return <EndlessClient />;
}
