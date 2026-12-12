import type { Metadata } from "next";
import { NotesClient } from "./NotesClient";

export const metadata: Metadata = { title: "Fretboard notes — Practice — hub" };

export default function FretboardNotesPage() {
  return <NotesClient />;
}
