"use client";

// Explore: the whole neck, labelled. Tap a fret to hear it and see where else
// that note lives; pick a note name to light up every place it sits. The
// landmarks (sharps and flats, octave numbers, octave shapes) are toggles.
// Positions, unisons and octave shapes come from lib/practice/noteQuiz.ts,
// held by `npm run check:note-quiz`; the pluck is Scale Hero's synth.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fretboard } from "@/components/fretboard/Fretboard";
import type { FretboardNote } from "@/components/fretboard/types";
import { schedulePluck } from "@/components/scale-hero/game/synth";
import {
  STRINGS,
  STRING_NAMES,
  isNatural,
  midiAt,
  noteName,
  octaveShapes,
  pcLabel,
  pcOf,
  pcShort,
  positionsOf,
  unisonsOf,
  type Position,
  type StringNum,
} from "@/lib/practice/noteQuiz";
import { Segmented } from "./NoteQuizClient";

const LS_KEY = "fretboard-notes:explore:v1";

type ExploreSettings = {
  frets: 12 | 15;
  accidentals: boolean;
  octaves: boolean;
  shapes: boolean;
  sound: boolean;
};

const DEFAULTS: ExploreSettings = { frets: 12, accidentals: true, octaves: false, shapes: true, sound: true };

function readSettings(): ExploreSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? "null");
    if (!raw || typeof raw !== "object") return DEFAULTS;
    return {
      frets: raw.frets === 15 ? 15 : 12,
      accidentals: raw.accidentals !== false,
      octaves: raw.octaves === true,
      shapes: raw.shapes !== false,
      sound: raw.sound !== false,
    };
  } catch {
    return DEFAULTS;
  }
}

type Picked = { string: StringNum; fret: number } | null;

const where = (p: Position) => `${STRING_NAMES[p.string]} string ${p.fret === 0 ? "open" : `fret ${p.fret}`}`;

