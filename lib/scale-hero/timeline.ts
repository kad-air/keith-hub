// Where a run's beats and notes fall on the AudioContext clock. Pure.
//
// A run is a one-bar count-in followed by the chart; `start` is the time of
// the count-in's first click. Clicks fall on every beat from there to the end
// of the chart's last bar.

import type { TimedNote } from "./judge.ts";
import type { ChartNote } from "./patterns.ts";

export type Timeline = {
  bpm: number;
  start: number;
  countIn: number;
  beatsPerBar: number;
  /** Seconds per beat. */
  spb: number;
  /** Time of chart beat `b` (0 = the first note). */
  at(b: number): number;
  /** Every click: time, and whether it is a bar's first beat / the count-in. */
  clicks: { t: number; accent: boolean; countIn: boolean; n: number }[];
  /** When the run is over (last bar finished). */
  end: number;
};

export function makeTimeline(opts: {
  bpm: number;
  start: number;
  chartBeats: number;
  beatsPerBar?: number;
  countInBars?: number;
}): Timeline {
  const beatsPerBar = opts.beatsPerBar ?? 4;
  const countIn = beatsPerBar * (opts.countInBars ?? 1);
  const spb = 60 / opts.bpm;
  const first = opts.start + countIn * spb;
  const clicks: Timeline["clicks"] = [];
  const total = countIn + opts.chartBeats;
  for (let k = 0; k < total; k++) {
    clicks.push({ t: opts.start + k * spb, accent: k % beatsPerBar === 0, countIn: k < countIn, n: (k % beatsPerBar) + 1 });
  }
  return {
    bpm: opts.bpm,
    start: opts.start,
    countIn,
    beatsPerBar,
    spb,
    at: (b) => first + b * spb,
    clicks,
    end: first + opts.chartBeats * spb,
  };
}

export function timeChart(chart: ChartNote[], tl: Timeline): TimedNote[] {
  return chart.map((n) => ({ ...n, time: tl.at(n.beat) }));
}
