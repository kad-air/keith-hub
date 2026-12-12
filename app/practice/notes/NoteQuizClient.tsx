"use client";

// Fretboard notes: learn where every note lives. "Find G on the A string"
// (tap the fret, or play it into the mic) and "What note is this?" (a dot on
// the neck, pick its name). Every answer is kept per string and note, and the
// next question leans toward the ones you miss or are slow on. The engine is
// lib/practice/noteQuiz.ts (pure, held by `npm run check:note-quiz`); the mic
// is Scale Hero's (components/scale-hero/useMic.ts), reused as is.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fretboard } from "@/components/fretboard/Fretboard";
import type { FretboardNote } from "@/components/fretboard/types";
import { MicHelp } from "@/components/scale-hero/MicHelp";
import { useMic } from "@/components/scale-hero/useMic";
import { useScaleHeroSettings } from "@/components/scale-hero/useSettings";
import { gateFor, type AnalysisFrame } from "@/lib/scale-hero/frames";
import type { TrackerEvent } from "@/lib/scale-hero/noteEvents";
import {
  DEFAULT_QUIZ,
  STRINGS,
  STRING_NAMES,
  cellKey,
  cellsInPlay,
  checkName,
  checkTap,
  emptyStats,
  isNatural,
  judgeHeard,
  mastery,
  mergeStats,
  midiAt,
  nextQuestion,
  normalizeQuiz,
  normalizeStats,
  pcLabel,
  pcOf,
  pcShort,
  recordAnswer,
  weakest,
  type Cell,
  type Question,
  type QuizSettings,
  type QuizStats,
  type StringNum,
} from "@/lib/practice/noteQuiz";

const LS_KEY = "fretboard-notes:v1";
const NEXT_AFTER_RIGHT_MS = 700;
/** In mic mode, this many wrong notes reveal the answer. */
const MIC_WRONG_LIMIT = 3;

type Feedback =
  | { kind: "right"; fret?: number; pc?: number }
  | { kind: "wrong"; fret?: number; pc?: number; note?: string }
  | { kind: "revealed" };

type Session = { n: number; right: number; msSum: number; rightCount: number };

function readLocal(): { stats: QuizStats; settings: QuizSettings } {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? "{}");
    return { stats: normalizeStats(raw.stats), settings: normalizeQuiz(raw.settings ?? DEFAULT_QUIZ) };
  } catch {
    return { stats: emptyStats(), settings: DEFAULT_QUIZ };
  }
}

function writeLocal(stats: QuizStats, settings: QuizSettings) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ stats, settings }));
  } catch {}
}

const cellName = (c: Cell) => `${pcShort(c.pc)} on the ${STRING_NAMES[c.string]} string`;

