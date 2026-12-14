// The metronome click, as samples. Pure (imports nothing), so the build check
// plays this exact waveform into the pitch detector.
//
// Phones play a plain sine blip quietly: iPhone speakers are small, and once
// the mic is on iOS lowers playback. So the click is a hard, bright tick: a
// band-limited square (the tone plus its 3rd and 5th harmonics) with a
// high-passed noise snap on the front. All of its energy is far above the
// detector's 1.4 kHz ceiling, so a click that leaks into the mic is never read
// as a note (the build check pins that).

export const CLICK_HZ = 2900;
export const ACCENT_HZ = 3400;
/** Seconds. */
export const CLICK_LEN = 0.06;
/** How much quieter an off-beat click is than the accent. */
export const OFFBEAT_GAIN = 0.75;

/** Peak level for a 0–1 volume setting; the top of the slider clips to full. */
export function clickPeak(volume: number, accent: boolean): number {
  const v = Math.max(0, Math.min(1, volume));
  return Math.min(1, v * 1.4) * (accent ? 1 : OFFBEAT_GAIN);
}

/** One click at peak 1, `sampleRate` samples a second. */
export function renderClick(sampleRate: number, accent: boolean): Float32Array {
  const n = Math.round(CLICK_LEN * sampleRate);
  const out = new Float32Array(n);
  const hz = accent ? ACCENT_HZ : CLICK_HZ;
  // A fixed noise sequence (no Math.random) so every click is the same.
  let seed = accent ? 0x9e3779b9 : 0x85ebca6b;
  let p1 = 0;
  let p2 = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const w = 2 * Math.PI * hz * t;
    // Square-ish: odd harmonics at 1, 1/3, 1/5 (all under Nyquist at 44.1 kHz).
    let tone = Math.sin(w) + Math.sin(3 * w) / 3;
    if (5 * hz < sampleRate / 2) tone += Math.sin(5 * w) / 5;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = seed / 2 ** 31 - 1;
    // Second difference: a steep high-pass, so the snap carries no low end.
    const hp = white - 2 * p1 + p2;
    p2 = p1;
    p1 = white;
    const attack = Math.min(1, t / 0.0008);
    const body = Math.exp(-t / 0.014);
    const snap = Math.exp(-t / 0.002);
    const v = attack * (tone * body + 0.35 * hp * snap);
    out[i] = v;
    if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  for (let i = 0; i < n; i++) out[i] /= peak;
  return out;
}