export function NoteExplorer() {
  const [s, setS] = useState<ExploreSettings>(DEFAULTS);
  const [picked, setPicked] = useState<Picked>(null);
  const [pc, setPc] = useState<number | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);

  useEffect(() => setS(readSettings()), []);
  const update = useCallback((patch: Partial<ExploreSettings>) => {
    setS((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  useEffect(() => () => void ctxRef.current?.close().catch(() => {}), []);

  const play = useCallback(
    (midi: number) => {
      if (!s.sound) return;
      try {
        let ctx = ctxRef.current;
        if (!ctx) {
          const Ctor =
            window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          ctx = new Ctor();
          ctxRef.current = ctx;
        }
        if (ctx.state === "suspended") void ctx.resume();
        schedulePluck(ctx, midi, ctx.currentTime + 0.01, { volume: 0.7, dur: 1.4 });
      } catch {}
    },
    [s.sound],
  );

  const onTap = useCallback(
    (string: StringNum, fret: number) => {
      if (fret > s.frets) return;
      const same = picked && picked.string === string && picked.fret === fret;
      const midi = midiAt(string, fret);
      play(midi);
      if (same) return;
      setPicked({ string, fret });
      setPc(pcOf(midi));
    },
    [picked, play, s.frets],
  );

  const pickName = (n: number) => {
    if (pc === n && !picked) {
      setPc(null);
      return;
    }
    setPc(n);
    setPicked(null);
  };

  // A picked fret that falls off the neck (15 → 12) is let go.
  useEffect(() => {
    if (picked && picked.fret > s.frets) setPicked(null);
  }, [picked, s.frets]);

  const pickedMidi = picked ? midiAt(picked.string, picked.fret) : null;
  const shapes = useMemo(
    () => (picked && s.shapes ? octaveShapes(picked.string, picked.fret, s.frets) : []),
    [picked, s.shapes, s.frets],
  );
  const unisons = useMemo(() => (picked ? unisonsOf(picked.string, picked.fret, s.frets) : []), [picked, s.frets]);
  const everywhere = useMemo(() => (pc === null ? [] : positionsOf(pc, s.frets)), [pc, s.frets]);

  const label = (midi: number) => (s.octaves ? noteName(midi) : pcShort(pcOf(midi)));

  const notes = useMemo<FretboardNote[]>(() => {
    const out: FretboardNote[] = [];
    const isShape = (st: StringNum, f: number) => shapes.some((p) => p.string === st && p.fret === f);
    for (const st of STRINGS) {
      for (let f = 0; f <= s.frets; f++) {
        const midi = midiAt(st, f);
        const n = pcOf(midi);
        if (picked && picked.string === st && picked.fret === f) {
          out.push({ string: st, fret: f, role: "root", label: label(midi) });
        } else if (isShape(st, f)) {
          out.push({ string: st, fret: f, role: "chord", label: label(midi) });
        } else if (pc !== null && n === pc) {
          out.push({ string: st, fret: f, role: picked ? "scale" : "root", label: label(midi) });
        } else if (isNatural(n) || s.accidentals) {
          // Everything else stays on the map, dimmed while a note is lit.
          out.push({ string: st, fret: f, role: pc === null && isNatural(n) ? "scale" : "ghost", label: label(midi) });
        }
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, pc, shapes, s.frets, s.accidentals, s.octaves]);

  const toggle = (key: "accidentals" | "octaves" | "shapes" | "sound", text: string) => (
    <label className="flex min-h-[40px] items-center gap-2 text-sm text-cream-dim">
      <input
        type="checkbox"
        checked={s[key]}
        onChange={(e) => update({ [key]: e.target.checked })}
        className="h-5 w-5 accent-[rgb(var(--cat-practice))]"
      />
      {text}
    </label>
  );

  // Group every place the note lives by octave, so the shapes read as octaves.
  const byOctave = useMemo(() => {
    const m = new Map<number, Position[]>();
    for (const p of everywhere) m.set(p.midi, [...(m.get(p.midi) ?? []), p]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [everywhere]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        {toggle("accidentals", "Sharps & flats")}
        {toggle("octaves", "Octave numbers")}
        {toggle("shapes", "Octave shapes")}
        {toggle("sound", "Sound")}
        <div className="ml-auto">
          <Segmented
            label="Frets"
            value={String(s.frets)}
            options={[
              { value: "12", label: "0–12" },
              { value: "15", label: "0–15" },
            ]}
            onChange={(v) => update({ frets: v === "15" ? 15 : 12 })}
          />
        </div>
      </div>

      <section className="rounded-md border border-rule/60 bg-ink-raised/30 p-3 sm:p-4">
        <p className="mb-1 font-mono text-[0.6rem] uppercase tracking-kicker text-cream-dimmer">Light up a note</p>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
          {Array.from({ length: 12 }, (_, n) => n).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => pickName(n)}
              aria-pressed={pc === n}
              className={[
                "min-h-[44px] rounded-sm border font-display text-base",
                pc === n
                  ? "border-cat-practice bg-cat-practice/20 text-cream"
                  : isNatural(n)
                    ? "border-rule/60 bg-ink text-cream"
                    : "border-rule/40 bg-ink text-cream-dim",
              ].join(" ")}
            >
              {pcShort(n)}
            </button>
          ))}
        </div>

        <div className="mt-3 min-h-[3.5rem] text-sm" aria-live="polite">
          {picked && pickedMidi !== null ? (
            <>
              <p className="font-display text-xl text-cream">
                {noteName(pickedMidi)}{" "}
                <span className="text-base text-cream-dim">
                  {isNatural(pcOf(pickedMidi)) ? "" : `· ${pcLabel(pcOf(pickedMidi))} `}· {where({ ...picked, midi: pickedMidi })}
                </span>
              </p>
              <p className="mt-1 text-cream-dim">
                {unisons.length
                  ? `The same pitch: ${unisons.map(where).join(", ")}.`
                  : "Nowhere else on this stretch of neck plays this exact pitch."}
                {s.shapes && shapes.length > 0 && (
                  <>
                    {" "}
                    <span className="text-cat-practice-chord">Octave shape:</span>{" "}
                    {shapes.map((p) => `${noteName(p.midi)}, ${where(p)}`).join("; ")}.
                  </>
                )}
              </p>
            </>
          ) : pc !== null ? (
            <p className="text-cream-dim">
              <b className="text-cream">{pcLabel(pc)}</b> lives in {everywhere.length} places here.{" "}
              {byOctave.map(([m, ps]) => `${noteName(m)}: ${ps.map(where).join(", ")}`).join(" · ")}
            </p>
          ) : (
            <p className="text-cream-dimmer">Tap any fret to hear it and see where else it lives.</p>
          )}
        </div>

        {/* Phone: the neck stands up, so every label is big enough to read. */}
        <div className="mx-auto mt-2 max-w-[300px] sm:hidden">
          <Fretboard
            notes={notes}
            frets={s.frets}
            orientation="vertical"
            onTap={onTap}
            className="block w-full"
            ariaLabel="Fretboard, every note labelled"
          />
        </div>
        <div className="mt-2 hidden sm:block">
          <Fretboard
            notes={notes}
            frets={s.frets}
            onTap={onTap}
            className="block w-full"
            ariaLabel="Fretboard, every note labelled"
          />
        </div>
      </section>

      {s.shapes && (
        <section className="mt-5 text-sm text-cream-dim">
          <h2 className="font-display text-xl text-cream">Landmarks</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <b className="text-cream">Octave shape, root on the low E or A:</b> the octave is two strings over and two
              frets up.
            </li>
            <li>
              <b className="text-cream">Root on the D or G:</b> two strings over and three frets up, because the B
              string is tuned a fret lower than the rest.
            </li>
            <li>
              <b className="text-cream">Both E strings</b> carry the same names, two octaves apart, so learning one
              learns the other.
            </li>
            <li>
              <b className="text-cream">The 12th fret</b> starts the neck over again, an octave up; the 5th fret of each
              string is the next string open (the 4th on the G).
            </li>
            <li>
              <b className="text-cream">No sharp between</b> B and C, or E and F: those pairs sit one fret apart.
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}
