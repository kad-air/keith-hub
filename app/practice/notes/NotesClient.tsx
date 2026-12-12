"use client";

// Fretboard notes: two views of one neck. Quiz asks and keeps score; Explore
// is the map, every note labelled, to look things up and learn the landmarks.

import { useEffect, useState } from "react";
import { NoteExplorer } from "./NoteExplorer";
import { NoteQuizClient, Segmented } from "./NoteQuizClient";

const VIEW_KEY = "fretboard-notes:view";
type View = "quiz" | "explore";

export function NotesClient() {
  const [view, setView] = useState<View>("quiz");
  useEffect(() => {
    try {
      if (localStorage.getItem(VIEW_KEY) === "explore") setView("explore");
    } catch {}
  }, []);
  const choose = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  };

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <header className="mb-4">
        <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cat-practice">Practice · Fretboard notes</p>
        <h1 className="mt-1 font-display text-2xl text-cream">Fretboard notes</h1>
        <p className="mt-1 text-sm text-cream-dim">
          {view === "quiz"
            ? "Learn where every note lives. Questions lean toward the notes you miss or are slow on."
            : "The whole neck, every note labelled. Tap a fret to hear it and see where else it lives."}
        </p>
      </header>
      <div className="mb-4">
        <Segmented
          label="View"
          value={view}
          options={[
            { value: "quiz", label: "Quiz" },
            { value: "explore", label: "Explore" },
          ]}
          onChange={(v) => choose(v === "explore" ? "explore" : "quiz")}
        />
      </div>
      {view === "quiz" ? <NoteQuizClient /> : <NoteExplorer />}
    </article>
  );
}
