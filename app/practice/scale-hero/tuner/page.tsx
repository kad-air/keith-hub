import type { Metadata } from "next";
import { TunerClient } from "@/components/scale-hero/TunerClient";

export const metadata: Metadata = { title: "Tuner — Scale Hero — hub" };

export default function TunerPage() {
  return <TunerClient />;
}
