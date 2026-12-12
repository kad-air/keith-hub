"use client";

// The Ska chord trainer: the small top-string shapes ska guitar chops on the
// offbeat, each shown inside the open or barre chord it is the top of, over
// a drum-and-bass backing with the chop on the "and".
//
// Music lives in lib/music/ska.ts (shapes, patterns, progressions; held to
// the notes by `npm run check:ska`), which picks voicings with the Triad
// trainer's engine (lib/music/triads.ts). This file is the page: the neck,
// the chord cards, the rhythm grid, the controls and the sound.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KEY_NAMES, parseRoman } from "@/lib/music/roman";
import { STRING_SETS, STRING_SET_LABEL, TUNING, toneLabel, type Movement, type StringSet, type Voicing } from "@/lib/music/triads";
import {
  SKANK_PATTERNS,
  SKA_PROGRESSIONS,
  SKA_SETS,
  barreHomeFor,
  barreHomeText,
  buildSka,
  cellLabels,
  findPattern,
  findSkaProgression,
  type BarreHome,
  type SkankPattern,
  type Stroke,
} from "@/lib/music/ska";

// ── Saved settings ─────────────────────────────────────────────────────────
const STORE_KEY = "ska-trainer";

type Settings = {
  set: StringSet;
  key: string;
  pos: number;
  mode: Movement;
  bpm: number;
  beats: number;
  pattern: string;
  chop: boolean;
  backing: boolean;
  loop: boolean;
  usekey: boolean;
  prog: string;
  custom: string;
};

const DEFAULTS: Settings = {
  set: "GBE",
  key: "G",
  pos: 5,
  mode: "lead",
  bpm: 132,
  beats: 4,
  pattern: "ska",
  chop: true,
  backing: true,
  loop: true,
  usekey: true,
  prog: SKA_PROGRESSIONS[0].id,
  custom: "",
};

function loadSettings(raw: string | null): Settings {
  const s: Settings = { ...DEFAULTS };
  if (!raw) return s;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(raw);
  } catch {
    return s;
  }
  if (!o || typeof o !== "object") return s;
  if (typeof o.set === "string" && (SKA_SETS as string[]).includes(o.set)) s.set = o.set as StringSet;
  if (typeof o.key === "string" && KEY_NAMES.includes(o.key)) s.key = o.key;
  if (typeof o.pos === "number" && o.pos >= 0 && o.pos <= 13) s.pos = Math.round(o.pos);
  if (o.mode === "lead" || o.mode === "stay") s.mode = o.mode;
  if (typeof o.bpm === "number" && o.bpm >= 60 && o.bpm <= 200) s.bpm = o.bpm;
  if (o.beats === 2 || o.beats === 4 || o.beats === 8) s.beats = o.beats;
  if (typeof o.pattern === "string" && SKANK_PATTERNS.some((p) => p.id === o.pattern)) s.pattern = o.pattern;
  for (const b of ["chop", "backing", "loop", "usekey"] as const) if (typeof o[b] === "boolean") s[b] = o[b] as boolean;
  if (typeof o.custom === "string") s.custom = o.custom;
  if (typeof o.prog === "string" && (o.prog === "custom" ? parseRoman(s.custom) : findSkaProgression(o.prog)))
    s.prog = o.prog;
  return s;
}

// ── Sound ──────────────────────────────────────────────────────────────────
// Everything is scheduled on the AudioContext clock a little ahead of time,
// so the chop sits on the "and" however busy the page is.

type Rig = { ac: AudioContext; out: GainNode; noise: AudioBuffer };

function makeRig(): Rig | null {
  try {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ac = new Ctor();
    const out = ac.createGain();
    out.gain.value = 0.8;
    out.connect(ac.destination);
    const noise = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return { ac, out, noise };
  } catch {
    return null;
  }
}

