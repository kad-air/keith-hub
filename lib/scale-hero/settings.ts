// Scale Hero settings: what calibration measured and how the player likes the
// board drawn. Stored server-side in kv (`scale_hero_settings`) and mirrored
// in localStorage so the game starts with no network. Pure.

export type ScaleHeroSettings = {
  /** Calibrated noise floor, dBFS (90th percentile of 3 s of silence). */
  noiseFloorDb: number;
  /** When the noise floor was measured (ISO), or null if never. */
  noiseFloorAt: string | null;
  /** Mic + detector latency, ms, subtracted from every detected onset. */
  latencyMs: number;
  latencyAt: string | null;
  /** "tab": high e on top (tab). "inverted": low E on top (looking down at the neck). */
  orientation: "tab" | "inverted";
  /** Picks gate defaults: an electric through an amp is louder and cleaner. */
  instrument: "acoustic" | "electric";
  /** The one-time headphones hint has been shown. */
  headphonesHintSeen: boolean;
  /** Click volume 0..1 and backing volume 0..1. */
  clickVolume: number;
  backingVolume: number;
  /** Backing chords as a held pad or strummed on every beat. */
  backingStyle: "pad" | "strum";
  muteBass: boolean;
  muteChords: boolean;
  muteClick: boolean;
  /** Drop heard notes that match a backing note's attack (speaker bleed). */
  bleedFilter: boolean;
  /** The one-time "headphones work best with a backing track" note has been dismissed. */
  backingHintSeen: boolean;
};

export const DEFAULT_SETTINGS: ScaleHeroSettings = {
  noiseFloorDb: -60,
  noiseFloorAt: null,
  latencyMs: 0,
  latencyAt: null,
  orientation: "tab",
  instrument: "acoustic",
  headphonesHintSeen: false,
  clickVolume: 0.6,
  backingVolume: 0.6,
  backingStyle: "pad",
  muteBass: false,
  muteChords: false,
  muteClick: false,
  bleedFilter: false,
  backingHintSeen: false,
};

export const SETTINGS_LS_KEY = "scale-hero:settings:v1";

const clamp = (v: unknown, lo: number, hi: number, d: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

const isoOrNull = (v: unknown): string | null =>
  typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null;

/** Accept anything; return a complete, sane settings object. */
export function normalizeSettings(raw: unknown): ScaleHeroSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    noiseFloorDb: clamp(r.noiseFloorDb, -100, -10, d.noiseFloorDb),
    noiseFloorAt: isoOrNull(r.noiseFloorAt),
    latencyMs: clamp(r.latencyMs, -100, 500, d.latencyMs),
    latencyAt: isoOrNull(r.latencyAt),
    orientation: r.orientation === "inverted" ? "inverted" : "tab",
    instrument: r.instrument === "electric" ? "electric" : "acoustic",
    headphonesHintSeen: r.headphonesHintSeen === true,
    clickVolume: clamp(r.clickVolume, 0, 1, d.clickVolume),
    backingVolume: clamp(r.backingVolume, 0, 1, d.backingVolume),
    backingStyle: r.backingStyle === "strum" ? "strum" : "pad",
    muteBass: r.muteBass === true,
    muteChords: r.muteChords === true,
    muteClick: r.muteClick === true,
    bleedFilter: r.bleedFilter === true,
    backingHintSeen: r.backingHintSeen === true,
  };
}

/**
 * The noise floor from a run of silent frames: the 90th percentile of their
 * levels, so a single cough doesn't set it, nudged up 1 dB. Never below
 * -90 dB (a digital-silence reading would make every hiss "a note").
 */
export function noiseFloorFrom(dbs: number[]): number | null {
  const v = dbs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length < 10) return null;
  const p90 = v[Math.min(v.length - 1, Math.floor(v.length * 0.9))];
  return Math.max(-90, Math.round((p90 + 1) * 10) / 10);
}
