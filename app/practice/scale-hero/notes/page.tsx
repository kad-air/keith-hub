import type { Metadata } from "next";
import { NoteLogClient } from "@/components/scale-hero/NoteLogClient";

export const metadata: Metadata = { title: "Note log — Scale Hero — hub" };

export default function NoteLogPage() {
  return <NoteLogClient />;
}
