"use client";

// A short buzz on a missed note, where the phone can (Android; iOS Safari has
// no Vibration API, so there it is silently nothing). Off under reduced
// motion, which is the closest preference a page can read.

let reduced: boolean | null = null;

export function buzzMiss(): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (reduced === null) reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  if (reduced) return;
  try {
    navigator.vibrate(35);
  } catch {}
}
