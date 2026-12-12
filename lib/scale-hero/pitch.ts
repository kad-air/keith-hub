// The pitch detector: McLeod Pitch Method (MPM), "A Smarter Way to Find
// Pitch" (McLeod & Wyvill, 2005), computed with an FFT autocorrelation.
//
// Runs in the pitch worker (pitch.worker.ts) on the phone and in the build
// check (scripts/check-scale-hero.ts) against synthetic plucked strings, so it
// is PURE: no imports, no DOM, no allocation per frame after construction.
//
// Why MPM over YIN for a guitar: the normalised square difference function is
// bounded to [-1, 1], so "clarity" is a real confidence, and picking the FIRST
// key maximum within 0.9 of the best one is what stops the classic octave-down
// error on a string whose second harmonic is louder than its fundamental (the
// low E through a phone mic is exactly that case).

export type PitchFrame = {
  /** Detected fundamental in Hz, or 0 when nothing periodic was found. */
  freq: number;
  /** NSDF peak height, 0..1. ~1 = a clean periodic tone. */
  clarity: number;
  /** RMS of the window (linear, full scale = 1). */
  rms: number;
};

export type PitchOptions = {
  /** Lowest pitch searched (Hz). Default 70: below low E2 (82.4). */
  minFreq?: number;
  /** Highest pitch searched (Hz). Default 1400: above E6 (1318.5). */
  maxFreq?: number;
  /** MPM's k: a key maximum within this fraction of the best wins. Default
   *  0.93 (MPM suggests 0.8–1.0): at 0.9 a synthetic string with a dominant
   *  3rd harmonic read a fifth sharp at 44.1 kHz. */
  cutoff?: number;
};

/** Smallest power of two >= n. */
function pow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** In-place iterative radix-2 complex FFT. `inverse` scales by 1/n. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const ar = re[i + k + half];
        const ai = im[i + k + half];
        const tr = ar * cr - ai * ci;
        const ti = ar * ci + ai * cr;
        re[i + k + half] = re[i + k] - tr;
        im[i + k + half] = im[i + k] - ti;
        re[i + k] += tr;
        im[i + k] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

export class PitchDetector {
  readonly sampleRate: number;
  readonly windowSize: number;
  private readonly minLag: number;
  private readonly maxLag: number;
  private readonly cutoff: number;
  private readonly x: Float64Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly nsdf: Float64Array;

  constructor(sampleRate: number, windowSize = 2048, opts: PitchOptions = {}) {
    this.sampleRate = sampleRate;
    this.windowSize = windowSize;
    const minFreq = opts.minFreq ?? 70;
    const maxFreq = opts.maxFreq ?? 1400;
    this.cutoff = opts.cutoff ?? 0.93;
    this.minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
    // Never search past half the window: the NSDF's tail sums too few
    // products to be trusted.
    this.maxLag = Math.min(Math.ceil(sampleRate / minFreq), (windowSize >> 1) - 1);
    const n = pow2(windowSize * 2);
    this.x = new Float64Array(windowSize);
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
    this.nsdf = new Float64Array(this.maxLag + 2);
  }

  /** Detect over the LAST `windowSize` samples of `buf` (it may be longer). */
  detect(buf: ArrayLike<number>): PitchFrame {
    const W = this.windowSize;
    const off = buf.length - W;
    if (off < 0) throw new Error(`need ${W} samples, got ${buf.length}`);
    const x = this.x;
    let mean = 0;
    for (let i = 0; i < W; i++) {
      const v = buf[off + i];
      // A non-finite sample would poison the FFT; treat it as silence.
      if (!Number.isFinite(v)) return { freq: 0, clarity: 0, rms: 0 };
      mean += v;
    }
    mean /= W;
    let energy = 0;
    for (let i = 0; i < W; i++) {
      const v = buf[off + i] - mean;
      x[i] = v;
      energy += v * v;
    }
    const rms = Math.sqrt(energy / W);
    if (energy < 1e-10) return { freq: 0, clarity: 0, rms };

    // Autocorrelation r(τ) = Σ x_j x_{j+τ} via |FFT|² of the zero-padded window.
    const re = this.re;
    const im = this.im;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < W; i++) re[i] = x[i];
    fft(re, im);
    for (let i = 0; i < re.length; i++) {
      re[i] = re[i] * re[i] + im[i] * im[i];
      im[i] = 0;
    }
    fft(re, im, true);

    // m(τ) = Σ_{j<W-τ} (x_j² + x_{j+τ}²), updated incrementally; nsdf = 2r/m.
    const nsdf = this.nsdf;
    let m = 2 * energy;
    const maxLag = this.maxLag;
    for (let t = 0; t <= maxLag + 1; t++) {
      if (t > 0) m -= x[t - 1] * x[t - 1] + x[W - t] * x[W - t];
      nsdf[t] = m > 1e-12 ? (2 * re[t]) / m : 0;
    }

    // Key maxima: the highest point of each positive lobe, after the lobe
    // around τ = 0 has ended.
    let t = 1;
    while (t <= maxLag && nsdf[t] > 0) t++;
    let bestVal = 0;
    // Up to 32 key maxima is plenty in 70..1400 Hz.
    const keys: number[] = [];
    while (t <= maxLag) {
      while (t <= maxLag && !(nsdf[t] > 0)) t++; // !(>0) also steps over NaN
      let peakT = -1;
      let peakV = -Infinity;
      while (t <= maxLag && nsdf[t] > 0) {
        if (nsdf[t] > peakV) {
          peakV = nsdf[t];
          peakT = t;
        }
        t++;
      }
      // A lobe still rising at maxLag is cut off, not a peak.
      if (peakT > 0 && peakT < maxLag && t <= maxLag + 1) {
        keys.push(peakT);
        if (peakV > bestVal) bestVal = peakV;
      }
      if (keys.length >= 32) break;
    }
    if (!keys.length) return { freq: 0, clarity: 0, rms };

    const threshold = this.cutoff * bestVal;
    let chosen = -1;
    for (const k of keys) {
      if (nsdf[k] < threshold) continue;
      // The true period is shorter than the shortest guitar period: the
      // sound is above the range (the game's own click, a cymbal), and a key
      // maximum past minLag would only be one of its multiples. Not a note.
      if (k < this.minLag) return { freq: 0, clarity: 0, rms };
      chosen = k;
      break;
    }
    if (chosen < 0) return { freq: 0, clarity: 0, rms };

    // Parabolic interpolation around the chosen lag.
    const a = nsdf[chosen - 1];
    const b = nsdf[chosen];
    const c = nsdf[chosen + 1];
    const denom = a - 2 * b + c;
    let shift = 0;
    let peak = b;
    if (denom !== 0) {
      shift = (0.5 * (a - c)) / denom;
      if (shift > 0.5 || shift < -0.5) shift = 0;
      peak = b - 0.25 * (a - c) * shift;
    }
    const lag = chosen + shift;
    return { freq: this.sampleRate / lag, clarity: Math.min(1, peak), rms };
  }
}

/** Linear RMS → dBFS (floored at -120). */
export function rmsToDb(rms: number): number {
  return rms > 1e-6 ? 20 * Math.log10(rms) : -120;
}
