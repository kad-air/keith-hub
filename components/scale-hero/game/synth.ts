"use client";

// The demo's guitar: a Karplus-Strong pluck rendered into an AudioBuffer (one
// per note, cached) and scheduled on the AudioContext clock. Only the demo
// and, later, the backing use this; it is never fed to the detector.

const cache = new Map<string, AudioBuffer>();

function render(ctx: BaseAudioContext, midi: number, seconds: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const freq = 440 * 2 ** ((midi - 69) / 12);
  const len = Math.round(sr * seconds);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const N = Math.max(2, Math.round(sr / freq - 0.5));
  const line = new Float32Array(N);
  // A soft triangle-ish excitation with a little noise: a thumb-ish pluck.
  let seed = midi * 9301 + 49297;
  for (let i = 0; i < N; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    const tri = 1 - Math.abs((2 * i) / N - 0.4) * 1.2;
    line[i] = tri * 0.8 + (seed / 233280 - 0.5) * 0.3;
  }
  let idx = 0;
  let prev = 0;
  const decay = 10 ** (-3 / 20 / freq); // ~3 dB per second, per period
  for (let n = 0; n < len; n++) {
    const y = line[idx];
    const v = decay * 0.5 * (y + prev);
    prev = y;
    line[idx] = v;
    idx = idx + 1 === N ? 0 : idx + 1;
    const fade = n > len - 2000 ? (len - n) / 2000 : 1;
    out[n] = y * 0.5 * fade;
  }
  return buf;
}

export function schedulePluck(
  ctx: AudioContext,
  midi: number,
  when: number,
  opts: { volume?: number; dur?: number; dest?: AudioNode } = {},
): void {
  const vol = Math.max(0, Math.min(1, opts.volume ?? 0.6));
  if (vol <= 0) return;
  const dur = opts.dur ?? 1.2;
  const key = `${ctx.sampleRate}:${midi}`;
  let buf = cache.get(key);
  if (!buf) {
    buf = render(ctx, midi, 1.6);
    cache.set(key, buf);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, when);
  g.gain.setValueAtTime(vol, when + Math.max(0.01, dur - 0.05));
  g.gain.linearRampToValueAtTime(0, when + dur);
  src.connect(g);
  g.connect(opts.dest ?? ctx.destination);
  src.start(when);
  src.stop(when + dur + 0.01);
}