function noiseHit(r: Rig, t: number, type: BiquadFilterType, freq: number, gain: number, len: number) {
  const src = r.ac.createBufferSource();
  src.buffer = r.noise;
  const f = r.ac.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = r.ac.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  src.connect(f);
  f.connect(g);
  g.connect(r.out);
  src.start(t);
  src.stop(t + len + 0.02);
}

/** The chop: the three notes raked fast and choked, with a pick scratch on top. */
function chop(r: Rig, v: Voicing, t: number, stroke: Stroke) {
  const order = stroke === "u" ? [2, 1, 0] : [0, 1, 2];
  const lp = r.ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 3200;
  lp.connect(r.out);
  order.forEach((j, k) => {
    const m = TUNING[v.str[j]] + v.fr[j];
    const fq = 440 * 2 ** ((m - 69) / 12);
    const tt = t + k * 0.008;
    (
      [
        ["sawtooth", 0.07],
        ["triangle", 0.12],
      ] as const
    ).forEach(([w, a]) => {
      const o = r.ac.createOscillator();
      const g = r.ac.createGain();
      o.type = w;
      o.frequency.value = fq;
      g.gain.setValueAtTime(0, tt);
      g.gain.linearRampToValueAtTime(a, tt + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0008, tt + 0.13);
      o.connect(g);
      g.connect(lp);
      o.start(tt);
      o.stop(tt + 0.16);
    });
  });
  noiseHit(r, t, "bandpass", 2400, 0.09, 0.03);
}

function bass(r: Rig, root: number, t: number, len: number) {
  const m = 28 + ((root - 4 + 12) % 12); // E1 … D#2
  const fq = 440 * 2 ** ((m - 69) / 12);
  const o = r.ac.createOscillator();
  const o2 = r.ac.createOscillator();
  const g = r.ac.createGain();
  o.type = "sine";
  o2.type = "triangle";
  o.frequency.value = fq;
  o2.frequency.value = fq * 2;
  const g2 = r.ac.createGain();
  g2.gain.value = 0.25;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.45, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g);
  o2.connect(g2);
  g2.connect(g);
  g.connect(r.out);
  o.start(t);
  o2.start(t);
  o.stop(t + len + 0.02);
  o2.stop(t + len + 0.02);
}

