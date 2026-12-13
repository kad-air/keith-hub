"use client";
// Shared state for the overdue wobble: OverdueWobble (mounted by FeedClient) writes it, every
// FeedCard reads it. A module store rather than a context so FeedCard's memo isn't defeated by a
// new context value — a card re-renders only when the wobble itself changes.
import { useSyncExternalStore } from "react";

export type OverdueState = {
  /** 0..1 (lib/overdue.ts). */
  intensity: number;
  /** Whole days overdue; seeds which cards are askew. */
  day: number;
  /** False under prefers-reduced-motion: cards may still sit askew, but no letter moves. */
  motion: boolean;
};

const OFF: OverdueState = { intensity: 0, day: 0, motion: false };
let state = OFF;
const listeners = new Set<() => void>();

export function setOverdue(next: OverdueState | null) {
  state = next ?? OFF;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useOverdue(): OverdueState {
  return useSyncExternalStore(subscribe, () => state, () => OFF);
}
