"use client";

// The panel above a chart: what key it's in, how it moves, a diagram for every
// chord it uses, and doors into the practice tools with this song's
// progression already loaded. The diagrams and numerals are worked out from
// the chart itself (lib/music/chords.ts, chartTheory.ts); the AI reading
// (lib/chart-analysis.ts) adds the key, the main loop, the feel and a tempo.
// Without a reading the key is estimated from the chords and says so.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Chart } from "@/lib/charts";
import type { ChartAnalysisState } from "@/lib/chart-analysis";
import { isChordLine } from "@/lib/chord-wrap";
import { chordDefinitionsIn, chordsInChart, parseChordName, transposeChordName, voicingsFor, type Voicing } from "@/lib/music/chords";
import { capoOptions, displayNumeral, estimateKey, flatsFor, keyName, practiceLinks, shiftKey, type ChartReading, type SongKey } from "@/lib/music/chartTheory";
import { chordSequence } from "@/lib/music/chartFormat";
import { ChordDiagram } from "./ChordDiagram";
import { PlayAlong } from "./PlayAlong";
import { StrumGrid } from "./StrumGrid";

const OPEN_KEY = "charts-insights-open";

type Version = { id: string; title: string; reason: string; createdAt: string };

export function ChartInsights({
  chart,
  analysis: initialAnalysis,
  canRead,
  online,
  readOnly,
  onChart,
  onReading,
  shownContent,
  transpose,
  capo,
  onKey,
}: {
  chart: Chart;
  analysis: ChartAnalysisState;
  canRead: boolean;
  online: boolean;
  readOnly: boolean;
  /** The reader rewrote the chart into the house layout, or a version was restored. */
  onChart: (c: Chart) => void;
  /** The reading as it arrives, for the viewer (tempo scroll, strum lines, capo). */
  onReading: (r: ChartReading | null) => void;
  /** The chart as shown: moved by the transpose and capo below. */
  shownContent: string;
  /** Semitones the song sounds moved. */
  transpose: number;
  /** The capo the player uses; null = the chart's own. */
  capo: number | null;
  onKey: (transpose: number, capo: number | null) => void;
}) {
  const [analysis, setAnalysis] = useState(initialAnalysis);
  const [open, setOpen] = useState(true);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const asked = useRef(false);

  useEffect(() => setAnalysis(initialAnalysis), [initialAnalysis]);
  useEffect(() => {
    try {
      if (localStorage.getItem(OPEN_KEY) === "0") setOpen(false);
    } catch {
      /* private mode */
    }
  }, []);
  const toggle = () => {
    setOpen((o) => {
      try {
        localStorage.setItem(OPEN_KEY, o ? "0" : "1");
      } catch {
        /* private mode */
      }
      return !o;
    });
  };

  const read = async (force: boolean) => {
    setReading(true);
    setNote(null);
    try {
      const res = await fetch(`/api/charts/${chart.id}/analyze`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNote(data.error ?? "Couldn't read this chart.");
        return;
      }
      setAnalysis(data.analysis);
      if (data.rewritten && data.chart) {
        onChart(data.chart);
        setNote("Tidied into the standard layout. The previous text is kept under Earlier versions.");
        setVersions(null);
      } else if (data.chart && (data.chart.title !== chart.title || data.chart.artist !== chart.artist)) onChart(data.chart);
    } catch {
      setNote("Couldn't reach the hub.");
    } finally {
      setReading(false);
    }
  };

  // A chart nobody has read yet (new, edited, or from before the reader
  // existed) is read on first view rather than waiting for the poll cycle.
  const needsReading = analysis.status === "none" || analysis.stale;
  useEffect(() => {
    if (asked.current || readOnly || !online || !canRead || !needsReading) return;
    if (analysis.status === "error" && !analysis.stale && analysis.attempts >= 3) return;
    asked.current = true;
    void read(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsReading, online, canRead, readOnly]);

  // After an edit on this page the stored reading is stale: ask again (the
  // server is already reading it, and a fresh reading comes back free).
  const lastContent = useRef(chart.content);
  useEffect(() => {
    if (lastContent.current === chart.content) return;
    lastContent.current = chart.content;
    if (!readOnly && online && canRead && !reading) void read(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart.content]);

  const r: ChartReading | null = analysis.status === "ok" ? analysis.reading : null;
  useEffect(() => onReading(r), [r, onReading]);
  const estimated = useMemo(() => estimateKey(chordSequence(chart.content)), [chart.content]);
  // `written` is the key of the shapes the chart writes; everything shown
  // below follows the player's transpose and capo (`shift`).
  const written: SongKey | null = r?.key ?? estimated;
  const chartCapo = r?.capo ?? 0;
  const playCapo = capo ?? chartCapo;
  const shift = transpose + chartCapo - playCapo;
  const key: SongKey | null = written ? shiftKey(written, shift) : null;
  const sounding: SongKey | null = written ? shiftKey(written, transpose + chartCapo) : null;
  const flats = key ? flatsFor(key) : false;
  const move = (n: string) => (shift ? transposeChordName(n, shift, flats) : n);
  const names = useMemo(() => chordsInChart(shownContent, isChordLine), [shownContent]);
  // A fingering the chart writes out only fits the chords where they were written.
  const defs = useMemo(() => (shift ? new Map<string, number[]>() : chordDefinitionsIn(chart.content)), [chart.content, shift]);
  const capoChoices = useMemo(
    () => (written ? capoOptions(chordsInChart(chart.content, isChordLine), written, chartCapo, transpose) : []),
    [chart.content, written, chartCapo, transpose],
  );
  const bestCapo = capoChoices[0];

  const diagrams = useMemo(
    () =>
      names
        .map((n) => parseChordName(n))
        .filter((c): c is NonNullable<typeof c> => c !== null)
        .map((c) => {
          const own = defs.get(c.name);
          const vs: Voicing[] = voicingsFor(c).slice(0, 4);
          const all = own ? [{ frets: own, source: "chart" }, ...vs.filter((v) => v.frets.join() !== own.join())] : vs;
          return { c, voicings: all, fromChart: !!own, numeral: key ? displayNumeral(c, key) : undefined };
        }),
    [names, defs, key],
  );
  const links = r && key ? practiceLinks({ ...r, key, progression: r.progression.map(move) }) : [];
  const loopNumerals =
    r && written ? r.progression.map((n) => parseChordName(n)).filter((c) => c !== null).map((c) => displayNumeral(c!, written)).join(" ") : "";

  const loadVersions = async () => {
    const res = await fetch(`/api/charts/${chart.id}/versions`);
    if (res.ok) setVersions((await res.json()).versions);
  };
  const restore = async (id: string) => {
    const res = await fetch(`/api/charts/${chart.id}/versions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ versionId: id }),
    });
    if (res.ok) {
      onChart((await res.json()).chart);
      setVersions(null);
      setNote("Restored. The text it replaced is kept as a version too.");
    }
  };

  if (!names.length && !r) return null;

  const facts = [
    key ? `${keyName(key)}${r ? "" : " (estimated)"}` : null,
    playCapo ? `Capo ${playCapo}` : null,
    r && r.tuning && r.tuning.toLowerCase() !== "standard" ? r.tuning : null,
    r?.bpm ? `~${r.bpm} BPM` : null,
    r && r.timeSignature !== "4/4" ? r.timeSignature : null,
  ].filter(Boolean);

  return (
    <section className="mb-6 border-y border-rule/40 py-3" aria-label="Chords and practice">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-baseline justify-between gap-3 text-left"
      >
        <span className="min-w-0 font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dim">
          {facts.length ? facts.join(" · ") : "Chords"}
        </span>
        <span className="shrink-0 font-mono text-[0.65rem] uppercase tracking-kicker text-cat-practice">
          {open ? "Hide" : `${diagrams.length} chord${diagrams.length === 1 ? "" : "s"}`}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          {r?.feel && <p className="text-sm text-cream-dim">{r.feel[0].toUpperCase() + r.feel.slice(1)}.</p>}
          {r?.summary && <p className="text-sm leading-relaxed text-cream">{r.summary}</p>}
          {r && (
            <p className="font-mono text-[0.75rem] text-cream-dim">
              <span className="uppercase tracking-kicker text-cream-dimmer">Main loop </span>
              <span className="text-cream">{r.progression.map(move).join(" ")}</span>
              {loopNumerals && <span className="text-cream-dimmer"> · {loopNumerals}</span>}
            </p>
          )}

          {written && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[0.6rem] uppercase tracking-kicker text-cream-dimmer">
              <span className="flex items-center gap-1">
                Key
                <button type="button" aria-label="Down a semitone" onClick={() => onKey(transpose - 1, capo)} className="h-7 w-7 border border-rule/60 text-cream hover:bg-cat-practice/20">
                  −
                </button>
                <span className="min-w-[4.5rem] text-center normal-case tracking-normal text-cream">
                  {sounding ? keyName(sounding) : ""}
                  {transpose ? ` (${transpose > 0 ? "+" : ""}${transpose})` : ""}
                </span>
                <button type="button" aria-label="Up a semitone" onClick={() => onKey(transpose + 1, capo)} className="h-7 w-7 border border-rule/60 text-cream hover:bg-cat-practice/20">
                  +
                </button>
              </span>
              <label className="flex items-center gap-1">
                Capo
                <select
                  value={playCapo}
                  onChange={(e) => onKey(transpose, Number(e.target.value))}
                  className="border border-rule/60 bg-ink px-1.5 py-1 normal-case tracking-normal text-cream"
                >
                  {capoChoices
                    .slice()
                    .sort((a, b) => a.capo - b.capo)
                    .map((o) => (
                      <option key={o.capo} value={o.capo}>
                        {o.capo ? `Capo ${o.capo}` : "No capo"} · {keyName(o.shapesKey)} shapes{o === bestCapo ? " (easiest)" : ""}
                      </option>
                    ))}
                </select>
              </label>
              {bestCapo && bestCapo.capo !== playCapo && bestCapo.ease > (capoChoices.find((o) => o.capo === playCapo)?.ease ?? 0) && (
                <button type="button" onClick={() => onKey(transpose, bestCapo.capo)} className="uppercase text-cat-practice hover:underline">
                  Easier: capo {bestCapo.capo}, {keyName(bestCapo.shapesKey)} shapes
                </button>
              )}
              {(transpose !== 0 || capo !== null) && (
                <button type="button" onClick={() => onKey(0, null)} className="uppercase text-cat-practice hover:underline">
                  As written
                </button>
              )}
            </div>
          )}

          {r && r.sections.some((s) => s.strum) && (
            <ul className="space-y-1.5">
              {r.sections
                .filter((s) => s.strum)
                .map((s, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <StrumGrid pattern={s.strum!} />
                    <span className="font-mono text-[0.7rem] text-cream-dim">
                      <span className="text-cream">{s.name}</span> {s.chords.map(move).join(" ")}
                    </span>
                  </li>
                ))}
              <li className="font-mono text-[0.6rem] uppercase tracking-kicker text-cream-dimmer">Strums are a suggestion by ear, not from the recording</li>
            </ul>
          )}

          {r && written && (
            <PlayAlong reading={r} shapeShift={shift} soundShift={transpose + chartCapo} flats={flats} />
          )}

          {diagrams.length > 0 && (
            <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
              {diagrams.map((d) => (
                <ChordDiagram key={d.c.name} chord={d.c} voicings={d.voicings} numeral={d.numeral} fromChart={d.fromChart} />
              ))}
            </div>
          )}

          {links.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {links.map((l) => (
                <Link
                  key={l.tool}
                  href={l.href}
                  title={l.blurb}
                  className="border border-cat-practice/60 bg-cat-practice/10 px-3 py-1.5 font-mono text-[0.65rem] uppercase tracking-kicker text-cream transition-colors hover:bg-cat-practice/20"
                >
                  {l.label} ▸
                </Link>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[0.6rem] uppercase tracking-kicker text-cream-dimmer">
            {reading ? (
              <span>Reading this chart…</span>
            ) : r ? (
              <span>Key, loop and feel read by AI · shapes from the chord names</span>
            ) : analysis.status === "error" ? (
              <span>Couldn't read it: {analysis.error}</span>
            ) : !canRead ? (
              <span>Key estimated from the chords</span>
            ) : null}
            {!readOnly && canRead && online && !reading && (
              <button type="button" onClick={() => void read(true)} className="uppercase text-cat-practice hover:underline">
                Read again
              </button>
            )}
            {!readOnly && online && (
              <button type="button" onClick={() => (versions ? setVersions(null) : void loadVersions())} className="uppercase text-cat-practice hover:underline">
                Earlier versions
              </button>
            )}
          </div>
          {note && <p className="text-sm text-cream-dim">{note}</p>}
          {versions && (
            <ul className="space-y-1 text-sm">
              {versions.length === 0 && <li className="text-cream-dimmer">None yet.</li>}
              {versions.map((v) => (
                <li key={v.id} className="flex items-baseline justify-between gap-3">
                  <span className="text-cream-dim">
                    {new Date(v.createdAt).toLocaleString()} · before {v.reason}
                  </span>
                  <button type="button" onClick={() => void restore(v.id)} className="font-mono text-[0.65rem] uppercase tracking-kicker text-cat-practice hover:underline">
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
