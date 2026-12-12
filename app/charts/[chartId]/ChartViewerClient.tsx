"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Chart } from "@/lib/charts";
import type { ChartSetlistContext } from "@/lib/setlists";
import { parseChart, wrapBlock } from "@/lib/chord-wrap";
import { LyricMatcher, extractLyricWords } from "@/lib/lyric-follow";
import { ChartForm, type FormState } from "../ChartForm";
import type { ChartAnalysisState } from "@/lib/chart-analysis";
import { ChartInsights } from "@/components/charts/ChartInsights";
import { StrumGrid } from "@/components/charts/StrumGrid";
import { chordSequence, isSectionHeader, transposeChart } from "@/lib/music/chartFormat";
import { estimateKey, flatsFor, shiftKey, songSeconds, type ChartReading } from "@/lib/music/chartTheory";

// Autoscroll speeds in px/sec, slowest first. Seven fixed notches replacing
// the old free-drag 8–160 slider — in practice only the bottom fifth of that
// band was ever usable, so the notches span just that stretch.
const SPEED_NOTCHES = [8, 13, 18, 23, 28, 33, 38];

/** Nearest notch index for a stored px/sec value (migrates old free values). */
function nearestNotch(pxPerSec: number): number {
  let best = 0;
  for (let i = 1; i < SPEED_NOTCHES.length; i++) {
    if (
      Math.abs(SPEED_NOTCHES[i] - pxPerSec) <
      Math.abs(SPEED_NOTCHES[best] - pxPerSec)
    )
      best = i;
  }
  return best;
}

const FONT_MIN = 6;
const FONT_MAX = 30;
const FONT_STEP = 1;
const FONT_DEFAULT = 16;

const MIN_COLS = 12; // never wrap tighter than this many characters per row

// Per-song speed, keyed by chart id, stored as px/sec (so values written by
// the old free slider still map onto a notch). A song with no stored speed
// starts at the LOWEST notch — deliberately not "last used": a slow default
// is recoverable mid-song, a fast one runs away from you. Lives in
// localStorage — writable offline at a gig, unlike a DB column.
const speedKeyFor = (id: string) => `setlist-speed:${id}`;
// Per-song transpose + capo the player chose ({ t, c }; c null = the chart's own capo).
const keyKeyFor = (id: string) => `chart-key:${id}`;
// speedIdx value for "follow the song's tempo" (stored as "tempo").
const TEMPO_SPEED = -1;
const FONT_KEY = "setlist-fontsize";
const MODE_KEY = "setlist-scrollmode";

// Two ways the chart can move: the classic constant-speed autoscroll, and
// Voice follow — the mic listens to the words being SUNG (not played) and the
// chart tracks the singer, highlighting the current line.
type ScrollMode = "auto" | "voice";

// Where the active line sits in the viewport while voice-following: far
// enough down to keep the just-sung context visible, high enough that the
// next lines are readable.
const VOICE_ANCHOR = 0.35;
// SpeechRecognition sessions end on their own (silence, engine hiccups);
// while following we restart after this pause.
const VOICE_RESTART_MS = 300;

// Minimal local SpeechRecognition surface — the API isn't in every TS
// lib.dom, and Safari only exposes the webkit-prefixed constructor.
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// Stepping into a song from a setlist arms a cancellable countdown before
// autoscroll kicks in — long enough to get your hands on the guitar and
// settle in before the chart starts moving.
const AUTO_START_SECONDS = 15;

// Swipe left/right between setlist songs. The stroke must be long AND flat:
// a finger dragging down the page mid-song must never change songs. LOCK is
// how far the finger travels before we decide the gesture is sideways (and
// the page starts following it); COMMIT is how far it must go to change song.
const SWIPE_LOCK_PX = 14;
const SWIPE_COMMIT_PX = 110;
// |dx| must beat |dy| by this factor at lock time to count as sideways.
const SWIPE_FLATNESS = 2;
const SWIPE_ANIM_MS = 180;

// A scroll that reaches the top within this long of the last touch/wheel is
// the user's (a fling coasts to the top after the finger lifts). Autoscroll
// only moves down, and the play button's restart-from-top is programmatic,
// so neither counts.
const USER_SCROLL_GRACE_MS = 1500;

