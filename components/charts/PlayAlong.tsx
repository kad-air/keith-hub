"use client";

// Play along with a chart: Scale Hero's backing band (lib/scale-hero/backing.ts
// + its player) looping the song's main loop or one section, at the song's
// tempo or slower. Synthesised in the browser, nothing fetched. It sounds at
// the pitch the player hears: the chart's chords, plus its capo, plus any
// transpose chosen above.

import { useEffect, useMemo, useRef, useState } from "react";
import { makeBacking, spanAt, type Backing } from "@/lib/scale-hero/backing";
import { BackingPlayer } from "@/components/scale-hero/game/backingPlayer";
import type { ResolvedChord } from "@/lib/music/roman";
import { QUALITIES, parseChordName, transposeChordName } from "@/lib/music/chords";
import type { ChartReading } from "@/lib/music/chartTheory";

const SPEEDS = [50, 60, 70, 80, 90, 100];
const DEFAULT_BPM = 90;

function resolve(name: string, semis: number, flats: boolean): ResolvedChord | null {
  const shown = semis ? transposeChordName(name, semis, flats) : name;
  const c = parseChordName(shown);
  if (!c) return null;
  const q = c.quality === "dim" || c.quality === "dim7" || c.quality === "m7b5"
    ? "dim"
    : c.quality === "aug"
      ? "aug"
      : QUALITIES[c.quality].tones.includes(3) && !QUALITIES[c.quality].tones.includes(4)
        ? "min"
        : "maj";
  return { rn: c.name, off: 0, q, root: c.root, name: c.name, pcs: QUALITIES[c.quality].tones.map((t) => (c.root + t) % 12) };
}

