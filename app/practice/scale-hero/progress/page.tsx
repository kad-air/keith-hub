import type { Metadata } from "next";
import { ProgressClient } from "@/components/scale-hero/ProgressClient";

export const metadata: Metadata = { title: "Progress — Scale Hero — hub" };

export default function ProgressPage() {
  return <ProgressClient />;
}
