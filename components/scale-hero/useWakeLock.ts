"use client";

// Keep the screen on while a run is going: the phone sits on a music stand and
// nobody is touching it. Released a couple of seconds after the run stops (so
// the gap between speed-ladder passes doesn't let it go), re-taken when the
// page comes back into view (the browser drops it when hidden). Where the
// Wake Lock API is missing, nothing happens.

import { useEffect, useRef } from "react";

type Sentinel = { release: () => Promise<void>; released?: boolean };

export function useWakeLock(active: boolean): void {
  const sentinel = useRef<Sentinel | null>(null);
  const want = useRef(false);

  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    const take = async () => {
      if (!nav.wakeLock || document.visibilityState !== "visible") return;
      if (sentinel.current && !sentinel.current.released) return;
      try {
        sentinel.current = await nav.wakeLock.request("screen");
      } catch {
        sentinel.current = null;
      }
    };
    const drop = () => {
      const s = sentinel.current;
      sentinel.current = null;
      void s?.release().catch(() => {});
    };
    let t: number | null = null;
    want.current = active;
    if (active) void take();
    else t = window.setTimeout(drop, 2500);
    const onVis = () => {
      if (want.current && document.visibilityState === "visible") void take();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      if (t !== null) window.clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [active]);

  useEffect(
    () => () => {
      void sentinel.current?.release().catch(() => {});
      sentinel.current = null;
    },
    [],
  );
}
