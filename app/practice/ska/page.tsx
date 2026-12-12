import type { Metadata } from "next";
import { SkaTrainerClient } from "./SkaTrainerClient";

export const metadata: Metadata = { title: "Ska chords — Practice — hub" };

export default function SkaTrainerPage() {
  return <SkaTrainerClient />;
}
