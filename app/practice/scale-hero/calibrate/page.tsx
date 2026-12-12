import type { Metadata } from "next";
import { CalibrateClient } from "@/components/scale-hero/CalibrateClient";

export const metadata: Metadata = { title: "Calibrate — Scale Hero — hub" };

export default function CalibratePage() {
  return <CalibrateClient />;
}
