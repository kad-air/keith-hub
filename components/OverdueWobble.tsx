"use client";
// The overdue wobble's engine, mounted once by FeedClient; renders nothing. It works out how
// overdue the blog is (lib/overdue.ts — the newest post on keithadair.com via /api/blog/last-post,
// or the `?overdue=` preview), publishes that to every FeedCard (lib/overdueStore.ts), and while
// the page scrolls runs the letter springs and the cards' sway.
//
// Cost: nothing at intensity 0 (no listeners, no split text). When on, the loop runs only while
// something is still moving, and only over the cards on screen; a still page is a static page.
import { useEffect } from "react";
import {
  overdueIntensity,
  previewIntensity,
  daysSincePost,
  springFor,
  stepSpring,
  pullFromSpeed,
  MAX_LIFT_PX,
  MAX_DRIFT_PX,
  MAX_SPIN_DEG,
  MAX_SWAY_DEG,
  type Spring,
} from "@/lib/overdue";
import { setOverdue } from "@/lib/overdueStore";

type Char = {
  s: Spring;
  gy: number; gx: number; ga: number; // how this letter answers the pull, at the current intensity
  y: number; vy: number; x: number; vx: number; a: number; va: number;
};
type Card = { s: Spring; dir: number; r: number; vr: number };

const SETTLED = 0.02;
const CARD_SPRING: Spring = { k: 60, c: 3 };

function runEngine(intensity: number): () => void {
  const chars = new WeakMap<HTMLElement, Char>();
  const cards = new WeakMap<HTMLElement, Card>();
  const visible = new Set<HTMLElement>();
  let active: { card: HTMLElement; letters: HTMLElement[] }[] = [];
  let dirty = true;

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const el = e.target as HTMLElement;
      if (e.isIntersecting) visible.add(el);
      else visible.delete(el);
    }
    dirty = true;
  });
  const observeCards = () => document.querySelectorAll<HTMLElement>("[data-feed-index]").forEach((c) => io.observe(c));

  const charOf = (el: HTMLElement): Char => {
    let c = chars.get(el);
    if (!c) {
      const r = Math.random;
      c = {
        s: springFor(r),
        gy: (0.55 + 0.45 * r()) * MAX_LIFT_PX * intensity,
        gx: (r() * 2 - 1) * MAX_DRIFT_PX * intensity,
        ga: (r() * 2 - 1) * MAX_SPIN_DEG * intensity,
        y: 0, vy: 0, x: 0, vx: 0, a: 0, va: 0,
      };
      chars.set(el, c);
    }
    return c;
  };
  const cardOf = (el: HTMLElement): Card => {
    let c = cards.get(el);
    if (!c) {
      c = { s: CARD_SPRING, dir: (Math.random() < 0.5 ? -1 : 1) * (0.5 + 0.5 * Math.random()) * MAX_SWAY_DEG * intensity, r: 0, vr: 0 };
      cards.set(el, c);
    }
    return c;
  };

  let raf = 0;
  let lastT = 0;
  let lastScroll = 0;
  let speed = 0;

  const rest = () => {
    for (const { card, letters } of active) {
      card.style.removeProperty("--wob-sway");
      const c = cards.get(card);
      if (c) c.r = c.vr = 0;
      for (const l of letters) {
        l.style.transform = "";
        const ch = chars.get(l);
        if (ch) ch.y = ch.vy = ch.x = ch.vx = ch.a = ch.va = 0;
      }
    }
  };

  const frame = (t: number) => {
    const dt = lastT ? Math.min(t - lastT, 34) / 1000 : 1 / 60;
    lastT = t;
    const now = window.scrollY;
    // Wheel scrolling arrives in steps (a frame of 100px, then nothing); smooth it into a speed.
    speed += ((now - lastScroll) / dt - speed) * Math.min(1, dt * 12);
    lastScroll = now;
    const pull = pullFromSpeed(speed);

    if (dirty) {
      dirty = false;
      const previous = active;
      active = Array.from(visible, (card) => ({ card, letters: Array.from(card.querySelectorAll<HTMLElement>(".wob-ch")) }));
      // Anything that left the screen mid-bob goes straight back to rest.
      for (const p of previous) {
        if (visible.has(p.card)) continue;
        p.card.style.removeProperty("--wob-sway");
        for (const l of p.letters) l.style.transform = "";
      }
    }

    let energy = Math.abs(speed) > 5 ? 1 : 0;
    for (const { card, letters } of active) {
      const c = cardOf(card);
      [c.r, c.vr] = stepSpring(c.r, c.vr, pull * c.dir, c.s, dt);
      energy += Math.abs(c.r) + Math.abs(c.vr) * 0.05;
      card.style.setProperty("--wob-sway", `${c.r.toFixed(3)}deg`);
      for (const l of letters) {
        const ch = charOf(l);
        [ch.y, ch.vy] = stepSpring(ch.y, ch.vy, pull * ch.gy, ch.s, dt);
        [ch.x, ch.vx] = stepSpring(ch.x, ch.vx, pull * ch.gx, ch.s, dt);
        [ch.a, ch.va] = stepSpring(ch.a, ch.va, pull * ch.ga, ch.s, dt);
        energy += Math.abs(ch.y) + Math.abs(ch.vy) * 0.05 + Math.abs(ch.a) * 0.1;
        l.style.transform = `translate(${ch.x.toFixed(2)}px,${ch.y.toFixed(2)}px) rotate(${ch.a.toFixed(2)}deg)`;
      }
    }

    if (energy > SETTLED) {
      raf = requestAnimationFrame(frame);
      return;
    }
    // Settled: put everything exactly back and sleep until the next scroll.
    rest();
    raf = 0;
    lastT = 0;
    speed = 0;
  };

  const onScroll = () => {
    if (raf) return;
    observeCards(); // cards rendered since the last burst (chunked rendering, refetches)
    dirty = true;
    lastScroll = window.scrollY;
    raf = requestAnimationFrame(frame);
  };

  observeCards();
  window.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    window.removeEventListener("scroll", onScroll);
    if (raf) cancelAnimationFrame(raf);
    rest();
    io.disconnect();
  };
}

export default function OverdueWobble() {
  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    const motion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const apply = (intensity: number, day: number) => {
      if (cancelled || intensity <= 0) return;
      setOverdue({ intensity, day, motion });
      if (motion) stop = runEngine(intensity);
    };

    const preview = previewIntensity(new URLSearchParams(window.location.search).get("overdue"));
    if (preview !== null) {
      apply(preview, 0);
    } else {
      fetch("/api/blog/last-post")
        .then((r) => (r.ok ? r.json() : null))
        .then((post: { date?: string | null } | null) => {
          const now = Date.now();
          const date = post?.date ?? null;
          apply(overdueIntensity(date, now), date ? Math.floor(daysSincePost(date, now)) : 0);
        })
        .catch(() => {}); // the blog being unreachable just means a well-behaved Feed
    }

    return () => {
      cancelled = true;
      stop?.();
      setOverdue(null);
    };
  }, []);
  return null;
}
