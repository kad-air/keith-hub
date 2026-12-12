"use client";

// The Triad trainer, ported from Keith's standalone page
// (docs/reference/triad-trainer.html). The voicing logic is
// lib/music/triads.ts (held to the original by `npm run check:triads`), the
// progression list lib/music/progressions.ts, the numerals lib/music/roman.ts.
// This file is the page: the drawn neck, the chord cards, the controls, the
// library, playback and the saved settings.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_PROGRESSIONS,
  PROGRESSION_LIB,
  findProgression,
} from "@/lib/music/progressions";
import { KEY_NAMES, parseRoman } from "@/lib/music/roman";
import {
  STRING_SETS,
  STRING_SET_LABEL,
  STRING_SET_ORDER,
  TUNING,
  buildTrainer,
  groupCards,
  squashNumerals,
  toneLabel,
  type Movement,
  type StringSet,
  type Voicing,
} from "@/lib/music/triads";

// ── Saved settings ─────────────────────────────────────────────────────────
// Same localStorage key and shape as the original page, so the two read and
// write one record (and anything saved by a copy of the original served from
// this origin carries straight over).
const STORE_KEY = "triad-trainer";

type Settings = {
  set: StringSet;
  key: string;
  pos: number;
  mode: Movement;
  bpm: number;
  beats: number;
  loop: boolean;
  usekey: boolean;
  group: boolean;
  prog: string;
  custom: string;
  genre: string;
  q: string;
};

const DEFAULTS: Settings = {
  set: "GBE",
  key: "C",
  pos: 5,
  mode: "lead",
  bpm: 84,
  beats: 4,
  loop: true,
  usekey: true,
  group: true,
  prog: ALL_PROGRESSIONS[0].id,
  custom: "",
  genre: "All",
  q: "",
};

/** Merge a saved record over the defaults, dropping anything the page can't use. */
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
  if (typeof o.set === "string" && (STRING_SET_ORDER as string[]).includes(o.set)) s.set = o.set as StringSet;
  if (typeof o.key === "string" && KEY_NAMES.includes(o.key)) s.key = o.key;
  if (typeof o.pos === "number" && o.pos >= 0 && o.pos <= 13) s.pos = Math.round(o.pos);
  if (o.mode === "lead" || o.mode === "stay") s.mode = o.mode;
  if (typeof o.bpm === "number" && o.bpm >= 50 && o.bpm <= 160) s.bpm = o.bpm;
  if (o.beats === 2 || o.beats === 4 || o.beats === 8) s.beats = o.beats;
  for (const b of ["loop", "usekey", "group"] as const) if (typeof o[b] === "boolean") s[b] = o[b] as boolean;
  if (typeof o.custom === "string") s.custom = o.custom;
  if (typeof o.prog === "string" && (o.prog === "custom" ? parseRoman(s.custom) : findProgression(o.prog)))
    s.prog = o.prog;
  if (typeof o.genre === "string" && (o.genre === "All" || PROGRESSION_LIB.some((g) => g.g === o.genre)))
    s.genre = o.genre;
  if (typeof o.q === "string") s.q = o.q;
  return s;
}

// ── Sound ──────────────────────────────────────────────────────────────────
// The original's strum: each string a triangle plus a quiet octave sine,
// 30 ms apart, through a low-pass.
function strum(ac: AudioContext | null, v: Voicing | undefined) {
  if (!ac || !v) return;
  const t0 = ac.currentTime + 0.02;
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2600;
  lp.connect(ac.destination);
  v.fr.forEach((f, j) => {
    const m = TUNING[v.str[j]] + f;
    const fq = 440 * 2 ** ((m - 69) / 12);
    const t = t0 + j * 0.03;
    (
      [
        ["triangle", 1, 0.22],
        ["sine", 2, 0.06],
      ] as const
    ).forEach(([w, mul, a]) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = w;
      o.frequency.value = fq * mul;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(a, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.8);
      o.connect(g);
      g.connect(lp);
      o.start(t);
      o.stop(t + 1.9);
    });
  });
}

// ── The neck ───────────────────────────────────────────────────────────────
const NECK_H = 168;
const FRETS = 15;
const STRING_LABELS = ["E", "A", "D", "G", "B", "e"];