export default function ChartViewerClient({
  chart: initialChart,
  setlists,
  readOnly,
  analysis,
  canRead,
}: {
  chart: Chart;
  // The AI reading of the chart (key, loop, feel) and whether the hub can make one.
  analysis: ChartAnalysisState;
  canRead: boolean;
  // Every setlist this chart belongs to, with the song that follows it in
  // each. The ACTIVE one (from ?setlist=) is resolved client-side, not passed
  // down from the server: the offline SW cache holds one query-less render
  // per chart (ignoreSearch matching), so any server-derived setlist context
  // would be absent from a cached page opened offline. See page.tsx.
  setlists: ChartSetlistContext[];
  // True for anonymous public visitors — hides the Edit affordance.
  readOnly: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Resolve ?setlist= AFTER mount (state, not render-time useSearchParams):
  // the SSR HTML must be identical with and without the query so the cached
  // query-less render hydrates cleanly when opened as /charts/<id>?setlist=….
  // Keyed on searchParams so an in-app nav that changes only the query (same
  // chart, so no key remount) still re-resolves.
  const [setlistId, setSetlistId] = useState<string | null>(null);
  useEffect(() => {
    setSetlistId(searchParams.get("setlist"));
  }, [searchParams]);

  // The setlist context drives three things: the named back link, the
  // "Next ▸" shortcut (which carries the ?setlist= chain forward so the next
  // song auto-starts in turn), and arming the auto-start countdown.
  const setlist = useMemo(
    () =>
      setlistId != null
        ? setlists.find((s) => s.id === setlistId) ?? null
        : null,
    [setlistId, setlists],
  );
  const back = setlist
    ? { href: `/charts/setlists/${setlist.id}`, label: `← ${setlist.name}` }
    : { href: "/charts", label: "← Charts" };
  const next = setlist?.next
    ? {
        href: `/charts/${setlist.next.id}?setlist=${setlist.id}`,
        title: setlist.next.title,
      }
    : null;
  const prev = setlist?.prev
    ? {
        href: `/charts/${setlist.prev.id}?setlist=${setlist.id}`,
        title: setlist.prev.title,
      }
    : null;
  const autoStart = setlist != null;
  // Re-arms the pre-roll countdown (scrolling back to the top mid-song).
  const [armNonce, setArmNonce] = useState(0);
  // document.body only exists client-side; the countdown pill portals there.
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);
  // Hold the chart locally so an in-page edit updates the view immediately
  // without a server round-trip / route refresh.
  const [chart, setChart] = useState<Chart>(initialChart);
  const [playing, setPlaying] = useState(false);
  // Index into SPEED_NOTCHES; slowest by default (see speedKeyFor comment).
  const [speedIdx, setSpeedIdx] = useState(0);
  const [fontSize, setFontSize] = useState(FONT_DEFAULT);
  const [progress, setProgress] = useState(0);
  // Seconds left on the pre-roll countdown, or null when not counting down.
  const [autoStartIn, setAutoStartIn] = useState<number | null>(null);
  const autoStartTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Voice follow state. `mode` picks which engine the play button drives;
  // `listening` is the voice-mode analog of `playing`. activeBlock is the
  // parseChart block index currently highlighted / scrolled to.
  const [mode, setMode] = useState<ScrollMode>("auto");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceSupported, setVoiceSupported] = useState(true);
  const [activeBlock, setActiveBlock] = useState<number | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const listeningRef = useRef(false);
  const voiceRestartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Consecutive SpeechRecognition `network` errors. Most engines recognize
  // server-side (iOS, Chrome), so with no signal every session dies with a
  // network error and the onend auto-restart would spin forever — mic on,
  // battery draining, following nothing. Reset on any successful result.
  const netErrorsRef = useRef(0);
  // Ref indirection: openEdit (defined below, early) and the auto-start
  // countdown need to reach the voice engine, whose callbacks are defined
  // later (they depend on the wake-lock helpers).
  const stopListeningRef = useRef<() => void>(() => {});

  // Tear down the pre-roll countdown (manual interaction, navigation, edit).
  // Defined up here so the earlier callbacks (openEdit) can depend on it.
  const cancelAutoStart = useCallback(() => {
    if (autoStartTimer.current != null) {
      clearInterval(autoStartTimer.current);
      autoStartTimer.current = null;
    }
    setAutoStartIn(null);
  }, []);

  // Number of monospace columns that fit the current width at the current font
  // size — drives the chord-aligned line wrap. Null until measured on the
  // client; the SSR / pre-measure render falls back to plain char wrapping so
  // the full chart text is always present (offline cache, no-JS).
  const [cols, setCols] = useState<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);

  // Editing — moved here from the library page so a chart is edited from its
  // own page. Saving needs the network, so it's disabled offline.
  const [online, setOnline] = useState(true);
  // The AI reading (kept here because the scroll speed and transposition use it).
  const [reading, setReading] = useState<ChartReading | null>(
    analysis.status === "ok" ? analysis.reading : null,
  );
  // Transpose (semitones the song SOUNDS moved) and the capo the player uses
  // (null = whatever the chart says). The shapes on the page move by
  // transpose + chart capo − player capo.
  const [transpose, setTranspose] = useState(0);
  const [capo, setCapo] = useState<number | null>(null);
  // "Paused · tap to play" after a tap on the chart stopped autoscroll.
  const [tapPaused, setTapPaused] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Self-warm this chart's page into the offline cache. An in-app <Link>
  // navigation here never issues a document request — only an RSC flight
  // fetch, which the charts-pages SW rule deliberately ignores — so without
  // this, "a chart you opened is cached on demand" only held for cold loads.
  // The fetch is query-less to hit the one normalized cache slot. Keyed on
  // updatedAt so saving an in-page edit immediately re-caches the fresh
  // render (the warmers keyed on offline setlists don't cover charts outside
  // them).
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !navigator.onLine) return;
    let cancelled = false;
    navigator.serviceWorker.ready.then(() => {
      if (cancelled || !navigator.serviceWorker.controller) return;
      fetch(`/charts/${chart.id}`).catch(() => {
        /* offline after all — the NetworkFirst rule keeps the old entry */
      });
    });
    return () => {
      cancelled = true;
    };
  }, [chart.id, chart.updatedAt]);

  const openEdit = useCallback(() => {
    setPlaying(false);
    stopListeningRef.current();
    cancelAutoStart();
    setEditError(null);
    setForm({
      mode: "edit",
      id: chart.id,
      title: chart.title,
      artist: chart.artist ?? "",
      content: chart.content,
    });
  }, [chart, cancelAutoStart]);

  const closeEdit = useCallback(() => {
    setForm(null);
    setEditError(null);
  }, []);

  const handleEditFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setForm((f) => {
      if (!f) return f;
      const title = f.title.trim() || file.name.replace(/\.[^.]+$/, "").trim();
      return { ...f, content: text, title };
    });
  }, []);

  const saveEdit = useCallback(async () => {
    if (!form) return;
    if (!form.title.trim() || !form.content.trim()) {
      setEditError("Title and chart text are required.");
      return;
    }
    setBusy(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/charts/${form.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          artist: form.artist,
          content: form.content,
        }),
      });
      if (!res.ok) throw new Error("save failed");
      const { chart: updated } = (await res.json()) as { chart: Chart };
      setChart(updated);
      closeEdit();
    } catch {
      setEditError("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }, [form, closeEdit]);

  const speedRef = useRef(SPEED_NOTCHES[speedIdx]);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const accRef = useRef(0);
  // True while a finger is on the screen during playback — the scroll loop
  // holds its travel so it doesn't fight the drag (see the nudge effect).
  const touchActiveRef = useRef(false);
  // When the user last dragged or wheeled the page (pause-at-top).
  const lastGestureRef = useRef(0);
  // Minimal local shape — avoids depending on WakeLock lib.dom types being
  // present, which vary by TS version.
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const wakePendingRef = useRef(false);
  const wakeWantedRef = useRef(false);
  const controlsRef = useRef<HTMLDivElement>(null);

  // Hydrate persisted prefs (speed + font size) after mount. Speed is the
  // song's own stored value snapped to the nearest notch; a song without one
  // stays at the lowest notch. hydratedRef gates the save effect so this
  // initial load can't be clobbered by the default-valued first render
  // writing back over the stored value.
  const hydratedRef = useRef(false);
  useEffect(() => {
    const storedSpeed = localStorage.getItem(speedKeyFor(chart.id));
    const perSong = Number(storedSpeed);
    if (storedSpeed === "tempo") setSpeedIdx(TEMPO_SPEED);
    else if (Number.isFinite(perSong) && perSong > 0)
      setSpeedIdx(nearestNotch(perSong));
    try {
      const k = JSON.parse(localStorage.getItem(keyKeyFor(chart.id)) ?? "null") as { t?: unknown; c?: unknown } | null;
      if (k && Number.isInteger(k.t) && Math.abs(k.t as number) <= 11) setTranspose(k.t as number);
      if (k && Number.isInteger(k.c) && (k.c as number) >= 0 && (k.c as number) <= 7) setCapo(k.c as number);
    } catch {
      /* a bad stored value is just ignored */
    }
    const f = Number(localStorage.getItem(FONT_KEY));
    if (f >= FONT_MIN && f <= FONT_MAX) setFontSize(f);
    // Voice follow needs SpeechRecognition; without it the mode stays "auto"
    // and the Voice segment renders disabled.
    const supported = getSpeechRecognitionCtor() != null;
    setVoiceSupported(supported);
    if (supported && localStorage.getItem(MODE_KEY) === "voice")
      setMode("voice");
    hydratedRef.current = true;
  }, [chart.id]);

  useEffect(() => {
    speedRef.current = speedIdx === TEMPO_SPEED ? TEMPO_SPEED : SPEED_NOTCHES[speedIdx];
    // Don't persist until the stored value has been loaded (see hydratedRef).
    if (!hydratedRef.current) return;
    // This song's pace only — never a global default (see speedKeyFor).
    localStorage.setItem(
      speedKeyFor(chart.id),
      speedIdx === TEMPO_SPEED ? "tempo" : String(SPEED_NOTCHES[speedIdx]),
    );
  }, [speedIdx, chart.id]);

  // Transpose + capo, per song, on this device.
  const setKey = useCallback(
    (t: number, c: number | null) => {
      const tt = ((((t + 6) % 12) + 12) % 12) - 6; // keep within a tritone either way
      setTranspose(tt);
      setCapo(c);
      try {
        if (tt === 0 && c === null) localStorage.removeItem(keyKeyFor(chart.id));
        else localStorage.setItem(keyKeyFor(chart.id), JSON.stringify({ t: tt, c }));
      } catch {
        /* private mode */
      }
    },
    [chart.id],
  );

  useEffect(() => {
    localStorage.setItem(FONT_KEY, String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    localStorage.setItem(MODE_KEY, mode);
  }, [mode]);

  // Measure how many monospace characters fit the content width at the current
  // font size. The hidden span renders 20 chars in the same font; dividing its
  // width gives a per-character width that tracks the font automatically.
  const recomputeCols = useCallback(() => {
    const content = contentRef.current;
    const measure = measureRef.current;
    if (!content || !measure) return;
    const charW = measure.getBoundingClientRect().width / 20;
    const avail = content.clientWidth;
    if (charW <= 0 || avail <= 0) return;
    // -1 char of slack absorbs sub-pixel rounding so a row can't overflow.
    const next = Math.max(MIN_COLS, Math.floor(avail / charW) - 1);
    setCols((prev) => (prev === next ? prev : next));
  }, []);

  // Re-measure on mount, on resize (rotation / window), and whenever the font
  // size changes.
  useEffect(() => {
    recomputeCols();
    const el = contentRef.current;
    const ro = new ResizeObserver(recomputeCols);
    if (el) ro.observe(el);
    window.addEventListener("resize", recomputeCols);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", recomputeCols);
    };
  }, [recomputeCols]);

  useEffect(() => {
    recomputeCols();
  }, [fontSize, recomputeCols]);

  const chartCapo = reading?.capo ?? 0;
  const playCapo = capo ?? chartCapo;
  const shift = transpose + chartCapo - playCapo;
  const baseKey = useMemo(
    () => reading?.key ?? estimateKey(chordSequence(chart.content)),
    [reading, chart.content],
  );
  const shownContent = useMemo(() => {
    if (!shift) return chart.content;
    const flats = baseKey ? flatsFor(shiftKey(baseKey, shift)) : false;
    return transposeChart(chart.content, shift, flats);
  }, [chart.content, shift, baseKey]);
  const blocks = useMemo(() => parseChart(shownContent), [shownContent]);
  // The matcher only reads lyric words, which transposing never touches —
  // keyed on the original text so a key change doesn't lose its place.
  const lyricBlocks = useMemo(() => parseChart(chart.content), [chart.content]);
  const wrapped = useMemo(
    () => (cols == null ? null : blocks.map((b) => wrapBlock(b, cols))),
    [blocks, cols],
  );

  // Tempo-paced scroll: the whole chart takes about as long as the song,
  // guessed from one bar a chord at the reading's tempo (songSeconds). Null
  // without a tempo, and the Tempo speed then falls back to notch 1.
  const tempoSeconds = useMemo(
    () =>
      reading?.bpm
        ? songSeconds(chordSequence(chart.content).length, reading.bpm, reading.timeSignature)
        : null,
    [reading, chart.content],
  );
  const tempoSecsRef = useRef<number | null>(tempoSeconds);
  tempoSecsRef.current = tempoSeconds;

  // Strum suggestions by section header ("[Verse 2]" → the reading's "Verse").
  const strumFor = useMemo(() => {
    const secs = reading?.sections.filter((x) => x.strum) ?? [];
    const norm = (t: string) => t.toLowerCase().replace(/[\[\]]/g, "").replace(/\s*\d+\s*$/, "").replace(/[^a-z ]/g, "").trim();
    return (line: string): string | null => {
      if (!secs.length || !isSectionHeader(line)) return null;
      const n = norm(line);
      const hit = secs.find((x) => norm(x.name) === n) ?? secs.find((x) => n && (norm(x.name).startsWith(n) || n.startsWith(norm(x.name))));
      return hit?.strum ?? null;
    };
  }, [reading]);

  // Stateful lyric-position tracker for voice follow. Rebuilt when the chart
  // text changes (an edit); position deliberately survives pause/resume.
  const matcher = useMemo(
    () => new LyricMatcher(extractLyricWords(lyricBlocks)),
    [lyricBlocks],
  );

  const atBottom = useCallback(
    () =>
      window.innerHeight + window.scrollY >=
      document.documentElement.scrollHeight - 2,
    [],
  );

  // Screen wake lock — best effort. Keeps the phone awake while a chart
  // autoscrolls so it doesn't sleep mid-song. Not supported everywhere.
  const requestWake = useCallback(async () => {
    // One lock at a time: a second request would orphan the first sentinel,
    // which then outlives this page. The browser releases it on its own when
    // the page is hidden (`released` flips), so re-request only then.
    const held = wakeRef.current as { released?: boolean } | null;
    if (held && !held.released) return;
    if (wakePendingRef.current) return;
    wakePendingRef.current = true;
    try {
      const wl = (
        navigator as unknown as {
          wakeLock?: {
            request: (t: "screen") => Promise<{ release: () => Promise<void> }>;
          };
        }
      ).wakeLock;
      if (wl?.request) {
        const lock = await wl.request("screen");
        // Released (page left) while the request was in flight: let it go.
        if (wakeWantedRef.current) wakeRef.current = lock;
        else void lock.release();
      }
    } catch {
      /* ignore — wake lock is a nicety, not required */
    } finally {
      wakePendingRef.current = false;
    }
  }, []);
  const releaseWake = useCallback(() => {
    wakeWantedRef.current = false;
    try {
      void wakeRef.current?.release();
    } catch {
      /* ignore */
    }
    wakeRef.current = null;
  }, []);

  // ——— Voice follow ———————————————————————————————————————————————————————

  const stopListening = useCallback(() => {
    listeningRef.current = false;
    if (voiceRestartTimer.current != null) {
      clearTimeout(voiceRestartTimer.current);
      voiceRestartTimer.current = null;
    }
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onend = null;
      rec.onerror = null;
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    }
    setListening(false);
  }, []);
  stopListeningRef.current = stopListening;

  const startListening = useCallback(() => {
    if (listeningRef.current) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError("Voice follow isn't supported in this browser.");
      return;
    }
    if (matcher.wordCount === 0) {
      setVoiceError("No lyric lines found in this chart to follow.");
      return;
    }
    setVoiceError(null);
    netErrorsRef.current = 0;

    const attach = (rec: SpeechRecognitionLike) => {
      // A new recognizer = a new (empty) transcript. Tell the matcher so its
      // fresh-word bookkeeping restarts with the session.
      matcher.sessionRestarted();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      rec.onresult = (e) => {
        netErrorsRef.current = 0;
        // Full session transcript (final + interim); the matcher only reads
        // the tail, so re-feeding the whole thing every event is fine and
        // keeps this trivially correct across interim revisions.
        let transcript = "";
        for (let i = 0; i < e.results.length; i++) {
          transcript += " " + e.results[i][0].transcript;
        }
        const block = matcher.feed(transcript.trim().split(/\s+/));
        if (block != null) setActiveBlock(block);
      };
      rec.onerror = (e) => {
        const err = e.error ?? "";
        if (err === "not-allowed" || err === "service-not-allowed") {
          stopListening();
          // Safari reports an unreachable speech SERVICE the same way as a
          // permission refusal — with no connection, say what's actually
          // wrong instead of sending the user to mic settings mid-gig.
          setVoiceError(
            err === "service-not-allowed" && !navigator.onLine
              ? "Voice follow needs a connection — switch to Timer."
              : "Mic access was denied — allow it and try again.",
          );
        } else if (err === "audio-capture") {
          stopListening();
          setVoiceError("No microphone found.");
        } else if (err === "network") {
          // A lone blip is transient (onend restarts us), but offline — or
          // failing back-to-back — the restart loop would spin forever.
          netErrorsRef.current += 1;
          if (!navigator.onLine || netErrorsRef.current >= 3) {
            stopListening();
            setVoiceError("Voice follow needs a connection — switch to Timer.");
          }
        }
        // no-speech / aborted: transient — onend restarts us.
      };
      rec.onend = () => {
        // Engines end sessions on silence; keep the follow alive. A fresh
        // instance per restart sidesteps Safari's InvalidStateError on
        // re-starting a used recognizer.
        if (!listeningRef.current) return;
        voiceRestartTimer.current = setTimeout(() => {
          if (!listeningRef.current) return;
          const next = new Ctor();
          attach(next);
          recRef.current = next;
          try {
            next.start();
          } catch {
            /* retried on the next onend */
          }
        }, VOICE_RESTART_MS);
      };
    };

    const rec = new Ctor();
    attach(rec);
    recRef.current = rec;
    listeningRef.current = true;
    setListening(true);
    try {
      rec.start();
    } catch {
      stopListening();
      setVoiceError("Couldn't start the microphone.");
      return;
    }
  }, [matcher, stopListening]);

  // Mic off when the component unmounts (navigating to the next song, etc.).
  useEffect(() => () => stopListeningRef.current(), []);

  // Tap a lyric line while in voice mode to reposition the follow there —
  // the manual escape hatch for repeats/jumps the matcher won't do itself.
  const seekToBlock = useCallback(
    (blockIndex: number) => {
      matcher.seekToBlock(blockIndex);
      setActiveBlock(blockIndex);
    },
    [matcher],
  );

  // Follow-scroll: whenever the highlighted line changes, ease it to the
  // anchor point. Smooth per-line steps — voice mode's analog of the rAF loop.
  useEffect(() => {
    if (mode !== "voice" || activeBlock == null) return;
    const el = contentRef.current?.querySelector(
      `[data-block="${activeBlock}"]`,
    );
    if (!el) return;
    const top =
      window.scrollY +
      el.getBoundingClientRect().top -
      window.innerHeight * VOICE_ANCHOR;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [activeBlock, mode]);

  const switchMode = useCallback(
    (m: ScrollMode) => {
      if (m === mode) return;
      cancelAutoStart();
      setPlaying(false);
      stopListeningRef.current();
      setActiveBlock(null);
      setVoiceError(null);
      setMode(m);
    },
    [mode, cancelAutoStart],
  );

  // ——— Timed autoscroll ———————————————————————————————————————————————————

  // The autoscroll loop. rAF-driven, dt-based so speed is wall-clock px/sec
  // regardless of frame rate. Sub-pixel travel accumulates so slow speeds
  // still move smoothly. Reading speed from a ref means the slider retunes
  // live without restarting the loop.
  useEffect(() => {
    if (!playing) return;
    if (atBottom()) {
      setPlaying(false);
      return;
    }
    const step = (ts: number) => {
      if (lastTsRef.current == null) lastTsRef.current = ts;
      const dt = (ts - lastTsRef.current) / 1000;
      lastTsRef.current = ts;
      // While a finger owns the viewport, emit no travel (a manual nudge
      // repositions without pausing); time spent dragging doesn't accrue.
      if (touchActiveRef.current) {
        accRef.current = 0;
      } else {
        let px = speedRef.current;
        if (px === TEMPO_SPEED) {
          const secs = tempoSecsRef.current;
          const travel = document.documentElement.scrollHeight - window.innerHeight;
          px = secs ? Math.min(60, Math.max(4, travel / secs)) : SPEED_NOTCHES[0];
        }
        accRef.current += px * dt;
        const whole = Math.floor(accRef.current);
        if (whole >= 1) {
          accRef.current -= whole;
          window.scrollBy(0, whole);
        }
        if (atBottom()) {
          setPlaying(false);
          return;
        }
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastTsRef.current = null;
      accRef.current = 0;
    };
  }, [playing, atBottom]);

  // Keep the screen awake for as long as a chart is open — not just while it
  // scrolls. Paused, counting down, or sitting at the bottom between songs
  // is exactly when a phone on a mic stand would otherwise dim and lock. The
  // browser drops the lock when the page is hidden, so re-acquire on return.
  useEffect(() => {
    wakeWantedRef.current = true;
    void requestWake();
    const onVis = () => {
      if (document.visibilityState === "visible") void requestWake();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      releaseWake();
    };
  }, [requestWake, releaseWake]);

  // Track scroll position for the progress bar.
  useEffect(() => {
    const onScroll = () => {
      const max =
        document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max <= 0 ? 1 : Math.min(1, window.scrollY / max));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Stepping into a song from its setlist: count down, then start autoscroll.
  // Keyed on chart.id + autoStart so each song in a setlist walkthrough arms a
  // fresh countdown (the page remounts per song, but this stays correct either
  // way).
  useEffect(() => {
    if (!autoStart) return;
    setAutoStartIn(AUTO_START_SECONDS);
    autoStartTimer.current = setInterval(() => {
      setAutoStartIn((n) => {
        if (n == null) return null;
        if (n <= 1) {
          if (autoStartTimer.current != null) {
            clearInterval(autoStartTimer.current);
            autoStartTimer.current = null;
          }
          startEngineRef.current();
          return null;
        }
        return n - 1;
      });
    }, 1000);
    return () => {
      if (autoStartTimer.current != null) {
        clearInterval(autoStartTimer.current);
        autoStartTimer.current = null;
      }
    };
  }, [autoStart, chart.id, armNonce]);

  // Any manual scroll/touch on the page during the countdown means the user
  // wants to take over — cancel the pending auto-start. Touches on the control
  // bar are excluded so the buttons keep working.
  useEffect(() => {
    if (autoStartIn == null) return;
    const onInteract = (e: Event) => {
      if (controlsRef.current?.contains(e.target as Node)) return;
      cancelAutoStart();
    };
    window.addEventListener("wheel", onInteract, { passive: true });
    window.addEventListener("touchstart", onInteract, { passive: true });
    return () => {
      window.removeEventListener("wheel", onInteract);
      window.removeEventListener("touchstart", onInteract);
    };
  }, [autoStartIn, cancelAutoStart]);

  const toggle = useCallback(() => {
    cancelAutoStart();
    if (mode === "voice") {
      if (listeningRef.current) stopListening();
      else startListening();
      return;
    }
    setPlaying((p) => {
      // Tapping play at the very bottom restarts from the top.
      // (Not the user's scroll — so it mustn't trip pause-at-top.)
      if (!p && atBottom()) {
        lastGestureRef.current = 0;
        window.scrollTo({ top: 0 });
      }
      return !p;
    });
  }, [atBottom, cancelAutoStart, mode, startListening, stopListening]);

  // Any start (play button, space, countdown) clears the tap-paused overlay.
  useEffect(() => {
    if (playing) setTapPaused(false);
  }, [playing]);

  // What the pre-roll countdown fires: the active mode's engine. Kept in a
  // ref so the countdown effect doesn't have to re-arm when the mode flips.
  const startEngineRef = useRef<() => void>(() => {});
  startEngineRef.current = () => {
    if (mode === "voice") startListening();
    else setPlaying(true);
  };

  // A manual nudge does NOT pause autoscroll — on stage a stray brush of the
  // screen must never silently stop the chart; pausing is the play button's
  // job. While a finger is down the rAF loop emits no travel (so it doesn't
  // fight the drag — see step()), then resumes from wherever the nudge left
  // the page.
  useEffect(() => {
    if (!playing) return;
    const down = () => {
      touchActiveRef.current = true;
    };
    const up = (e: TouchEvent) => {
      if (e.touches.length === 0) touchActiveRef.current = false;
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchend", up, { passive: true });
    window.addEventListener("touchcancel", up, { passive: true });
    return () => {
      touchActiveRef.current = false;
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
    };
  }, [playing]);

  // Scrolling back to the top mid-song pauses autoscroll and (in a setlist)
  // re-arms the same countdown as landing on the song fresh — "start this
  // one over" in one gesture. Only the user's own scroll counts: autoscroll
  // never moves up, and the play button's restart-from-top is programmatic.
  useEffect(() => {
    const mark = (e: Event) => {
      // A tap on the control bar isn't a scroll — and Play at the bottom
      // jumps to the top itself, which must not then pause it.
      if (controlsRef.current?.contains(e.target as Node)) return;
      lastGestureRef.current = Date.now();
    };
    // Movement only: a plain tap (cancelling the countdown, say) must not
    // make the next programmatic jump to the top look like the user's.
    const evs = ["touchmove", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, mark));
  }, []);
  useEffect(() => {
    if (!playing || mode !== "auto") return;
    const onScroll = () => {
      if (window.scrollY > 0) return;
      const userScroll =
        touchActiveRef.current ||
        Date.now() - lastGestureRef.current < USER_SCROLL_GRACE_MS;
      if (!userScroll) return;
      setPlaying(false);
      if (autoStart) setArmNonce((n) => n + 1);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [playing, mode, autoStart]);

  // Swipe left → next song, swipe right → previous (setlist mode only). The
  // chart follows the finger once the stroke locks sideways, with the target
  // song's title peeking in from that edge; a short or steep stroke snaps
  // back and is left to the page. Transform is written straight to the DOM so
  // a drag doesn't re-render the whole chart per touchmove.
  const swipeRef = useRef<HTMLDivElement>(null);
  const [swipePeek, setSwipePeek] = useState<"prev" | "next" | null>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  // Keyed on the hrefs, not the objects: prev/next are rebuilt every render,
  // and the peek label's setState re-renders mid-gesture — re-subscribing
  // then would drop the stroke halfway through.
  const prevHref = prev?.href ?? null;
  const nextHref = next?.href ?? null;
  const editing = form != null;
  useEffect(() => {
    if (!prevHref && !nextHref) return;
    if (editing) return;
    let x0 = 0;
    let y0 = 0;
    let state: "idle" | "tracking" | "locked" | "vertical" = "idle";
    let dx = 0;
    let lockedDir: "prev" | "next" = "next";
    const el = () => swipeRef.current;
    const setX = (x: number, animate: boolean) => {
      const e = el();
      if (!e) return;
      e.style.transition = animate ? `transform ${SWIPE_ANIM_MS}ms ease-out` : "";
      e.style.transform = x === 0 ? "" : `translateX(${x}px)`;
      const p = peekRef.current;
      if (p) p.style.opacity = String(Math.min(1, Math.abs(x) / SWIPE_COMMIT_PX));
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        state = "vertical";
        return;
      }
      if (controlsRef.current?.contains(e.target as Node)) {
        state = "vertical";
        return;
      }
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      dx = 0;
      state = "tracking";
    };
    const onMove = (e: TouchEvent) => {
      if (state === "idle" || state === "vertical") return;
      if (e.touches.length !== 1) {
        state = "vertical";
        setX(0, true);
        setSwipePeek(null);
        return;
      }
      const mx = e.touches[0].clientX - x0;
      const my = e.touches[0].clientY - y0;
      if (state === "tracking") {
        if (Math.abs(mx) < SWIPE_LOCK_PX && Math.abs(my) < SWIPE_LOCK_PX) return;
        const dir = mx < 0 ? "next" : "prev";
        const target = dir === "next" ? nextHref : prevHref;
        if (Math.abs(mx) < Math.abs(my) * SWIPE_FLATNESS || !target) {
          state = "vertical";
          return;
        }
        state = "locked";
        lockedDir = dir;
        setSwipePeek(dir);
      }
      // Clamp to the locked direction: a swipe toward Next that drifts back
      // past where it started rests at 0 rather than turning into Prev.
      dx = lockedDir === "next" ? Math.min(0, mx) : Math.max(0, mx);
      setX(dx, false);
    };
    const onEnd = () => {
      if (state !== "locked") {
        state = "idle";
        return;
      }
      state = "idle";
      const target = lockedDir === "next" ? nextHref : prevHref;
      if (Math.abs(dx) >= SWIPE_COMMIT_PX && target) {
        setX(dx < 0 ? -window.innerWidth : window.innerWidth, true);
        window.setTimeout(() => router.push(target), SWIPE_ANIM_MS);
        // The new song remounts this page; if we're somehow still here
        // (navigation failed), bring the chart back rather than leave it
        // off-screen.
        window.setTimeout(() => {
          setX(0, true);
          setSwipePeek(null);
        }, 4000);
        return;
      }
      setX(0, true);
      setSwipePeek(null);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [prevHref, nextHref, editing, router]);

  // Keyboard: space = play/pause, ↑/↓ = speed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSpeedIdx((i) => Math.min(SPEED_NOTCHES.length - 1, i + 1));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSpeedIdx((i) => (i === TEMPO_SPEED ? 0 : Math.max(0, i - 1)));
      } else if (e.key === "n" && next) {
        e.preventDefault();
        router.push(next.href);
      } else if (e.key === "p" && prev) {
        e.preventDefault();
        router.push(prev.href);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, next, prev, router]);

  return (
    <article className="mx-auto max-w-[820px] px-4 pb-40 pt-6 sm:px-6">
      {/* The swipe layer: header + chart + end card follow the finger. The
          fixed control bar and pills stay OUTSIDE it — a transform on an
          ancestor would turn position:fixed into position:absolute. */}
      <div ref={swipeRef}>
      <header className="mb-5">
        <div className="flex items-start justify-between gap-3">
          <Link
            href={back.href}
            className="font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer hover:text-cream"
          >
            {back.label}
          </Link>
          {!form && (
            <div className="flex shrink-0 items-center gap-2">
              {prev && (
                <Link
                  href={prev.href}
                  aria-label={`Previous song: ${prev.title}`}
                  title={`Previous: ${prev.title}`}
                  className="border border-rule/60 px-3 py-1 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dim transition-colors hover:border-cat-practice/60 hover:text-cream"
                >
                  ◂ Prev
                </Link>
              )}
              {next && (
                // Quick jump to the next song in the setlist. Keeps the
                // ?setlist= chain so the next song auto-starts in turn.
                <Link
                  href={next.href}
                  aria-label={`Next song: ${next.title}`}
                  title={`Next: ${next.title}`}
                  className="max-w-[9rem] truncate border border-cat-practice/60 bg-cat-practice/10 px-3 py-1 font-mono text-[0.65rem] uppercase tracking-kicker text-cream transition-colors hover:bg-cat-practice/20"
                >
                  Next ▸
                </Link>
              )}
              {!readOnly && (
                <button
                  onClick={openEdit}
                  disabled={!online}
                  title={!online ? "Connect to edit" : undefined}
                  className="border border-rule/60 px-3 py-1 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dim transition-colors hover:border-cat-practice/60 hover:text-cream disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Edit
                </button>
              )}
            </div>
          )}
        </div>
        {setlist && setlist.total > 0 && (
          <p className="mt-2 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">
            Song {setlist.position} of {setlist.total}
          </p>
        )}
        <h1 className="mt-2 font-display text-2xl text-cream">{chart.title}</h1>
        {chart.artist && (
          <p className="mt-0.5 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim">
            {chart.artist}
          </p>
        )}
      </header>

      {!form && (
        <ChartInsights
          chart={chart}
          analysis={analysis}
          canRead={canRead}
          online={online}
          readOnly={readOnly}
          onChart={setChart}
          onReading={setReading}
          shownContent={shownContent}
          transpose={transpose}
          capo={capo}
          onKey={setKey}
        />
      )}

      {form ? (
        <ChartForm
          form={form}
          setForm={setForm}
          busy={busy}
          error={editError}
          onSave={saveEdit}
          onCancel={closeEdit}
          onPickFile={() => fileRef.current?.click()}
          fileRef={fileRef}
          onFile={handleEditFile}
        />
      ) : (
        // Chord-aligned line wrapping (see lib/chord-wrap.ts). We measure how
        // many monospace columns fit the current width/font, wrap each lyric
        // line on word boundaries, and slice the chord line at the same columns
        // so chords stay locked over their syllable — never scrolls sideways.
        <div
          ref={contentRef}
          style={{ fontSize: `${fontSize}px`, lineHeight: 1.5 }}
          className="relative font-mono text-cream"
          // A clean tap on the chart pauses Timer autoscroll (a drag never
          // fires a click, so a nudge still never stops it). The overlay
          // says so loudly and is the way back.
          onClick={() => {
            if (mode !== "auto" || !playing) return;
            setPlaying(false);
            setTapPaused(true);
          }}
        >
          {/* Hidden ruler: 20 chars in the same font → per-character width. */}
          <span
            ref={measureRef}
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 -z-10 select-none whitespace-pre opacity-0"
          >
            00000000000000000000
          </span>

          {wrapped == null ? (
            // Pre-measure / no-JS / SSR fallback: the raw text, char-wrapped so
            // it never scrolls horizontally. The full chart text is always in
            // the HTML (offline cache); JS reflows it to the aligned wrap on
            // mount.
            <pre className="whitespace-pre-wrap break-all font-mono">
              {shownContent}
            </pre>
          ) : (
            wrapped.map((rows, bi) => (
              <Fragment key={bi}>
                {rows.map((row, ri) => {
                  if (row.blank) {
                    return (
                      <div key={ri} className="whitespace-pre" aria-hidden>
                        {" "}
                      </div>
                    );
                  }
                  // In voice mode every line is a tap target (reposition the
                  // follow) and the matcher's current line gets the accent
                  // wash. The negative margin + matching padding widens the
                  // highlight without shifting the text a single pixel.
                  const active = mode === "voice" && activeBlock === bi;
                  return (
                    <div
                      key={ri}
                      data-block={bi}
                      onClick={
                        mode === "voice" ? () => seekToBlock(bi) : undefined
                      }
                      className={`-mx-1.5 whitespace-pre rounded-sm px-1.5 transition-colors duration-300 ${
                        active ? "bg-cat-practice/20" : ""
                      } ${mode === "voice" ? "cursor-pointer" : ""}`}
                    >
                      {row.chord != null && (
                        <span className="block leading-tight">{row.chord}</span>
                      )}
                      {(row.text !== "" || row.chord == null) && (
                        <span className="block">
                          {row.text || " "}
                          {row.chord == null && strumFor(row.text) && (
                            <StrumGrid pattern={strumFor(row.text)!} className="ml-3 whitespace-normal" />
                          )}
                        </span>
                      )}
                    </div>
                  );
                })}
              </Fragment>
            ))
          )}
        </div>
      )}

      {/* End of song: a modest pointer to what's next, in the flow of the
          page so it never covers the chart — it simply comes into view as
          the last lines scroll up. */}
      {setlist && !form && (
        <div className="mt-10 border-t border-rule/40 pt-4">
          {next ? (
            <Link
              href={next.href}
              className="flex items-baseline justify-between gap-3 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim transition-colors hover:text-cream"
            >
              <span className="min-w-0 truncate">
                Up next ·{" "}
                <span className="normal-case tracking-normal text-cream">
                  {next.title}
                </span>
              </span>
              <span className="shrink-0 text-cat-practice">▸</span>
            </Link>
          ) : (
            <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">
              End of {setlist.name}
            </p>
          )}
        </div>
      )}
      </div>

      {/* Swipe peek: the target song's title, fading in from the edge it's
          coming from. Opacity is driven from the drag (see the swipe effect). */}
      {swipePeek && (
        <div
          ref={peekRef}
          aria-hidden
          style={{ opacity: 0 }}
          className={`pointer-events-none fixed top-1/2 z-40 max-w-[45vw] -translate-y-1/2 truncate rounded-full border border-cat-practice/60 bg-ink/90 px-3 py-1.5 font-mono text-[0.7rem] text-cream shadow-lg shadow-black/40 ${
            swipePeek === "next" ? "right-3" : "left-3"
          }`}
        >
          {swipePeek === "next"
            ? `${next?.title ?? ""} ▸`
            : `◂ ${prev?.title ?? ""}`}
        </div>
      )}

      {/* Pre-roll countdown — anchored at the TOP, not centered. Any scroll
          cancels the countdown, so while it's visible the page is at scroll
          top, where the viewport shows the title header — the pill sits over
          that instead of covering lyrics mid-chart. Only the pill itself is
          interactive so the chart stays readable/tappable underneath. */}
      {tapPaused && !playing && !form && portalReady && createPortal(
        <button
          type="button"
          onClick={() => {
            setTapPaused(false);
            if (!atBottom()) setPlaying(true);
          }}
          className="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cat-practice bg-ink/95 px-6 py-4 font-mono text-sm uppercase tracking-kicker text-cream shadow-lg shadow-black/50"
        >
          Paused · tap to play
        </button>,
        document.body,
      )}

      {autoStartIn != null && !form && portalReady && createPortal(
        // Portaled to <body>: <main> is its own stacking context (relative
        // z-10) under the sticky masthead (z-40), so a fixed pill inside the
        // page sat BEHIND the masthead and the countdown ran invisibly.
        <div
          className="pointer-events-none fixed inset-x-0 z-50 flex lg:left-52 justify-center px-4"
          style={{ top: "calc(env(safe-area-inset-top) + 0.75rem)" }}
        >
          <button
            onClick={cancelAutoStart}
            className="pointer-events-auto rounded-full border border-cat-practice/60 bg-ink/90 px-4 py-2 font-mono text-[0.75rem] text-cream shadow-lg shadow-black/40 backdrop-blur transition-colors hover:bg-ink"
          >
            {mode === "voice" ? "Voice follow" : "Autoscroll"} in {autoStartIn}
            s · tap to cancel
          </button>
        </div>
      , document.body)}

      {/* Fixed control bar — hidden while editing. */}
      {!form && (
      <div
        ref={controlsRef}
        className="fixed inset-x-0 bottom-0 z-30 border-t lg:left-52 border-rule/60 bg-ink/95 backdrop-blur"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div
          className="h-0.5 bg-cat-practice transition-[width] duration-150"
          style={{ width: `${Math.round(progress * 100)}%` }}
          role="progressbar"
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
        />
        <div className="mx-auto flex max-w-[820px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <button
            onClick={toggle}
            aria-label={
              mode === "voice"
                ? listening
                  ? "Stop voice follow"
                  : "Start voice follow"
                : playing
                  ? "Pause autoscroll"
                  : "Start autoscroll"
            }
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-cat-practice/60 text-cream transition-colors hover:bg-cat-practice/30 ${
              listening ? "bg-cat-practice/40" : "bg-cat-practice/15"
            }`}
          >
            {mode === "voice" ? (
              listening ? (
                <StopIcon />
              ) : (
                <MicIcon />
              )
            ) : playing ? (
              <PauseIcon />
            ) : (
              <PlayIcon />
            )}
          </button>

          {/* Scroll-mode switch: constant-speed vs follow-the-singer. */}
          <div
            role="radiogroup"
            aria-label="Scroll mode"
            className="flex shrink-0 overflow-hidden rounded-full border border-rule/60 font-mono text-[0.6rem] uppercase tracking-kicker"
          >
            <button
              role="radio"
              aria-checked={mode === "auto"}
              onClick={() => switchMode("auto")}
              className={`px-2.5 py-1.5 transition-colors ${
                mode === "auto"
                  ? "bg-cat-practice/25 text-cream"
                  : "text-cream-dimmer hover:text-cream"
              }`}
            >
              Timer
            </button>
            <button
              role="radio"
              aria-checked={mode === "voice"}
              onClick={() => switchMode("voice")}
              disabled={!voiceSupported}
              title={
                !voiceSupported
                  ? "Speech recognition isn't supported in this browser"
                  : undefined
              }
              className={`border-l border-rule/60 px-2.5 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                mode === "voice"
                  ? "bg-cat-practice/25 text-cream"
                  : "text-cream-dimmer hover:text-cream"
              }`}
            >
              Voice
            </button>
          </div>

          {mode === "auto" ? (
            <div className="flex min-w-[140px] flex-1 items-center gap-2">
              <span className="font-mono text-[0.6rem] uppercase tracking-kicker text-cream-dimmer">
                Speed
              </span>
              {/* Seven discrete notches (1 = slowest) instead of a free
                  slider — big tap targets beat fine-grained control at a
                  gig, and every useful speed lives on a notch. */}
              <div
                role="radiogroup"
                aria-label="Autoscroll speed"
                className="flex flex-1 overflow-hidden rounded-full border border-rule/60 font-mono text-[0.65rem]"
              >
                {SPEED_NOTCHES.map((px, i) => (
                  <button
                    key={px}
                    role="radio"
                    aria-checked={speedIdx === i}
                    aria-label={`Speed ${i + 1} of ${SPEED_NOTCHES.length}`}
                    onClick={() => setSpeedIdx(i)}
                    className={`flex-1 py-1.5 tabular-nums transition-colors ${
                      i > 0 ? "border-l border-rule/60" : ""
                    } ${
                      speedIdx === i
                        ? "bg-cat-practice/25 text-cream"
                        : "text-cream-dimmer hover:text-cream"
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
                {/* Follow the song's tempo: the chart lasts about as long
                    as the song (one bar a chord at the read tempo). */}
                {tempoSeconds != null && (
                  <button
                    role="radio"
                    aria-checked={speedIdx === TEMPO_SPEED}
                    aria-label={`Song tempo, about ${Math.round(tempoSeconds / 60)} minutes`}
                    title={`Paced to ${reading?.bpm} BPM, about ${Math.max(1, Math.round(tempoSeconds / 60))} min for the chart`}
                    onClick={() => setSpeedIdx(TEMPO_SPEED)}
                    className={`border-l border-rule/60 px-2 py-1.5 transition-colors ${
                      speedIdx === TEMPO_SPEED
                        ? "bg-cat-practice/25 text-cream"
                        : "text-cream-dimmer hover:text-cream"
                    }`}
                  >
                    ♩{reading?.bpm}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div
              className="flex min-w-[140px] flex-1 items-center gap-2 font-mono text-[0.65rem] text-cream-dim"
              aria-live="polite"
            >
              {listening ? (
                <>
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cat-practice opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-cat-practice" />
                  </span>
                  <span className="truncate">
                    Listening — sing and the chart follows
                  </span>
                </>
              ) : (
                <span className="truncate">
                  {voiceError ?? "Tap the mic, then sing · tap a line to jump"}
                </span>
              )}
            </div>
          )}

          <div className="flex shrink-0 items-center gap-1">
            <CtrlBtn
              label="Smaller text"
              onClick={() =>
                setFontSize((f) => Math.max(FONT_MIN, f - FONT_STEP))
              }
            >
              A−
            </CtrlBtn>
            <CtrlBtn
              label="Larger text"
              onClick={() =>
                setFontSize((f) => Math.min(FONT_MAX, f + FONT_STEP))
              }
            >
              A+
            </CtrlBtn>
            <CtrlBtn
              label="Scroll to top"
              onClick={() => {
                setPlaying(false);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              ↑
            </CtrlBtn>
          </div>
        </div>
      </div>
      )}
    </article>
  );
}

function CtrlBtn({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className="flex h-8 min-w-8 items-center justify-center px-1.5 font-mono text-xs text-cream-dim transition-colors hover:text-cream"
    >
      {children}
    </button>
  );
}

function PlayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M4 2.5v11l9-5.5z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="3.5" y="2.5" width="3" height="11" />
      <rect x="9.5" y="2.5" width="3" height="11" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="6" y="1.5" width="4" height="8" rx="2" />
      <path
        d="M3.5 7.5a4.5 4.5 0 0 0 9 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <rect x="7.4" y="12" width="1.2" height="2.5" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="3.5" y="3.5" width="9" height="9" rx="1" />
    </svg>
  );
}