export function PlayAlong({
  reading,
  shapeShift,
  soundShift,
  flats,
}: {
  reading: ChartReading;
  /** Semitones the chord NAMES on the page moved (what the player fingers). */
  shapeShift: number;
  /** Semitones from the chart's written chords to what actually sounds. */
  soundShift: number;
  flats: boolean;
}) {
  const sources = useMemo(() => {
    const out: { id: string; label: string; chords: string[] }[] = [];
    if (reading.progression.length) out.push({ id: "loop", label: "Main loop", chords: reading.progression });
    reading.sections.forEach((s, i) => {
      if (s.chords.length) out.push({ id: `s${i}`, label: s.name, chords: s.chords });
    });
    return out;
  }, [reading]);
  const [src, setSrc] = useState(sources[0]?.id ?? "loop");
  const [pct, setPct] = useState(100);
  const [style, setStyle] = useState<"pad" | "strum">("strum");
  const [click, setClick] = useState(true);
  const [now, setNow] = useState<{ cur: string; next: string; bar: number } | null>(null);
  const run = useRef<{ ctx: AudioContext; player: BackingPlayer; b: Backing; timer: number } | null>(null);

  const songBpm = reading.bpm ?? DEFAULT_BPM;
  const bpm = Math.max(30, Math.round((songBpm * pct) / 100));
  const beatsPerBar = Math.min(12, Math.max(2, Number(reading.timeSignature.split("/")[0]) || 4));
  const source = sources.find((s) => s.id === src) ?? sources[0];

  const stop = () => {
    const r = run.current;
    run.current = null;
    setNow(null);
    if (!r) return;
    window.clearInterval(r.timer);
    r.player.stop();
    window.setTimeout(() => void r.ctx.close().catch(() => {}), 400);
  };
  useEffect(() => stop, []);

  const start = () => {
    stop();
    if (!source) return;
    const chords = source.chords.map((n) => resolve(n, soundShift, flats)).filter((c): c is ResolvedChord => c !== null);
    if (!chords.length) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    void ctx.resume();
    const barDur = (60 / bpm) * beatsPerBar;
    const loops = Math.max(2, Math.ceil(600 / (barDur * chords.length)));
    const b = makeBacking({ chords, bpm, at: ctx.currentTime + 0.15, beatsPerBar, loops, countInBars: 1, style });
    const player = new BackingPlayer(ctx, b, { volume: 0.8, clickVolume: 0.6, muteBass: false, muteChords: false, muteClick: !click });
    const shapes = source.chords.map((n) => (shapeShift ? transposeChordName(n, shapeShift, flats) : n));
    const timer = window.setInterval(() => {
      player.tick();
      const t = ctx.currentTime;
      if (t >= b.end) return stop();
      const s = spanAt(b, t);
      if (!s) setNow((p) => (p?.bar === -1 ? p : { cur: "Count in", next: shapes[0], bar: -1 }));
      else
        setNow((p) =>
          p?.bar === s.bar ? p : { cur: shapes[s.index] ?? "", next: shapes[(s.index + 1) % shapes.length] ?? "", bar: s.bar },
        );
    }, 25);
    run.current = { ctx, player, b, timer };
    player.tick();
  };

  // A change of loop, tempo or sound restarts a running track with it.
  const playing = now !== null;
  const restartKey = `${src}|${bpm}|${style}|${soundShift}|${shapeShift}`;
  const lastKey = useRef(restartKey);
  useEffect(() => {
    if (lastKey.current === restartKey) return;
    lastKey.current = restartKey;
    if (run.current) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartKey]);
  useEffect(() => {
    const r = run.current;
    if (r) r.player.setMix({ volume: 0.8, clickVolume: 0.6, muteBass: false, muteChords: false, muteClick: !click });
  }, [click]);

  if (!sources.length) return null;
  const seg = "px-2.5 py-1.5 transition-colors";
  const on = "bg-cat-practice/25 text-cream";
  const off = "text-cream-dimmer hover:text-cream";

  return (
    <div className="space-y-2 border border-rule/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => (playing ? stop() : start())}
          className="border border-cat-practice/60 bg-cat-practice/15 px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-kicker text-cream hover:bg-cat-practice/30"
        >
          {playing ? "■ Stop" : "▶ Play along"}
        </button>
        <select
          value={src}
          onChange={(e) => setSrc(e.target.value)}
          aria-label="What to loop"
          className="max-w-[12rem] border border-rule/60 bg-ink px-2 py-1.5 font-mono text-[0.7rem] text-cream"
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        {playing && now && (
          <span className="font-mono text-sm text-cream">
            {now.cur} <span className="text-cream-dimmer">→ {now.next}</span>
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 font-mono text-[0.6rem] uppercase tracking-kicker">
        <span className="text-cream-dimmer">Tempo</span>
        <div role="radiogroup" aria-label="Tempo" className="flex overflow-hidden rounded-full border border-rule/60">
          {SPEEDS.map((p, i) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={pct === p}
              onClick={() => setPct(p)}
              className={`${seg} ${i ? "border-l border-rule/60" : ""} ${pct === p ? on : off}`}
            >
              {p}%
            </button>
          ))}
        </div>
        <span className="normal-case tracking-normal text-cream-dim">{bpm} BPM{reading.bpm ? "" : " (no tempo read, a guess)"}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 font-mono text-[0.6rem] uppercase tracking-kicker">
        <div role="radiogroup" aria-label="Backing sound" className="flex overflow-hidden rounded-full border border-rule/60">
          <button type="button" role="radio" aria-checked={style === "strum"} onClick={() => setStyle("strum")} className={`${seg} ${style === "strum" ? on : off}`}>
            Strum
          </button>
          <button type="button" role="radio" aria-checked={style === "pad"} onClick={() => setStyle("pad")} className={`${seg} border-l border-rule/60 ${style === "pad" ? on : off}`}>
            Pad
          </button>
        </div>
        <button type="button" role="switch" aria-checked={click} onClick={() => setClick((c) => !c)} className={`rounded-full border border-rule/60 ${seg} ${click ? on : off}`}>
          Click {click ? "on" : "off"}
        </button>
        <span className="normal-case tracking-normal text-cream-dimmer">One bar a chord</span>
      </div>
    </div>
  );
}