function kick(r: Rig, t: number) {
  const o = r.ac.createOscillator();
  const g = r.ac.createGain();
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(0.7, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  o.connect(g);
  g.connect(r.out);
  o.start(t);
  o.stop(t + 0.22);
}

// ── The neck ───────────────────────────────────────────────────────────────
const NECK_H = 168;
const FRETS = 15;
const STRING_LABELS = ["E", "A", "D", "G", "B", "e"];

function Neck({
  width,
  set,
  chord,
  pick,
  home,
}: {
  width: number;
  set: StringSet;
  chord: { root: number; q: Parameters<typeof toneLabel>[1] } | undefined;
  pick: Voicing | undefined;
  home: BarreHome | null;
}) {
  const W = width || 700;
  const H = NECK_H;
  const nut = 30;
  const right = 6;
  const top = 16;
  const bot = 24;
  const fw = (W - nut - right) / FRETS;
  const sg = (H - top - bot) / 5;
  const fx = (f: number) => (f === 0 ? nut - 14 : nut + (f - 0.5) * fw);
  const sy = (s: number) => top + (5 - s) * sg;
  const act = STRING_SETS[set];
  const r = Math.min(14, fw * 0.46);
  const gr = Math.min(10, fw * 0.34);
  // A barre is drawn where the index finger lies across the strings it holds.
  const barre =
    home && home.fret > 0
      ? (() => {
          const held = home.full.map((f, s) => (f === home.fret ? s : -1)).filter((s) => s >= 0);
          return held.length > 1 ? { lo: Math.min(...held), hi: Math.max(...held) } : null;
        })()
      : null;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-1.5 block h-[168px] w-full"
      role="img"
      aria-label={pick ? `Fretboard: chop frets ${pick.fr.join("-")} on the ${STRING_SET_LABEL[set]} strings` : "Fretboard"}
    >
      <rect x={nut} y={top - 8} width={W - nut - right} height={H - top - bot + 16} rx={4} fill="#3a2218" />
      {[3, 5, 7, 9, 15].map((f) => (
        <circle key={f} cx={nut + (f - 0.5) * fw} cy={top + 2.5 * sg} r={5} fill="#d9c8bb" opacity={0.35} />
      ))}
      <circle cx={nut + 11.5 * fw} cy={top + 1.5 * sg} r={5} fill="#d9c8bb" opacity={0.35} />
      <circle cx={nut + 11.5 * fw} cy={top + 3.5 * sg} r={5} fill="#d9c8bb" opacity={0.35} />
      {Array.from({ length: FRETS }, (_, i) => i + 1).map((f) => (
        <line key={f} x1={nut + f * fw} x2={nut + f * fw} y1={top - 8} y2={H - bot + 8} stroke="#b9a48f" strokeWidth={2} />
      ))}
      <rect x={nut - 4} y={top - 8} width={6} height={H - top - bot + 16} fill="#efe4d4" />
      {STRING_LABELS.map((lab, s) => {
        const on = act.includes(s);
        return (
          <g key={s}>
            <line
              x1={nut - 20}
              x2={W - right}
              y1={sy(s)}
              y2={sy(s)}
              stroke={on ? "#f6e7cf" : "#8d7867"}
              strokeWidth={on ? 2.4 : 1.2}
              opacity={on ? 1 : 0.6}
            />
            <text x={4} y={sy(s) + 4} fontSize={12} fill={on ? "#fff" : "#8d7867"} fontWeight={on ? 700 : 400}>
              {lab}
            </text>
          </g>
        );
      })}
      {[1, 3, 5, 7, 9, 12, 15].map((f) => (
        <text key={f} x={nut + (f - 0.5) * fw} y={H - 8} fontSize={12} textAnchor="middle" fill="#bba99c">
          {f}
        </text>
      ))}
      {/* The full chord the chop comes from, as a ghost. */}
      {barre && home && (
        <rect
          x={fx(home.fret) - gr * 0.8}
          y={sy(barre.hi) - gr}
          width={gr * 1.6}
          height={sy(barre.lo) - sy(barre.hi) + gr * 2}
          rx={gr * 0.8}
          fill="#d9c8bb"
          opacity={0.22}
        />
      )}
      {home &&
        home.full.map((f, s) =>
          f === null ? (
            <text key={`x${s}`} x={nut - 14} y={sy(s) + 4} fontSize={11} textAnchor="middle" fill="#8d7867">
              ×
            </text>
          ) : act.includes(s) ? null : (
            <circle key={`g${s}`} cx={fx(f)} cy={sy(s)} r={gr} fill="none" stroke="#d9c8bb" strokeWidth={1.6} opacity={0.55} />
          ),
        )}
      {pick &&
        chord &&
        pick.fr.map((f, j) => {
          const s = pick.str[j];
          const lab = toneLabel(chord.root, chord.q, TUNING[s] + f);
          const isR = lab === "R";
          return (
            <g key={`p${j}`}>
              <circle cx={fx(f)} cy={sy(s)} r={r} fill={isR ? "#ff5a36" : "#fff"} stroke="#ff5a36" strokeWidth={2} />
              <text
                x={fx(f)}
                y={sy(s) + 4}
                fontSize={r > 11 ? 12 : 10}
                fontWeight={800}
                textAnchor="middle"
                fill={isR ? "#fff" : "#3a2218"}
              >
                {lab}
              </text>
            </g>
          );
        })}
    </svg>
  );
}

