// Server side of the settings: one JSON value in kv.
import { getDb } from "@/lib/db";
import { normalizeSettings, type ScaleHeroSettings } from "./settings";

const KEY = "scale_hero_settings";

export function getSettings(): ScaleHeroSettings {
  const row = getDb().prepare(`SELECT value FROM kv WHERE key = ?`).get(KEY) as { value: string } | undefined;
  if (!row) return normalizeSettings({});
  try {
    return normalizeSettings(JSON.parse(row.value));
  } catch {
    return normalizeSettings({});
  }
}

export function saveSettings(patch: Partial<ScaleHeroSettings>): ScaleHeroSettings {
  const next = normalizeSettings({ ...getSettings(), ...patch });
  getDb()
    .prepare(`INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(KEY, JSON.stringify(next));
  return next;
}
