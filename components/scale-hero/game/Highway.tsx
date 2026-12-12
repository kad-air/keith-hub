"use client";

// The note highway: six string lanes (high e on top in tab orientation),
// gems moving right to left into the hit line, drawn on a canvas every frame
// from the run's own clock. React renders the canvas once; the loop below
// draws it.

import { useEffect, useRef } from "react";
import type { GameRun } from "./engine";

export type Orientation = "tab" | "inverted";

function rgbVar(name: string, alpha = 1): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const [r, g, b] = v.split(/[\s,]+/).map(Number);
  if (![r, g, b].every(Number.isFinite)) return `rgba(200,200,200,${alpha})`;
  return `rgba(${r},${g},${b},${alpha})`;
}

const BURST_SEC = 0.35;

export function Highway({
  run,
  orientation,
  reducedMotion = false,
  className,
}: {
  run: GameRun | null;
  orientation: Orientation;
  reducedMotion?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      w = box.clientWidth;
      h = box.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    // Colours from the theme, re-read when it flips.
    let col = readColours();
    const mo = new MutationObserver(() => (col = readColours()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const g = canvas.getContext("2d");
      if (!g || w === 0) return;
      g.clearRect(0, 0, w, h);
      const padY = 10;
      const laneH = (h - padY * 2) / 6;
      const laneY = (s: number) => padY + ((orientation === "tab" ? s - 1 : 6 - s) + 0.5) * laneH;
      const x0 = Math.max(56, w * 0.16);

      // Lanes.
      g.lineWidth = 1;
      for (let s = 1; s <= 6; s++) {
        g.strokeStyle = col.lane;
        g.lineWidth = 0.6 + (s - 1) * 0.25;
        g.beginPath();
        g.moveTo(0, laneY(s));
        g.lineTo(w, laneY(s));
        g.stroke();
        g.fillStyle = col.dim;
        g.font = "11px ui-monospace, monospace";
        g.textBaseline = "middle";
        g.fillText(["e", "B", "G", "D", "A", "E"][s - 1], 6, laneY(s));
      }

      if (!run) {
        drawHitLine(g, x0, h, col);
        return;
      }
      const now = run.heardNow();
      const tl = run.tl;
      // ~6 beats visible ahead, clamped to 1.8..4 s.
      const ahead = Math.min(4, Math.max(1.8, tl.spb * 6));
      const pps = (w - x0) / ahead;
      const xAt = (t: number) => x0 + (t - now) * pps;

      // Beat grid.
      for (const c of tl.clicks) {
        const x = xAt(c.t);
        if (x < -2 || x > w + 2) continue;
        g.strokeStyle = c.accent ? col.barLine : col.beatLine;
        g.lineWidth = c.accent ? 1.5 : 1;
        g.beginPath();
        g.moveTo(x, padY);
        g.lineTo(x, h - padY);
        g.stroke();
      }
      drawHitLine(g, x0, h, col);

      // Gems.
      const r = Math.min(laneH * 0.42, 15);
      g.textAlign = "center";
      g.font = `600 ${Math.round(r * 1.15)}px ui-monospace, monospace`;
      for (let i = 0; i < run.notes.length; i++) {
        const n = run.notes[i];
        const x = xAt(n.time);
        if (x < -r * 2 || x > w + r * 2) continue;
        const res = run.judge.results[i];
        if (res && res.grade !== "miss") continue; // hit gems burst instead
        const y = laneY(n.string);
        g.fillStyle = res?.grade === "miss" ? col.miss : col.gem;
        g.beginPath();
        if (g.roundRect) g.roundRect(x - r * 1.1, y - r, r * 2.2, r * 2, r * 0.45);
        else g.rect(x - r * 1.1, y - r, r * 2.2, r * 2);
        g.fill();
        g.fillStyle = res?.grade === "miss" ? col.dim : col.gemText;
        g.fillText(String(n.fret), x, y + 1);
      }
      g.textAlign = "start";

      // Bursts at the hit line.
      for (const b of run.bursts) {
        const age = now - b.at;
        if (age < 0 || age > BURST_SEC) continue;
        const k = age / BURST_SEC;
        const y = laneY(b.string);
        g.strokeStyle = col[b.grade](1 - k);
        g.lineWidth = 3;
        g.beginPath();
        g.arc(x0, y, reducedMotion ? r * 1.2 : r * (1 + k * 1.6), 0, Math.PI * 2);
        g.stroke();
      }

      // Count-in.
      const first = tl.at(0);
      if (now < first && now > tl.start - 0.5) {
        const left = Math.ceil((first - now) / tl.spb);
        g.fillStyle = col.cream;
        g.textAlign = "center";
        g.font = `600 ${Math.round(h * 0.35)}px ui-serif, Georgia, serif`;
        g.fillText(String(Math.min(tl.countIn, left)), x0 + (w - x0) / 2, h / 2);
        g.textAlign = "start";
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
    };
  }, [run, orientation, reducedMotion]);

  return (
    <div ref={boxRef} className={className ?? "relative h-[clamp(11rem,36vh,26rem)] w-full overflow-hidden rounded border border-rule/60 bg-ink-raised/40"}>
      <canvas ref={canvasRef} className="absolute inset-0" aria-label="Note highway" role="img" />
    </div>
  );
}

function readColours() {
  return {
    lane: rgbVar("--cream-dimmer", 0.35),
    dim: rgbVar("--cream-dim", 0.9),
    cream: rgbVar("--cream", 0.9),
    beatLine: rgbVar("--cream-dimmer", 0.12),
    barLine: rgbVar("--cream-dimmer", 0.3),
    hit: rgbVar("--cat-practice", 0.9),
    gem: rgbVar("--cat-practice", 1),
    gemText: rgbVar("--ink", 1),
    miss: rgbVar("--cream-dimmer", 0.35),
    perfect: (a: number) => rgbVar("--cat-practice-scale", a),
    good: (a: number) => rgbVar("--cat-practice", a),
    ok: (a: number) => rgbVar("--cat-practice-chord", a),
  };
}

function drawHitLine(g: CanvasRenderingContext2D, x0: number, h: number, col: ReturnType<typeof readColours>) {
  g.strokeStyle = col.hit;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x0, 4);
  g.lineTo(x0, h - 4);
  g.stroke();
}
