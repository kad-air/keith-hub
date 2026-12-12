// Synthetic plucked-string audio for the Scale Hero detector checks.
//
// Karplus-Strong with an allpass fractional delay (Jaffe & Smith, 1983), so a
// note's true frequency is known EXACTLY: the loop delay is N (integer) + 0.5
// (the two-point averaging filter, linear phase) + d (the allpass), and we pick
// N and d to sum to sampleRate / freq. Without the allpass a high note would be
// quantised by up to a semitone and the check would be testing the synth.
//
// Deterministic: every random draw goes through a seeded mulberry32.

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Pluck = {
  /** Fundamental, Hz (detuning already applied). */
  freq: number;
  /** Onset, seconds from the start of the buffer. */
  start: number;
  /** How long it rings before it is damped, seconds. */
  dur: number;
  /** Where along the string it's plucked, 0..1 from the bridge. Default 0.2. */
  pluckPos?: number;
  /** Noise in the excitation relative to the triangle. Default 0.15; ~3 is a
   *  very bright, almost pure-noise pick attack. */
  scrape?: number;
  /** Peak amplitude, 0..1. */
  amp?: number;
  /** Decay of the loop, dB per second (before the averaging filter's own
   *  high-frequency loss). Default 25, roughly a guitar string's sustain. */
  decayDbPerSec?: number;
  /** Two-stage envelope (fast attack decay, then sustain), as a real string
   *  does. Default false: the pitch-accuracy sections measure the bare loop. */
  body?: boolean;
};

/** Render plucks into a mono Float32Array (adds to `out` if given). */
export function renderPlucks(
  plucks: Pluck[],
  sampleRate: number,
  totalSec: number,
  seed = 1,
  out?: Float32Array,
): Float32Array {
  const buf = out ?? new Float32Array(Math.ceil(totalSec * sampleRate));
  const rand = rng(seed);
  for (const p of plucks) {
    const P = sampleRate / p.freq;
    // Total loop delay = N + 0.5 + d, d in [0.1, 1.1) keeps the allpass stable
    // and close to flat group delay.
    const N = Math.floor(P - 0.5 - 0.1);
    const d = P - 0.5 - N;
    const C = (1 - d) / (1 + d);
    const line = new Float64Array(N);
    // Excitation: the string's shape when the pick lets go (a triangle
    // peaking at `pluckPos` along it) plus a little noise for the pick's
    // scrape, zero mean, lightly lowpassed.
    const pos = p.pluckPos ?? 0.2;
    const peak = Math.max(1, Math.round(N * pos));
    let mean = 0;
    for (let i = 0; i < N; i++) {
      const tri = i < peak ? i / peak : (N - i) / (N - peak);
      line[i] = tri + (p.scrape ?? 0.15) * (rand() * 2 - 1);
      mean += line[i];
    }
    mean /= N;
    let prevLp = 0;
    for (let i = 0; i < N; i++) {
      const v = line[i] - mean;
      prevLp = 0.4 * prevLp + 0.6 * v;
      line[i] = prevLp;
    }
    const amp = p.amp ?? 0.5;
    const g = 10 ** (-(p.decayDbPerSec ?? 25) / (20 * p.freq));
    const startI = Math.round(p.start * sampleRate);
    const len = Math.round(p.dur * sampleRate);
    const fade = Math.round(0.01 * sampleRate);
    let idx = 0;
    let prev = 0; // previous loop output, for the averaging filter
    let apX = 0; // allpass state
    let apY = 0;
    for (let n = 0; n < len && startI + n < buf.length; n++) {
      const y = line[idx];
      // averaging filter (delay 0.5) then allpass (delay d)
      const avg = g * 0.5 * (y + prev);
      prev = y;
      const ap = C * avg + apX - C * apY;
      apX = avg;
      apY = ap;
      line[idx] = ap;
      idx = idx + 1 === N ? 0 : idx + 1;
      // A real string drops fast for the first ~100 ms (the attack's energy
      // leaving the body) and then sustains; a bare Karplus-Strong loop decays
      // at one rate. `body` shapes that, so a new pluck stands out over a
      // string still ringing from the last note, as it does on a guitar.
      const body = p.body ? 0.4 + 0.6 * Math.exp(-n / (0.08 * sampleRate)) : 1;
      const env = (n > len - fade ? (len - n) / fade : 1) * body;
      buf[startI + n] += amp * y * env;
    }
  }
  return buf;
}

/** Add white noise at `level` RMS. */
export function addNoise(buf: Float32Array, level: number, seed = 7): Float32Array {
  const rand = rng(seed);
  const a = level * Math.sqrt(3);
  for (let i = 0; i < buf.length; i++) buf[i] += (rand() * 2 - 1) * a;
  return buf;
}

export function midiFreq(midi: number, cents = 0): number {
  return 440 * 2 ** ((midi - 69 + cents / 100) / 12);
}

/** 16-bit PCM mono WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const n = samples.length;
  const out = new Uint8Array(44 + n * 2);
  const v = new DataView(out.buffer);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE");
  w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return out;
}

/** Decode a PCM (16/24/32-bit int or 32-bit float) WAV to mono float. */
export function decodeWav(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("not a RIFF/WAVE file");
  let o = 12;
  let fmt = 0, channels = 1, sampleRate = 0, bits = 16;
  let dataOff = -1, dataLen = 0;
  while (o + 8 <= bytes.length) {
    const id = tag(o);
    const len = v.getUint32(o + 4, true);
    if (id === "fmt ") {
      fmt = v.getUint16(o + 8, true);
      channels = v.getUint16(o + 10, true);
      sampleRate = v.getUint32(o + 12, true);
      bits = v.getUint16(o + 22, true);
      if (fmt === 0xfffe) fmt = v.getUint16(o + 32, true); // WAVE_FORMAT_EXTENSIBLE
    } else if (id === "data") {
      dataOff = o + 8;
      dataLen = Math.min(len, bytes.length - dataOff);
      break;
    }
    o += 8 + len + (len & 1);
  }
  if (dataOff < 0 || !sampleRate) throw new Error("WAV has no fmt/data chunk");
  const bps = bits / 8;
  const frames = Math.floor(dataLen / (bps * channels));
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      const p = dataOff + (i * channels + c) * bps;
      let s: number;
      if (fmt === 3 && bits === 32) s = v.getFloat32(p, true);
      else if (bits === 16) s = v.getInt16(p, true) / 32768;
      else if (bits === 24) {
        let x = bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16);
        if (x & 0x800000) x |= ~0xffffff;
        s = x / 8388608;
      } else if (bits === 32) s = v.getInt32(p, true) / 2147483648;
      else if (bits === 8) s = (bytes[p] - 128) / 128;
      else throw new Error(`unsupported WAV: format ${fmt}, ${bits}-bit`);
      sum += s;
    }
    out[i] = sum / channels;
  }
  return { samples: out, sampleRate };
}
