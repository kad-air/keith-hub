import type { Metadata } from "next";
import { NoteQuizClient } from "./NoteQuizClient";

export const metadata: Metadata = { title: "Fretboard notes — Practice — hub" };

export default function FretboardNotesPage() {
  return <NoteQuizClient />;
}