// ── Small controls ─────────────────────────────────────────────────────────
function Seg<T extends string | number>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T | null;
  options: { v: T; label: string }[];
  onPick: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-sm border border-rule/60 bg-ink-raised/30 p-0.5">
      {options.map((o) => {
        const on = o.v === value;
        return (
          <button
            key={String(o.v)}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(o.v)}
            className={[
              "min-h-[38px] px-3 text-sm transition-colors",
              on ? "bg-cat-practice text-ink" : "text-cream-dim hover:bg-ink-hover hover:text-cream",
            ].join(" ")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Group({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">{label}</span>
      {children}
    </div>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-[40px] items-center gap-2 text-sm text-cream-dim">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 accent-[rgb(var(--cat-practice))]"
      />
      {children}
    </label>
  );
}

/** The strum grid: one cell per eighth (or sixteenth), chops marked with their stroke. */
function StrumGrid({ pattern, at }: { pattern: SkankPattern; at: number }) {
  const labels = cellLabels(pattern.cells.length);
  const per = pattern.cells.length / 4;
  return (
    <div className="flex gap-[3px]" role="img" aria-label={`Strum pattern: ${pattern.name}`}>
      {pattern.cells.map((c, i) => {
        const now = i === at;
        const hit = c !== "-";
        return (
          <div
            key={i}
            className={[
              "flex min-w-0 flex-1 flex-col items-center rounded-[5px] py-1 leading-none",
              i % per === 0 && i > 0 ? "ml-1" : "",
              now ? "bg-[#ffb020] text-[#2b1811]" : hit ? "bg-[#5c3424] text-white" : "bg-[#3a2218] text-[#8d7867]",
            ].join(" ")}
          >
            <span className={`text-lg font-extrabold ${hit ? "" : "opacity-40"}`}>{c === "u" ? "↑" : c === "d" ? "↓" : "·"}</span>
            <span className={`mt-0.5 font-mono text-[11px] ${i % per === 0 ? "font-bold" : ""}`}>{labels[i]}</span>
          </div>
        );
      })}
    </div>
  );
}

// ── The page ───────────────────────────────────────────────────────────────
export function SkaTrainerClient() {
  const [S, setS] = useState<Settings>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [over, setOver] = useState<Record<number, number>>({});
  const [cur, setCurState] = useState(0);
  const [cell, setCell] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [err, setErr] = useState("");
  const [customDraft, setCustomDraft] = useState("");
  const [width, setWidth] = useState(0);

  const neckBox = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const rigRef = useRef<Rig | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const uiTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const curRef = useRef(0);
  const playingRef = useRef(false);
  const clock = useRef({ next: 0, step: 0 });

  const setCur = useCallback((i: number) => {
    curRef.current = i;
    setCurState(i);
  }, []);

  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(STORE_KEY);
    } catch {
      /* private mode */
    }
    const s = loadSettings(raw);
    // A link from a chord chart (?p=I V vi IV&key=G) opens on that song's progression.
    const q = new URLSearchParams(window.location.search);
    const linked = q.get("p");
    if (linked && parseRoman(linked)) {
      s.prog = "custom";
      s.custom = linked;
      const k = q.get("key");
      if (k && KEY_NAMES.includes(k)) s.key = k;
    }
    setS(s);
    setCustomDraft(s.custom);
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(S));
    } catch {
      /* full or private */
    }
  }, [S, loaded]);

  const patch = useCallback((p: Partial<Settings>) => setS((s) => ({ ...s, ...p })), []);

  const prog = useMemo(() => {
    if (S.prog === "custom") return { n: "Your progression", p: S.custom, e: "", k: S.key, id: "custom" };
    return findSkaProgression(S.prog) ?? SKA_PROGRESSIONS[0];
  }, [S.prog, S.custom, S.key]);

  const { chords, picks } = useMemo(
    () => buildSka({ numerals: prog.p, key: S.key, set: S.set, pos: S.pos, mode: S.mode, over }),
    [prog.p, S.key, S.set, S.pos, S.mode, over],
  );
  const homes = useMemo(() => chords.map((c, i) => barreHomeFor(c.root, c.q, picks[i])), [chords, picks]);
  const pattern = findPattern(S.pattern);

  const at = cur < chords.length ? cur : 0;
  useEffect(() => {
    if (cur >= chords.length) setCur(0);
  }, [cur, chords.length, setCur]);

  const live = useRef({ S, chords, picks, pattern });
  live.current = { S, chords, picks, pattern };

  useEffect(() => {
    const el = neckBox.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // ── Playback ──
  const stop = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
    setCell(-1);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    uiTimers.current.forEach(clearTimeout);
    uiTimers.current = [];
  }, []);

  /** Schedule every grid step that falls inside the next 120 ms. */
  const pump = useCallback(() => {
    const r = rigRef.current;
    if (!r || !playingRef.current) return;
    const { S: s, chords: cs, picks: ps, pattern: pat } = live.current;
    const n = cs.length;
    if (!n) return;
    const G = pat.cells.length;
    const per = G / 4;
    const stepDur = 60 / s.bpm / per;
    while (clock.current.next < r.ac.currentTime + 0.12) {
      const t = clock.current.next;
      const step = clock.current.step;
      const beat = Math.floor(step / per);
      const chordN = Math.floor(beat / s.beats);
      if (chordN >= n && !s.loop) {
        const wait = Math.max(0, (t - r.ac.currentTime) * 1000);
        uiTimers.current.push(setTimeout(stop, wait));
        playingRef.current = false;
        return;
      }
      const ci = chordN % n;
      const c = cs[ci];
      const v = ps[ci];
      const inBeat = step % per;
      const beatInBar = beat % 4;
      if (s.backing) {
        if (inBeat === 0) {
          if (pat.drums === "ska") {
            if (beatInBar === 0 || beatInBar === 2) kick(r, t);
            else noiseHit(r, t, "highpass", 1400, 0.22, 0.09);
            bass(r, c.root, t, (60 / s.bpm) * 0.85);
          } else {
            if (beatInBar === 2) {
              kick(r, t);
              noiseHit(r, t, "bandpass", 1800, 0.25, 0.05);
            }
            if (beatInBar === 0 || beatInBar === 2) bass(r, c.root, t, (60 / s.bpm) * 1.7);
          }
        }
        if (step % (G / 8) === 0) noiseHit(r, t, "highpass", 7000, inBeat === 0 ? 0.05 : 0.03, 0.03);
      } else if (inBeat === 0) {
        // No band: a quiet click so there is still a beat to chop against.
        noiseHit(r, t, "highpass", 5000, beatInBar === 0 ? 0.09 : 0.05, 0.02);
      }
      const stroke = pat.cells[step % G];
      if (s.chop && stroke !== "-" && v) chop(r, v, t, stroke);
      const wait = Math.max(0, (t - r.ac.currentTime) * 1000);
      const cellIdx = step % G;
      uiTimers.current.push(
        setTimeout(() => {
          if (!playingRef.current) return;
          setCell(cellIdx);
          if (curRef.current !== ci) setCur(ci);
        }, wait),
      );
      if (uiTimers.current.length > 64) uiTimers.current.splice(0, 32);
      clock.current.next = t + stepDur;
      clock.current.step = step + 1;
    }
  }, [setCur, stop]);

  const start = useCallback(() => {
    rigRef.current = rigRef.current ?? makeRig();
    const r = rigRef.current;
    if (!r) return;
    void r.ac.resume();
    const { S: s, chords: cs, pattern: pat } = live.current;
    const from = curRef.current < cs.length ? curRef.current : 0;
    // Start at the bar of the chord on screen.
    clock.current = { next: r.ac.currentTime + 0.08, step: from * s.beats * (pat.cells.length / 4) };
    playingRef.current = true;
    setPlaying(true);
    pump();
    timerRef.current = setInterval(pump, 25);
  }, [pump]);

  const toggle = useCallback(() => (playingRef.current ? stop() : start()), [start, stop]);

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
      uiTimers.current.forEach(clearTimeout);
      void rigRef.current?.ac.close();
    },
    [],
  );

  // A change of pattern while playing restarts the grid on the current chord,
  // so the step counter means the same thing as the cells.
  const prevPattern = useRef(S.pattern);
  useEffect(() => {
    if (prevPattern.current === S.pattern) return;
    prevPattern.current = S.pattern;
    if (playingRef.current) {
      stop();
      start();
    }
  }, [S.pattern, start, stop]);

  // ── Actions ──
  const reset = useCallback(
    (p: Partial<Settings>) => {
      patch(p);
      setOver({});
      setCur(0);
    },
    [patch, setCur],
  );
  const reshape = useCallback(
    (p: Partial<Settings>) => {
      patch(p);
      setOver({});
    },
    [patch],
  );

  const tapCard = (i: number) => {
    let nextOver = over;
    if (curRef.current === i && !playingRef.current) {
      nextOver = { ...over, [i]: (over[i] || 0) + 1 };
      setOver(nextOver);
    }
    setCur(i);
    if (!playingRef.current) {
      rigRef.current = rigRef.current ?? makeRig();
      const r = rigRef.current;
      if (!r) return;
      void r.ac.resume();
      const b = buildSka({ numerals: prog.p, key: S.key, set: S.set, pos: S.pos, mode: S.mode, over: nextOver });
      const t = r.ac.currentTime + 0.03;
      chop(r, b.picks[i], t, "u");
      chop(r, b.picks[i], t + 60 / S.bpm, "u");
    }
  };

  const toStage = () => stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const pickProgression = (id: string) => {
    const it = findSkaProgression(id);
    if (!it) return;
    reset({ prog: it.id, ...(S.usekey ? { key: it.k } : {}) });
    setErr("");
    toStage();
  };

  const loadCustom = () => {
    if (!parseRoman(customDraft)) {
      setErr("Use Roman numerals separated by spaces: I ii iii IV V vi vii°, with b or # in front and ° or + after.");
      return;
    }
    setErr("");
    reset({ custom: customDraft, prog: "custom" });
    toStage();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.documentElement.hasAttribute("data-kb-modal")) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input,select,textarea,[contenteditable],[data-own-keys]")) return;
      const n = live.current.chords.length;
      if (!n) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setCur((curRef.current + 1) % n);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setCur((curRef.current - 1 + n) % n);
      } else if (e.key === " ") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setCur, toggle]);

  const c = chords[at];
  const v = picks[at];
  const home = homes[at] ?? null;

  return (
    <article className="mx-auto max-w-[900px] pb-24 pt-4 lg:max-w-[1180px]">
      <section ref={stageRef} className="scroll-mt-16 bg-[#2b1811] px-4 pb-3 pt-3 text-[#f3ebe4] sm:px-6">
        <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
          <p className="w-full font-mono text-[0.7rem] uppercase tracking-kicker text-[#ffcf8a]">Practice · Ska</p>
          <h1 className="font-display text-2xl leading-tight">Ska chords</h1>
          {c && v && (
            <p className="text-sm text-[#d9c8bb]" aria-live="polite">
              <b className="mr-1.5 text-[1.2rem] text-white">{c.name}</b>
              {prog.n} in {S.key} · chop frets {v.fr.join("-")}
            </p>
          )}
        </div>
        <p className="mt-1 min-h-[1.25rem] text-sm text-[#ffcf8a]">
          {c && home ? `${barreHomeText(c.name, home)}. Fret the whole chord, strike only the lit strings.` : c ? "A three-note shape on the top strings." : ""}
        </p>
        <div ref={neckBox}>
          <Neck width={width} set={S.set} chord={c} pick={v} home={home} />
        </div>
        <div className="flex snap-x gap-1.5 overflow-x-auto pb-0.5 pt-1.5">
          {chords.map((ch, i) => {
            const pk = picks[i];
            const h = homes[i];
            const on = at === i;
            return (
              <button
                key={i}
                type="button"
                onClick={() => tapCard(i)}
                aria-pressed={on}
                className={[
                  "min-w-[64px] flex-none snap-start rounded-[9px] border-2 px-2 py-1 text-left leading-tight",
                  on ? "border-[#ff5a36] bg-[#5c3424]" : "border-transparent bg-[#4a2d20]",
                ].join(" ")}
              >
                <span className="block whitespace-nowrap text-[17px] font-extrabold">{ch.name}</span>
                <span className="block text-[13px] text-[#d9c8bb]">
                  {ch.rn}
                  {h ? ` · ${h.fret === 0 ? "open" : `${h.shape} shape`}` : ""}
                </span>
                <span className="block font-mono text-[12px] tabular-nums text-[#ffcf8a]">{pk.fr.join("-")}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-3">
          <StrumGrid pattern={pattern} at={playing ? cell : -1} />
        </div>
        <p className="mt-1.5 text-[13px] text-[#bba99c]">
          Tap a chord to hear its chop. Tap it again for the same chord higher or lower on the neck.
          <span className="max-sm:hidden"> ← → step, space plays.</span>
        </p>
      </section>

      <section className="space-y-4 border-b border-rule/60 bg-ink-raised/30 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <button
            type="button"
            onClick={toggle}
            className="min-h-[42px] rounded-sm bg-accent px-5 font-mono text-sm uppercase tracking-kicker text-white"
          >
            {playing ? "■ Stop" : "▶ Play"}
          </button>
          <Group label="Rhythm">
            <Seg
              label="Rhythm"
              value={S.pattern}
              options={SKANK_PATTERNS.map((p) => ({ v: p.id, label: p.name }))}
              onPick={(pattern) => patch({ pattern })}
            />
          </Group>
          <Group label={<>Tempo <b className="text-cream">{S.bpm}</b> bpm</>}>
            <input
              type="range"
              min={60}
              max={200}
              step={2}
              value={S.bpm}
              aria-label="Tempo"
              onChange={(e) => patch({ bpm: +e.target.value })}
              className="w-[min(180px,50vw)] accent-[rgb(var(--cat-practice))]"
            />
          </Group>
          <Group label="Beats per chord">
            <Seg
              label="Beats per chord"
              value={S.beats}
              options={[2, 4, 8].map((b) => ({ v: b, label: String(b) }))}
              onPick={(beats) => patch({ beats })}
            />
          </Group>
        </div>
        <p className="max-w-[60ch] text-sm text-cream-dim">{pattern.desc}</p>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <Check checked={S.chop} onChange={(chop) => patch({ chop })}>
            Play the chop (off: you play it)
          </Check>
          <Check checked={S.backing} onChange={(backing) => patch({ backing })}>
            Drums and bass
          </Check>
          <Check checked={S.loop} onChange={(loop) => patch({ loop })}>
            Loop
          </Check>
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Group label="Strings">
            <Seg
              label="Strings"
              value={S.set}
              options={SKA_SETS.map((s) => ({ v: s, label: STRING_SET_LABEL[s] }))}
              onPick={(set) => reset({ set })}
            />
          </Group>
          <Group label="Key">
            <select
              aria-label="Key"
              value={S.key}
              onChange={(e) => reshape({ key: e.target.value })}
              className="min-h-[40px] rounded-sm border border-rule/60 bg-ink px-2 text-base text-cream"
            >
              {KEY_NAMES.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </Group>
          <Group label={<>Neck position: around fret <b className="text-cream">{S.pos}</b></>}>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="range"
                min={0}
                max={13}
                step={1}
                value={S.pos}
                aria-label="Neck position"
                onChange={(e) => reshape({ pos: +e.target.value })}
                className="w-[min(180px,50vw)] accent-[rgb(var(--cat-practice))]"
              />
              <Seg
                label="Neck zone"
                value={[1, 5, 9].includes(S.pos) ? S.pos : null}
                options={[
                  { v: 1, label: "Open" },
                  { v: 5, label: "Mid" },
                  { v: 9, label: "High" },
                ]}
                onPick={(pos) => reshape({ pos })}
              />
            </div>
          </Group>
          <Group label="Movement">
            <Seg
              label="Movement"
              value={S.mode}
              options={[
                { v: "lead" as Movement, label: "Small moves" },
                { v: "stay" as Movement, label: "Stay put" },
              ]}
              onPick={(mode) => reshape({ mode })}
            />
          </Group>
        </div>
      </section>

      <section className="px-4 pt-5 sm:px-6">
        <h2 className="font-display text-xl text-cream">How to skank</h2>
        <ol className="mt-2 max-w-[65ch] list-decimal space-y-1.5 pl-5 text-[15px] leading-snug text-cream-dim">
          <li>
            Make the chord you already know: the barre or open shape drawn faint on the neck. You only hit the top
            three strings, so you can let the rest go once it feels natural.
          </li>
          <li>
            Keep your strumming hand moving down-up in eighths the whole time. Miss the strings going down on the
            beat, catch the lit strings coming up on the &ldquo;and&rdquo;.
          </li>
          <li>
            Choke it: the instant you hit the chord, ease the pressure off with your fretting hand (keep touching the
            strings). That short &ldquo;chk&rdquo; is the sound. A ringing chord isn&apos;t a skank.
          </li>
          <li>
            Start slow with the chop on, then turn it off and play it yourself against the drums and bass.
          </li>
        </ol>

        <h2 className="mt-6 font-display text-xl text-cream">Progressions</h2>
        <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-1.5">
          {SKA_PROGRESSIONS.map((x) => {
            const on = x.id === S.prog;
            return (
              <button
                key={x.id}
                type="button"
                data-kb-item
                onClick={() => pickProgression(x.id)}
                aria-pressed={on}
                className={[
                  "min-h-[44px] border-2 px-2.5 py-1.5 text-left text-[15px] leading-snug",
                  on ? "border-accent bg-ink-raised/60" : "border-rule/50 bg-ink-raised/30 hover:border-rule-strong",
                ].join(" ")}
              >
                <span className="block font-semibold text-cream">{x.n}</span>
                <span className="block font-mono text-[13px] tabular-nums text-accent">{x.p}</span>
                <span className="block text-sm text-cream-dim">{x.e}</span>
                <span className="block text-[13px] text-cream-dimmer">Suggested key {x.k}</span>
              </button>
            );
          })}
        </div>
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            loadCustom();
          }}
        >
          <input
            value={customDraft}
            onChange={(e) => setCustomDraft(e.target.value)}
            placeholder="Your own, e.g. I IV I V or i bVII"
            aria-label="Custom progression"
            className="min-h-[40px] flex-[1_1_200px] rounded-sm border border-rule/60 bg-ink px-3 text-base text-cream placeholder:text-cream-dimmer"
          />
          <button
            type="submit"
            className={[
              "min-h-[40px] rounded-sm border px-3 text-sm",
              S.prog === "custom" ? "border-accent text-cream" : "border-rule/60 text-cream-dim hover:text-cream",
            ].join(" ")}
          >
            Load mine
          </button>
        </form>
        {err && <p className="mt-1 text-sm text-accent">{err}</p>}
        <div className="mt-2">
          <Check checked={S.usekey} onChange={(usekey) => patch({ usekey })}>
            Jump to each progression&apos;s key
          </Check>
        </div>
      </section>
    </article>
  );
}