function Neck({
  width,
  set,
  pos,
  chord,
  pick,
  next,
}: {
  width: number;
  set: StringSet;
  pos: number;
  chord: { root: number; q: Parameters<typeof toneLabel>[1] } | undefined;
  pick: Voicing | undefined;
  next: Voicing | undefined;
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
  const lo = Math.max(0.5, pos - 1.5);
  const hi = Math.min(FRETS, pos + 2.5);
  const r = Math.min(14, fw * 0.46);
  const nr = Math.min(13, fw * 0.42);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-1.5 block h-[168px] w-full"
      role="img"
      aria-label={
        pick && chord
          ? `Fretboard: frets ${pick.fr.join("-")} on the ${STRING_SET_LABEL[set].split(" ").join(", ")} strings`
          : "Fretboard"
      }
    >
      <rect x={nut} y={top - 8} width={W - nut - right} height={H - top - bot + 16} rx={4} fill="#3a2218" />
      <rect x={nut + (lo - 0.5) * fw} y={top - 8} width={(hi - lo) * fw} height={H - top - bot + 16} fill="#ffb020" opacity={0.13} />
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
      {next &&
        next.fr.map((f, j) => (
          <circle
            key={`n${j}`}
            cx={fx(f)}
            cy={sy(next.str[j])}
            r={nr}
            fill="none"
            stroke="#ffcf8a"
            strokeWidth={2}
            strokeDasharray="3 3"
          />
        ))}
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

// ── String-set picker ──────────────────────────────────────────────────────
// A dropdown whose every row draws the six strings with its three lit, so the
// choice reads as a shape on the neck rather than three letters.
const SET_NOTE: Record<StringSet, string> = {
  EAD: "Bass strings",
  ADG: "Low middle",
  DGB: "High middle",
  GBE: "Top three",
};

function StringGlyph({ set, className = "" }: { set: StringSet; className?: string }) {
  const lit = STRING_SETS[set];
  // High e on top, as on the neck above.
  return (
    <svg viewBox="0 0 30 26" className={`h-[22px] w-[26px] flex-none ${className}`} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((s) => {
        const on = lit.includes(s);
        const y = 3 + (5 - s) * 4;
        return (
          <line
            key={s}
            x1={1}
            x2={29}
            y1={y}
            y2={y}
            stroke="currentColor"
            strokeWidth={on ? 2.2 : 1}
            opacity={on ? 1 : 0.3}
          />
        );
      })}
    </svg>
  );
}

function StringSetPicker({ value, onPick }: { value: StringSet; onPick: (s: StringSet) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(STRING_SET_ORDER.indexOf(value));
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = "triad-string-sets";

  useEffect(() => {
    if (!open) return;
    setActive(STRING_SET_ORDER.indexOf(value));
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, value]);

  const choose = (s: StringSet) => {
    onPick(s);
    setOpen(false);
    button.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const n = STRING_SET_ORDER.length;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % n);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + n) % n);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(STRING_SET_ORDER[active]);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={box} className="relative" data-own-keys onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`Strings: ${STRING_SET_LABEL[value]}`}
        onClick={() => setOpen((o) => !o)}
        className={[
          "flex min-h-[40px] items-center gap-2.5 rounded-sm border bg-ink px-2.5 text-cream transition-colors",
          open ? "border-cat-practice" : "border-rule/60 hover:border-rule-strong",
        ].join(" ")}
      >
        <StringGlyph set={value} className="text-cat-practice" />
        <span className="font-mono text-sm tracking-[0.18em]">{STRING_SET_LABEL[value]}</span>
        <svg viewBox="0 0 10 6" className={`h-1.5 w-2.5 text-cream-dim transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth={1.5} />
        </svg>
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Strings"
          aria-activedescendant={`${listId}-${STRING_SET_ORDER[active]}`}
          className="absolute left-0 top-full z-30 mt-1 min-w-[13rem] border border-rule/70 bg-ink py-1 shadow-lg shadow-black/30"
        >
          {STRING_SET_ORDER.map((s, i) => {
            const on = s === value;
            const hot = i === active;
            return (
              <li
                key={s}
                id={`${listId}-${s}`}
                role="option"
                aria-selected={on}
                onPointerEnter={() => setActive(i)}
                onClick={() => choose(s)}
                className={[
                  "flex cursor-pointer items-center gap-3 px-3 py-2",
                  hot ? "bg-ink-hover" : "",
                ].join(" ")}
              >
                <StringGlyph set={s} className={on ? "text-cat-practice" : "text-cream-dim"} />
                <span className="flex-1">
                  <span className={`block font-mono text-sm tracking-[0.18em] ${on ? "text-cream" : "text-cream-dim"}`}>
                    {STRING_SET_LABEL[s]}
                  </span>
                  <span className="block text-xs text-cream-dimmer">{SET_NOTE[s]}</span>
                </span>
                {on && <span className="text-cat-practice" aria-hidden="true">✓</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ── The page ───────────────────────────────────────────────────────────────
export function TriadTrainerClient() {
  const [S, setS] = useState<Settings>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [over, setOver] = useState<Record<number, number>>({});
  const [cur, setCurState] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [err, setErr] = useState("");
  const [customDraft, setCustomDraft] = useState("");
  const [width, setWidth] = useState(0);

  const neckBox = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const acRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const curRef = useRef(0);
  const playingRef = useRef(false);

  const setCur = useCallback((i: number) => {
    curRef.current = i;
    setCurState(i);
  }, []);

  // Read the saved settings once, after hydration.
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
    if (S.prog === "custom") return { n: "Your progression", p: S.custom, e: "", k: S.key };
    return findProgression(S.prog) ?? ALL_PROGRESSIONS[0];
  }, [S.prog, S.custom, S.key]);

  const { chords, picks } = useMemo(
    () => buildTrainer({ numerals: prog.p, key: S.key, set: S.set, pos: S.pos, mode: S.mode, group: S.group, over }),
    [prog.p, S.key, S.set, S.pos, S.mode, S.group, over],
  );
  const cards = useMemo(() => groupCards(chords, picks, S.group), [chords, picks, S.group]);

  // The original resets to the first chord whenever the list gets shorter.
  const at = cur < chords.length ? cur : 0;
  useEffect(() => {
    if (cur >= chords.length) setCur(0);
  }, [cur, chords.length, setCur]);

  // Live values for the playback timer.
  const live = useRef({ S, chords, picks });
  live.current = { S, chords, picks };

  // Measure the neck so the SVG draws at real pixels (text stays legible).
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
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const step = useCallback(() => {
    const { picks: p, S: s } = live.current;
    strum(acRef.current, p[curRef.current]);
    timerRef.current = setTimeout(() => {
      if (!playingRef.current) return;
      const n = live.current.chords.length;
      if (curRef.current + 1 >= n && !live.current.S.loop) {
        stop();
        return;
      }
      setCur((curRef.current + 1) % n);
      step();
    }, (s.beats * 60000) / s.bpm);
  }, [setCur, stop]);

  const start = useCallback(() => {
    try {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      acRef.current = acRef.current ?? (Ctor ? new Ctor() : null);
      void acRef.current?.resume();
    } catch {
      acRef.current = null;
    }
    if (curRef.current >= live.current.chords.length) setCur(0);
    playingRef.current = true;
    setPlaying(true);
    step();
  }, [setCur, step]);

  const toggle = useCallback(() => (playingRef.current ? stop() : start()), [start, stop]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      void acRef.current?.close();
    },
    [],
  );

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

  const tapCard = (i: number, n: number) => {
    let nextOver = over;
    if (curRef.current >= i && curRef.current < i + n && !playingRef.current) {
      nextOver = { ...over, [i]: (over[i] || 0) + 1 };
      for (let k = i + 1; k < i + n; k++) delete nextOver[k];
      setOver(nextOver);
    }
    setCur(i);
    if (!playingRef.current && acRef.current) {
      const b = buildTrainer({ numerals: prog.p, key: S.key, set: S.set, pos: S.pos, mode: S.mode, group: S.group, over: nextOver });
      strum(acRef.current, b.picks[i]);
    }
  };

  const toStage = () => stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const pickProgression = (id: string) => {
    const it = findProgression(id);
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

  // ── Keys: ← → step through the chords, space plays/stops ──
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

  // ── Library filter ──
  const items = useMemo(() => {
    const q = S.q.toLowerCase();
    return ALL_PROGRESSIONS.filter(
      (x) =>
        (S.genre === "All" || x.g === S.genre) &&
        (!q || `${x.n} ${x.e} ${x.p} ${x.g}`.toLowerCase().includes(q)),
    );
  }, [S.genre, S.q]);

  const c = chords[at];
  const v = picks[at];
  const next = chords.length > 1 ? picks[(at + 1) % chords.length] : undefined;

  return (
    <article className="mx-auto max-w-[900px] pb-24 pt-4 lg:max-w-[1180px]">
      {/* Stage: the neck and the chord cards, on wood in every theme. */}
      <section ref={stageRef} className="scroll-mt-16 bg-[#2b1811] px-4 pb-2 pt-3 text-[#f3ebe4] sm:px-6">
        <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
          <p className="w-full font-mono text-[0.7rem] uppercase tracking-kicker text-[#ffcf8a]">Practice · Triads</p>
          <h1 className="font-display text-2xl leading-tight">Triad trainer</h1>
          {c && v && (
            <p className="text-sm text-[#d9c8bb]" aria-live="polite">
              <b className="mr-1.5 text-[1.2rem] text-white">{c.name}</b>
              {prog.n} in {S.key} · {v.inv}, frets {v.fr.join("-")}
            </p>
          )}
        </div>
        <div ref={neckBox}>
          <Neck width={width} set={S.set} pos={S.pos} chord={c} pick={v} next={next} />
        </div>
        <div className="flex snap-x gap-1.5 overflow-x-auto pb-0.5 pt-1.5">
          {cards.map((gr) => {
            const i = gr.s;
            const ch = chords[i];
            const pk = picks[i];
            const on = at >= i && at < i + gr.n;
            return (
              <button
                key={i}
                type="button"
                onClick={() => tapCard(i, gr.n)}
                aria-pressed={on}
                className={[
                  "min-w-[64px] flex-none snap-start rounded-[9px] border-2 px-2 py-1 text-left leading-tight",
                  on ? "border-[#ff5a36] bg-[#5c3424]" : "border-transparent bg-[#4a2d20]",
                ].join(" ")}
              >
                <span className="block whitespace-nowrap text-[17px] font-extrabold">
                  {ch.name}
                  {gr.n > 1 && (
                    <span className="ml-1.5 inline-block rounded-[9px] bg-[#ffb020] px-1.5 align-[3px] text-[13px] font-extrabold tabular-nums text-[#2b1811]">
                      {on && playing ? `${at - i + 1}/${gr.n}` : `×${gr.n}`}
                    </span>
                  )}
                </span>
                <span className="block text-[13px] text-[#d9c8bb]">
                  {ch.rn} · {pk.inv}
                </span>
                <span className="block font-mono text-[12px] tabular-nums text-[#ffcf8a]">{pk.fr.join("-")}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[13px] text-[#bba99c]">
          Tap a chord to see it. Tap it again for another voicing of the same chord.
          <span className="max-sm:hidden"> ← → step, space plays.</span>
        </p>
      </section>

      {/* Controls */}
      <section className="space-y-4 border-b border-rule/60 bg-ink-raised/30 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Group label="Strings">
            <StringSetPicker value={S.set} onPick={(set) => reset({ set })} />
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
                { v: "lead" as Movement, label: "Voice-lead" },
                { v: "stay" as Movement, label: "Stay put" },
              ]}
              onPick={(mode) => reshape({ mode })}
            />
          </Group>
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <button
            type="button"
            onClick={toggle}
            className="min-h-[42px] rounded-sm bg-accent px-5 font-mono text-sm uppercase tracking-kicker text-white"
          >
            {playing ? "■ Stop" : "▶ Play"}
          </button>
          <Group label={<>Tempo <b className="text-cream">{S.bpm}</b> bpm</>}>
            <input
              type="range"
              min={50}
              max={160}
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
          <Check checked={S.loop} onChange={(loop) => patch({ loop })}>
            Loop
          </Check>
          <Check checked={S.usekey} onChange={(usekey) => patch({ usekey })}>
            Jump to each progression&apos;s key
          </Check>
          <Check checked={S.group} onChange={(group) => reshape({ group })}>
            Group repeats (×4)
          </Check>
        </div>
      </section>

      {/* Library */}
      <section className="px-4 pt-5 sm:px-6">
        <h2 className="font-display text-xl text-cream">Progressions</h2>
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {["All", ...PROGRESSION_LIB.map((g) => g.g)].map((g) => {
            const on = g === S.genre;
            return (
              <button
                key={g}
                type="button"
                aria-pressed={on}
                onClick={() => patch({ genre: g })}
                className={[
                  "min-h-[34px] flex-none rounded-full px-3 text-sm",
                  on ? "bg-cream text-ink" : "bg-ink-raised/60 text-cream-dim hover:text-cream",
                ].join(" ")}
              >
                {g}
              </button>
            );
          })}
        </div>
        <input
          type="search"
          value={S.q}
          onChange={(e) => patch({ q: e.target.value })}
          placeholder="Search by name, song or numerals"
          aria-label="Search progressions"
          data-kb-search
          className="mt-2 min-h-[40px] w-full rounded-sm border border-rule/60 bg-ink px-3 text-base text-cream placeholder:text-cream-dimmer"
        />
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            loadCustom();
          }}
        >
          <input
            value={customDraft}
            onChange={(e) => setCustomDraft(e.target.value)}
            placeholder="Your own, e.g. I bVII IV I or i iv V"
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
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-1.5">
          {items.map((x) => {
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
                <span className="block font-mono text-[13px] tabular-nums text-accent">{squashNumerals(x.p, S.group)}</span>
                <span className="block text-sm text-cream-dim">{x.e}</span>
                <span className="block text-[13px] text-cream-dimmer">
                  {S.genre === "All" ? `${x.g} · suggested key ${x.k}` : `Suggested key ${x.k}`}
                </span>
              </button>
            );
          })}
          {!items.length && <p className="text-sm text-cream-dim">No matches.</p>}
        </div>
      </section>
    </article>
  );
}
