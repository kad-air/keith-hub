"use client";

// One chord box, drawn in the practice pages' fretboard style (the wood, the
// cream strings, the red root and white tone dots of Ska and Triads), turned
// upright the way chord charts print them: low E on the left, the nut on top.
// Tap to step through the other voicings.

import { useState } from "react";
import {
  STANDARD_TUNING,
  fretsToString,
  pcName,
  prefersFlats,
  type ParsedChord,
  type Voicing,
} from "@/lib/music/chords";

const FRETS_SHOWN = 5;
const W = 92;
const H = 118;
const LEFT = 14;
const RIGHT = 10;
const TOP = 22;
const BOT = 8;
const SW = (W - LEFT - RIGHT) / 5;
const FH = (H - TOP - BOT) / FRETS_SHOWN;

const TONE: Record<number, string> = { 0: "R", 1: "b9", 2: "9", 3: "b3", 4: "3", 5: "4", 6: "b5", 7: "5", 8: "#5", 9: "6", 10: "b7", 11: "7" };

export function toneLabel(c: ParsedChord, pc: number): string {
  const i = (pc - c.root + 12) % 12;
  if (c.bass !== null && pc === c.bass && !(i in { 0: 1, 3: 1, 4: 1, 7: 1 })) return pcName(pc, prefersFlats(c.name)).slice(0, 2);
  if (i === 2 && (c.quality === "sus2")) return "2";
  if (i === 9 && c.quality === "dim7") return "bb7";
  return TONE[i];
}

export function ChordDiagram({
  chord,
  voicings,
  numeral,
  fromChart,
}: {
  chord: ParsedChord;
  voicings: Voicing[];
  numeral?: string;
  fromChart?: boolean;
}) {
  const [at, setAt] = useState(0);
  const v = voicings[at % Math.max(1, voicings.length)];
  if (!v) {
    return (
      <figure className="flex w-[92px] shrink-0 flex-col items-center">
        <figcaption className="mb-1 font-mono text-sm text-cream">{chord.name}</figcaption>
        <div className="flex h-[118px] w-full items-center justify-center rounded border border-rule/40 px-1 text-center text-[0.65rem] text-cream-dimmer">
          no shape on file
        </div>
      </figure>
    );
  }
  const fretted = v.frets.filter((f) => f > 0);
  const maxF = fretted.length ? Math.max(...fretted) : 0;
  const minF = fretted.length ? Math.min(...fretted) : 1;
  const base = maxF <= FRETS_SHOWN ? 1 : minF;
  const x = (s: number) => LEFT + s * SW;
  const y = (f: number) => TOP + (f - base + 0.5) * FH;
  // A barre: the lowest fretted fret held across from the first string that
  // plays it to the top string, with no string in between played lower.
  let barre: { from: number; to: number; f: number } | null = null;
  if (fretted.length >= 4) {
    const f = minF;
    const strings = v.frets.map((x, s) => (x === f ? s : -1)).filter((s) => s >= 0);
    if (strings.length >= 2) {
      const from = strings[0];
      const to = strings[strings.length - 1];
      let clean = true;
      for (let s = from; s <= to; s++) if (v.frets[s] >= 0 && v.frets[s] < f) clean = false;
      if (clean && to - from >= 2) barre = { from, to, f };
    }
  }
  const label = `${chord.name}: ${fretsToString(v.frets)}${voicings.length > 1 ? `, shape ${at + 1} of ${voicings.length}` : ""}`;

  return (
    <figure className="flex w-[92px] shrink-0 flex-col items-center">
      <figcaption className="mb-1 flex items-baseline gap-1.5">
        <span className="font-mono text-sm text-cream">{chord.name}</span>
        {numeral && <span className="font-mono text-[0.65rem] text-cream-dimmer">{numeral}</span>}
      </figcaption>
      <button
        type="button"
        onClick={() => voicings.length > 1 && setAt((i) => (i + 1) % voicings.length)}
        aria-label={label}
        title={voicings.length > 1 ? "Tap for another shape" : fretsToString(v.frets)}
        className={voicings.length > 1 ? "cursor-pointer" : "cursor-default"}
      >
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-hidden>
          <rect x={LEFT - 5} y={TOP} width={W - LEFT - RIGHT + 10} height={H - TOP - BOT} rx={3} fill="#3a2218" />
          {Array.from({ length: FRETS_SHOWN + 1 }, (_, i) => (
            <line key={i} x1={LEFT - 5} x2={W - RIGHT + 5} y1={TOP + i * FH} y2={TOP + i * FH} stroke="#b9a48f" strokeWidth={1.5} />
          ))}
          {base === 1 ? (
            <rect x={LEFT - 5} y={TOP - 3} width={W - LEFT - RIGHT + 10} height={4} fill="#efe4d4" />
          ) : (
            <text x={W - RIGHT + 7} y={TOP + FH * 0.5 + 3} fontSize={9} fill="#bba99c" textAnchor="start">
              {base}
            </text>
          )}
          {STANDARD_TUNING.map((_, s) => (
            <line key={s} x1={x(s)} x2={x(s)} y1={TOP} y2={H - BOT} stroke="#f6e7cf" strokeWidth={s < 3 ? 1.6 : 1.1} />
          ))}
          {v.frets.map((f, s) =>
            f < 0 ? (
              <text key={`m${s}`} x={x(s)} y={TOP - 7} fontSize={10} textAnchor="middle" fill="#8d7867">
                ×
              </text>
            ) : f === 0 ? (
              <circle key={`o${s}`} cx={x(s)} cy={TOP - 10} r={3.2} fill="none" stroke="#d9c8bb" strokeWidth={1.2} />
            ) : null,
          )}
          {barre && (
            <rect
              x={x(barre.from) - 6}
              y={y(barre.f) - 6}
              width={x(barre.to) - x(barre.from) + 12}
              height={12}
              rx={6}
              fill="#d9c8bb"
              opacity={0.28}
            />
          )}
          {v.frets.map((f, s) => {
            if (f <= 0) return null;
            const pc = (STANDARD_TUNING[s] + f) % 12;
            const lab = toneLabel(chord, pc);
            const isR = lab === "R";
            return (
              <g key={`d${s}`}>
                <circle cx={x(s)} cy={y(f)} r={6.6} fill={isR ? "#ff5a36" : "#fff"} stroke="#ff5a36" strokeWidth={1.4} />
                <text x={x(s)} y={y(f) + 2.6} fontSize={lab.length > 2 ? 5.5 : 7} fontWeight={800} textAnchor="middle" fill={isR ? "#fff" : "#3a2218"}>
                  {lab}
                </text>
              </g>
            );
          })}
        </svg>
      </button>
      <span className="mt-0.5 font-mono text-[0.6rem] text-cream-dimmer">
        {fretsToString(v.frets)}
        {fromChart && at === 0 ? " · tab's" : voicings.length > 1 ? ` · ${at + 1}/${voicings.length}` : ""}
      </span>
    </figure>
  );
}
