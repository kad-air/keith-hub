import type { Metadata } from "next";
import { TriadTrainerClient } from "./TriadTrainerClient";

export const metadata: Metadata = { title: "Triad trainer — Practice — hub" };

export default function TriadTrainerPage() {
  return <TriadTrainerClient />;
}
