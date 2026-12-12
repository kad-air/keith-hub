"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_SETTINGS,
  SETTINGS_LS_KEY,
  normalizeSettings,
  type ScaleHeroSettings,
} from "@/lib/scale-hero/settings";

function readLocal(): ScaleHeroSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_LS_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * Settings, local first: localStorage answers immediately (and offline), the
 * server copy replaces it when it arrives. Saves go to both; a failed PUT is
 * harmless because the local copy already holds the change.
 */
export function useScaleHeroSettings(): [ScaleHeroSettings, (patch: Partial<ScaleHeroSettings>) => void, boolean] {
  const [settings, setSettings] = useState<ScaleHeroSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setSettings(readLocal());
    setLoaded(true);
    let cancelled = false;
    fetch("/api/scale-hero/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j?.settings) return;
        const s = normalizeSettings(j.settings);
        // Keep whichever calibration is newer, field by field.
        const local = readLocal();
        const merged: ScaleHeroSettings = { ...s };
        if ((local.noiseFloorAt ?? "") > (s.noiseFloorAt ?? "")) {
          merged.noiseFloorDb = local.noiseFloorDb;
          merged.noiseFloorAt = local.noiseFloorAt;
        }
        if ((local.latencyAt ?? "") > (s.latencyAt ?? "")) {
          merged.latencyMs = local.latencyMs;
          merged.latencyAt = local.latencyAt;
        }
        setSettings(merged);
        try {
          localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(merged));
        } catch {}
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback((patch: Partial<ScaleHeroSettings>) => {
    setSettings((prev) => {
      const next = normalizeSettings({ ...prev, ...patch });
      try {
        localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    fetch("/api/scale-hero/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
      keepalive: true,
    }).catch(() => {});
  }, []);

  return [settings, update, loaded];
}
