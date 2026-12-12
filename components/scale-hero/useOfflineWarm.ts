"use client";

// Fetch every Scale Hero page once per app session so the service worker's
// "scale-hero-pages" cache holds them all: a phone on a music stand in a
// basement still opens the tuner, any level, free play and jam. Only when a
// service worker controls the page (otherwise the fetches would cache
// nothing). Query-less URLs: the cache is keyed that way.

import { useEffect } from "react";
import { LEVELS } from "@/lib/scale-hero/levels";
import { SCALE_HERO_TABS } from "@/lib/scale-hero/nav";

const KEY = "scale-hero:warmed";

export function scaleHeroPages(): string[] {
  return [
    ...SCALE_HERO_TABS.map((t) => t.href),
    "/practice/scale-hero/speed",
    ...LEVELS.map((l) => `/practice/scale-hero/level/${l.id}`),
  ];
}

export function useOfflineWarm(): void {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return;
    try {
      if (sessionStorage.getItem(KEY)) return;
      sessionStorage.setItem(KEY, "1");
    } catch {}
    const run = async () => {
      for (const href of scaleHeroPages()) {
        if (!navigator.onLine) return;
        await fetch(href, { credentials: "same-origin" }).catch(() => {});
      }
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(() => void run());
    else window.setTimeout(() => void run(), 1500);
  }, []);
}