export function NoteQuizClient() {
  const [settings, setSettings] = useState<QuizSettings>(DEFAULT_QUIZ);
  const [stats, setStats] = useState<QuizStats>(emptyStats);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState<Question | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [session, setSession] = useState<Session>({ n: 0, right: 0, msSum: 0, rightCount: 0 });
  const [useMicAnswers, setUseMicAnswers] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const missedRef = useRef(false);
  const wrongNotesRef = useRef(0);
  const askedAtRef = useRef(0);
  const askedCtxRef = useRef(0);
  const settledRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const pushTimer = useRef<number | null>(null);

  // ── Load: this phone first, then merge the server's copy ──────────────
  useEffect(() => {
    const local = readLocal();
    setStats(local.stats);
    setSettings(local.settings);
    setLoaded(true);
    let cancelled = false;
    fetch("/api/practice/notes")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j) return;
        const merged = mergeStats(readLocal().stats, normalizeStats(j.stats));
        setStats(merged);
        // The phone's settings win if it has any saved; otherwise take the server's.
        const hasLocal = (() => {
          try {
            return !!JSON.parse(localStorage.getItem(LS_KEY) ?? "null")?.settings;
          } catch {
            return false;
          }
        })();
        const s = hasLocal ? readLocal().settings : normalizeQuiz(j.settings);
        setSettings(s);
        writeLocal(merged, s);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const pushServer = useCallback((body: { stats?: QuizStats; settings?: QuizSettings }, soon = false) => {
    const send = () =>
      fetch("/api/practice/notes", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,
      }).catch(() => {});
    if (soon) return void send();
    if (pushTimer.current) window.clearTimeout(pushTimer.current);
    pushTimer.current = window.setTimeout(send, 2000);
  }, []);

  // Flush the record when the page is put away.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden") {
        fetch("/api/practice/notes", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ stats: statsRef.current }),
          keepalive: true,
        }).catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, []);

  // ── Mic (Scale Hero's engine) ───────────────────────────────────────────
  const [shSettings] = useScaleHeroSettings();
  const gate = useMemo(
    () => gateFor(shSettings.noiseFloorDb, shSettings.instrument),
    [shSettings.noiseFloorDb, shSettings.instrument],
  );
  const [level, setLevel] = useState(-120);
  const lastPaint = useRef(0);
  const onFrames = useCallback((frames: AnalysisFrame[]) => {
    const now = performance.now();
    if (now - lastPaint.current < 120) return;
    lastPaint.current = now;
    setLevel(frames[frames.length - 1]?.db ?? -120);
  }, []);
  const heardRef = useRef<(midi: number, onset: number) => void>(() => {});
  const onEvents = useCallback((events: TrackerEvent[]) => {
    for (const e of events) if (e.type === "note") heardRef.current(e.note.midi, e.note.onsetTime);
  }, []);
  const mic = useMic(gate, onFrames, onEvents);
  const micOn = mic.state === "running";

  // ── Questions ───────────────────────────────────────────────────────────
  const ask = useCallback((last: Cell | null) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const next = nextQuestion(statsRef.current, settingsRef.current, Math.random, last);
    missedRef.current = false;
    wrongNotesRef.current = 0;
    settledRef.current = false;
    askedAtRef.current = performance.now();
    askedCtxRef.current = mic.engine.current?.ctx?.currentTime ?? 0;
    setFeedback(null);
    setHint(null);
    setQ(next);
  }, [mic.engine]);

  // First question once loaded, and a fresh one whenever the settings really
  // change (the server's copy arriving with the same values must not
  // replace a question mid-answer).
  const settingsSig = JSON.stringify(settings);
  useEffect(() => {
    if (loaded) ask(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, settingsSig]);

  const settle = useCallback(
    (right: boolean, fb: Feedback) => {
      if (!q || settledRef.current) return;
      settledRef.current = true;
      const ms = performance.now() - askedAtRef.current;
      const firstTry = right && !missedRef.current;
      const next = recordAnswer(statsRef.current, q.cell, firstTry, ms, Date.now());
      setStats(next);
      writeLocal(next, settingsRef.current);
      pushServer({ stats: next });
      setSession((s) => ({
        n: s.n + 1,
        right: s.right + (firstTry ? 1 : 0),
        msSum: s.msSum + (right ? ms : 0),
        rightCount: s.rightCount + (right ? 1 : 0),
      }));
      setFeedback(fb);
      if (firstTry) timerRef.current = window.setTimeout(() => ask(q.cell), NEXT_AFTER_RIGHT_MS);
    },
    [q, ask, pushServer],
  );

  const onTapFret = useCallback(
    (fret: number) => {
      if (!q || q.kind !== "find" || settledRef.current) return;
      if (fret < settings.minFret || fret > settings.maxFret) return;
      if (checkTap(q, fret)) settle(true, { kind: "right", fret });
      else {
        missedRef.current = true;
        settle(false, { kind: "wrong", fret });
      }
    },
    [q, settings.minFret, settings.maxFret, settle],
  );

  const onPick = useCallback(
    (pc: number) => {
      if (!q || q.kind !== "name" || settledRef.current) return;
      if (checkName(q, pc)) settle(true, { kind: "right", pc });
      else {
        missedRef.current = true;
        settle(false, { kind: "wrong", pc });
      }
    },
    [q, settle],
  );

  // What the mic heard, judged against the open question.
  heardRef.current = (midi: number, onset: number) => {
    if (!useMicAnswers || !q || q.kind !== "find" || settledRef.current) return;
    // A note that started before the question (the last answer still ringing) is not an answer.
    if (onset < askedCtxRef.current + 0.05) return;
    const v = judgeHeard(q, midi);
    if (v.verdict === "right") {
      settle(true, { kind: "right", fret: v.fret });
    } else if (v.verdict === "octave") {
      setHint(`That's a ${pcShort(pcOf(midi))}, but not one the ${STRING_NAMES[q.cell.string]} string plays here. Try it on that string.`);
    } else {
      missedRef.current = true;
      wrongNotesRef.current += 1;
      if (wrongNotesRef.current >= MIC_WRONG_LIMIT) {
        settle(false, { kind: "wrong", note: pcShort(pcOf(midi)) });
      } else {
        setHint(`Heard ${pcShort(pcOf(midi))}. Try again.`);
      }
    }
  };

  const reveal = useCallback(() => {
    if (!q || settledRef.current) return;
    missedRef.current = true;
    settle(false, { kind: "revealed" });
  }, [q, settle]);

  // Enter / space: next question once this one is settled.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if ((e.key === "Enter" || e.key === " ") && settledRef.current && q) {
        e.preventDefault();
        ask(q.cell);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, ask]);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<QuizSettings>) => {
      const next = normalizeQuiz({ ...settingsRef.current, ...patch });
      setSettings(next);
      writeLocal(statsRef.current, next);
      pushServer({ settings: next }, true);
    },
    [pushServer],
  );

  const resetProgress = useCallback(() => {
    if (!window.confirm("Reset your fretboard-notes progress on every device?")) return;
    const empty = emptyStats();
    setStats(empty);
    writeLocal(empty, settingsRef.current);
    setSession({ n: 0, right: 0, msSum: 0, rightCount: 0 });
    fetch("/api/practice/notes", { method: "DELETE" }).catch(() => {});
  }, []);

  // ── Drawing ─────────────────────────────────────────────────────────────
  const frets = Math.max(5, settings.maxFret);
  const boardNotes = useMemo<FretboardNote[]>(() => {
    if (!q) return [];
    const s = q.cell.string;
    const out: FretboardNote[] = [];
    if (q.kind === "find") {
      if (!feedback) {
        // Mark the asked string so it is obvious where to look.
        for (let f = settings.minFret; f <= settings.maxFret; f++) out.push({ string: s, fret: f, role: "ghost" });
        return out;
      }
      for (const f of q.frets) out.push({ string: s, fret: f, role: "root", label: pcShort(q.cell.pc) });
      if (feedback.kind === "wrong" && feedback.fret !== undefined) {
        out.push({ string: s, fret: feedback.fret, role: "chord", label: pcShort(pcOf(midiAt(s, feedback.fret))) });
      }
      return out;
    }
    out.push({
      string: s,
      fret: q.fret,
      role: feedback ? "root" : "scale",
      label: feedback ? pcShort(q.cell.pc) : "?",
    });
    return out;
  }, [q, feedback, settings.minFret, settings.maxFret]);

  const inPlay = useMemo(() => cellsInPlay(settings), [settings]);
  const weak = useMemo(
    () => weakest(stats, inPlay).filter((w) => w.m !== null && w.m < 0.75).slice(0, 5),
    [stats, inPlay],
  );
  const known = useMemo(
    () => inPlay.filter((c) => (mastery(stats.cells[cellKey(c)]) ?? 0) >= 0.75).length,
    [stats, inPlay],
  );

  const prompt = (() => {
    if (!q) return null;
    if (q.kind === "find") {
      return (
        <>
          Find <b className="text-cream">{pcLabel(q.cell.pc)}</b> on the{" "}
          <b className="text-cream">{STRING_NAMES[q.cell.string]}</b> string
        </>
      );
    }
    return (
      <>
        What note is this, on the <b className="text-cream">{STRING_NAMES[q.cell.string]}</b> string, fret{" "}
        <b className="text-cream">{q.fret}</b>?
      </>
    );
  })();

  const feedbackLine = (() => {
    if (!q || !feedback) return null;
    if (feedback.kind === "right") return <span className="text-cat-practice">Right.</span>;
    const where =
      q.kind === "find"
        ? `${pcShort(q.cell.pc)} is at fret ${q.frets.join(" and ")} on the ${STRING_NAMES[q.cell.string]} string.`
        : `It's ${pcLabel(q.cell.pc)}.`;
    let lead = "";
    if (feedback.kind === "wrong") {
      if (feedback.fret !== undefined) lead = `That fret is ${pcShort(pcOf(midiAt(q.cell.string, feedback.fret)))}. `;
      else if (feedback.pc !== undefined) lead = `Not ${pcShort(feedback.pc)}. `;
      else if (feedback.note) lead = `Heard ${feedback.note}. `;
    }
    return (
      <span className="text-accent">
        {lead}
        {where}
      </span>
    );
  })();

  const avgMs = session.rightCount ? session.msSum / session.rightCount : null;

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <header className="mb-4">
        <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cat-practice">Practice · Fretboard notes</p>
        <h1 className="mt-1 font-display text-2xl text-cream">Fretboard notes</h1>
        <p className="mt-1 text-sm text-cream-dim">
          Learn where every note lives. Questions lean toward the notes you miss or are slow on.
        </p>
      </header>

      {/* Mode + mic */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented
          label="Question"
          value={settings.mode}
          options={[
            { value: "find", label: "Find it" },
            { value: "name", label: "Name it" },
            { value: "mix", label: "Mix" },
          ]}
          onChange={(v) => updateSettings({ mode: v as QuizSettings["mode"] })}
        />
        {settings.mode !== "name" && (
          <label className="flex min-h-[40px] items-center gap-2 text-sm text-cream-dim">
            <input
              type="checkbox"
              checked={useMicAnswers}
              onChange={(e) => {
                const on = e.target.checked;
                setUseMicAnswers(on);
                if (on && !micOn) {
                  void mic.start().then(() => {
                    askedCtxRef.current = mic.engine.current?.ctx?.currentTime ?? 0;
                  });
                }
                if (!on && micOn) mic.stop();
              }}
              className="h-5 w-5 accent-[rgb(var(--cat-practice))]"
            />
            Answer by playing (mic)
          </label>
        )}
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className="ml-auto min-h-[40px] rounded-sm border border-rule/60 px-3 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim"
          aria-expanded={showSettings}
        >
          {showSettings ? "Done" : "Strings & frets"}
        </button>
      </div>

      {mic.error && useMicAnswers && <MicHelp kind={mic.error} />}

      {showSettings && <SettingsPanel settings={settings} onChange={updateSettings} />}

      {/* The question */}
      <section className="rounded-md border border-rule/60 bg-ink-raised/30 p-4" aria-live="polite">
        {q ? (
          <>
            <p className="font-display text-xl leading-snug text-cream-dim sm:text-2xl">{prompt}</p>
            <p className="mt-1 min-h-[1.5rem] text-sm">
              {feedbackLine ??
                (hint ? (
                  <span className="text-cream-dim">{hint}</span>
                ) : q.kind === "find" ? (
                  <span className="text-cream-dimmer">
                    {useMicAnswers && micOn ? "Play it, or tap the fret." : "Tap the fret."}
                  </span>
                ) : (
                  <span className="text-cream-dimmer">Pick its name below.</span>
                ))}
            </p>
            {useMicAnswers && micOn && q.kind === "find" && <MicLevel db={level} floor={gate.noiseFloorDb + gate.marginDb} />}

            <div className="mt-3">
              <Fretboard
                notes={boardNotes}
                frets={frets}
                onTap={q.kind === "find" ? (_s, f) => onTapFret(f) : undefined}
                className="block w-full"
                ariaLabel="Fretboard"
              />
            </div>

            {q.kind === "find" && !feedback && (
              <div className="mt-3 sm:hidden">
                <p className="mb-1 font-mono text-[0.6rem] uppercase tracking-kicker text-cream-dimmer">
                  Or pick the fret
                </p>
                <div className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: settings.maxFret - settings.minFret + 1 }, (_, i) => settings.minFret + i).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => onTapFret(f)}
                      className="min-h-[44px] rounded-sm border border-rule/60 bg-ink font-mono text-base tabular-nums text-cream"
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {q.kind === "name" && (
              <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {Array.from({ length: 12 }, (_, pc) => pc)
                  .filter((pc) => !settings.naturalsOnly || isNatural(pc))
                  .map((pc) => {
                    const chosen = feedback && "pc" in feedback && feedback.pc === pc;
                    const isAnswer = feedback && pc === q.cell.pc;
                    return (
                      <button
                        key={pc}
                        type="button"
                        disabled={!!feedback}
                        onClick={() => onPick(pc)}
                        className={[
                          "min-h-[48px] rounded-sm border font-display text-lg",
                          isAnswer
                            ? "border-cat-practice bg-cat-practice/20 text-cream"
                            : chosen
                              ? "border-accent bg-accent/15 text-cream"
                              : "border-rule/60 bg-ink text-cream",
                        ].join(" ")}
                      >
                        {isNatural(pc) ? pcShort(pc) : pcLabel(pc)}
                      </button>
                    );
                  })}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!feedback ? (
                <button
                  type="button"
                  onClick={reveal}
                  className="min-h-[40px] rounded-sm border border-rule/60 px-3 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim"
                >
                  Show me
                </button>
              ) : feedback.kind !== "right" || missedRef.current ? (
                <button
                  type="button"
                  onClick={() => ask(q.cell)}
                  className="min-h-[42px] rounded-sm bg-cat-practice px-5 font-mono text-sm uppercase tracking-kicker text-ink"
                >
                  Next
                </button>
              ) : null}
              <p className="ml-auto font-mono text-[0.7rem] tabular-nums text-cream-dimmer">
                This session {session.right}/{session.n}
                {avgMs !== null ? ` · ${(avgMs / 1000).toFixed(1)} s avg` : ""}
              </p>
            </div>
          </>
        ) : (
          <p className="text-sm text-cream-dim">Pick at least one string with a note in range.</p>
        )}
      </section>

      {/* Progress */}
      <section className="mt-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-xl text-cream">Your neck</h2>
          <p className="font-mono text-[0.7rem] tabular-nums text-cream-dimmer">
            {known}/{inPlay.length} known · {stats.total} answered
          </p>
        </div>
        <p className="mt-1 text-sm text-cream-dim">
          Each square is one note on one string. Brighter means you get it right, and quickly; an outline means you
          haven&rsquo;t been asked yet.
        </p>
        <MasteryGrid stats={stats} settings={settings} />

        {weak.length > 0 && (
          <>
            <h3 className="mt-5 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">Weak spots</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {weak.map(({ cell }) => {
                const r = stats.cells[cellKey(cell)];
                return (
                  <li key={cellKey(cell)} className="flex justify-between gap-3 text-cream-dim">
                    <span>{cellName(cell)}</span>
                    <span className="font-mono tabular-nums text-cream-dimmer">
                      {r.right}/{r.n} right{r.ms !== null ? ` · ${(r.ms / 1000).toFixed(1)} s` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <button
          type="button"
          onClick={resetProgress}
          className="mt-6 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer underline-offset-4 hover:underline"
        >
          Reset progress
        </button>
      </section>
    </article>
  );
}

// ── Pieces ────────────────────────────────────────────────────────────────

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-sm border border-rule/60 bg-ink-raised/30 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={[
            "min-h-[38px] rounded-sm px-3 text-sm",
            value === o.value ? "bg-cat-practice text-ink" : "text-cream-dim",
          ].join(" ")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const FRET_RANGES: { label: string; min: number; max: number }[] = [
  { label: "Open–5", min: 0, max: 5 },
  { label: "5–9", min: 5, max: 9 },
  { label: "7–12", min: 7, max: 12 },
  { label: "Open–12", min: 0, max: 12 },
];

function SettingsPanel({
  settings,
  onChange,
}: {
  settings: QuizSettings;
  onChange: (p: Partial<QuizSettings>) => void;
}) {
  const toggleString = (s: StringNum) => {
    const has = settings.strings.includes(s);
    const next = has ? settings.strings.filter((x) => x !== s) : [...settings.strings, s];
    if (next.length) onChange({ strings: STRINGS.filter((x) => next.includes(x)) });
  };
  return (
    <section className="mb-4 space-y-3 rounded-md border border-rule/60 p-4">
      <div>
        <p className="mb-1 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">Strings</p>
        <div className="flex flex-wrap gap-1.5">
          {[...STRINGS].reverse().map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={settings.strings.includes(s)}
              onClick={() => toggleString(s)}
              className={[
                "min-h-[40px] min-w-[52px] rounded-sm border px-2 text-sm",
                settings.strings.includes(s)
                  ? "border-cat-practice bg-cat-practice/20 text-cream"
                  : "border-rule/60 text-cream-dim",
              ].join(" ")}
            >
              {STRING_NAMES[s]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1 font-mono text-[0.65rem] uppercase tracking-kicker text-cream-dimmer">Frets</p>
        <div className="flex flex-wrap gap-1.5">
          {FRET_RANGES.map((r) => {
            const on = settings.minFret === r.min && settings.maxFret === r.max;
            return (
              <button
                key={r.label}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ minFret: r.min, maxFret: r.max })}
                className={[
                  "min-h-[40px] rounded-sm border px-3 text-sm",
                  on ? "border-cat-practice bg-cat-practice/20 text-cream" : "border-rule/60 text-cream-dim",
                ].join(" ")}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </div>
      <label className="flex min-h-[40px] items-center gap-2 text-sm text-cream-dim">
        <input
          type="checkbox"
          checked={settings.naturalsOnly}
          onChange={(e) => onChange({ naturalsOnly: e.target.checked })}
          className="h-5 w-5 accent-[rgb(var(--cat-practice))]"
        />
        Natural notes only (no sharps or flats)
      </label>
    </section>
  );
}

function MasteryGrid({ stats, settings }: { stats: QuizStats; settings: QuizSettings }) {
  const pcs = Array.from({ length: 12 }, (_, i) => i).filter((pc) => !settings.naturalsOnly || isNatural(pc));
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full border-separate" style={{ borderSpacing: 3 }}>
        <thead>
          <tr>
            <th />
            {pcs.map((pc) => (
              <th key={pc} className="font-mono text-[0.65rem] font-normal text-cream-dimmer">
                {pcShort(pc)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {STRINGS.map((s) => {
            const active = settings.strings.includes(s);
            return (
              <tr key={s} className={active ? "" : "opacity-35"}>
                <th className="whitespace-nowrap pr-1 text-right font-mono text-[0.65rem] font-normal text-cream-dimmer">
                  {STRING_NAMES[s]}
                </th>
                {pcs.map((pc) => {
                  const rec = stats.cells[`${s}:${pc}`];
                  const m = mastery(rec);
                  const title = rec
                    ? `${pcShort(pc)} on the ${STRING_NAMES[s]} string: ${rec.right}/${rec.n} right${
                        rec.ms !== null ? `, ${(rec.ms / 1000).toFixed(1)} s` : ""
                      }`
                    : `${pcShort(pc)} on the ${STRING_NAMES[s]} string: not asked yet`;
                  return (
                    <td
                      key={pc}
                      title={title}
                      aria-label={title}
                      className={[
                        "h-7 min-w-[1.6rem] rounded-sm border",
                        m === null ? "border-rule/60" : m < 0.4 ? "border-accent/70" : "border-cat-practice/40",
                      ].join(" ")}
                      style={m === null ? undefined : { backgroundColor: `rgb(var(--cat-practice) / ${0.12 + 0.88 * m})` }}
                    />
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MicLevel({ db, floor }: { db: number; floor: number }) {
  const pct = Math.max(0, Math.min(100, ((db + 80) / 80) * 100));
  const fpct = Math.max(0, Math.min(100, ((floor + 80) / 80) * 100));
  return (
    <div className="relative mt-2 h-1.5 w-full max-w-[240px] rounded-full bg-rule/40" aria-hidden>
      <div className="h-full rounded-full bg-cat-practice transition-[width] duration-100" style={{ width: `${pct}%` }} />
      <div className="absolute top-[-3px] h-[12px] w-px bg-cream-dim" style={{ left: `${fpct}%` }} />
    </div>
  );
}
