// Deterministic, browser-safe counter-based PRNG for hoops-sim's TS port.
//
// Each draw is a pure function of its coordinates (run_id, purpose, ...coords),
// preserving common random numbers (CRN) across counterfactuals and permanent
// replayability for /hoops/sim/game/[runId] URLs — without maintaining brittle
// C-binary bit-parity against NumPy's blake2b/Philox4x64/ziggurat/BTPE internals.
// Zero Node-only imports so the same module runs identically on server and browser.

export const RNG_NAMESPACE = "hoops-sim/rng/v2";

export type Coord = string | number | boolean;

const MASK_64 = (1n << 64n) - 1n;
const INV_2_53 = 1 / 9007199254740992; // 2^-53
const TWO_PI = 2 * Math.PI;
const encoder = new TextEncoder();

function partToBytes(part: Coord): Uint8Array {
  if (typeof part === "string") return encoder.encode(part);
  if (typeof part === "boolean") return encoder.encode(part ? "True" : "False");
  if (Number.isInteger(part)) return encoder.encode(String(part));
  throw new Error(
    `rng: coordinate ${String(part)} is a non-integer number; use an integer or a string.`,
  );
}

function splitmix64(x: bigint): bigint {
  let z = (x + 0x9e3779b97f4a7c15n) & MASK_64;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK_64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK_64;
  return (z ^ (z >> 31n)) & MASK_64;
}

/** Length-prefixed 64-bit mixing hash over coordinates (no ("ab","c") == ("a","bc") collision). */
export function digestInt(nbytes: number, parts: Coord[]): bigint {
  let h = 0xcbf29ce484222325n;
  for (const part of parts) {
    const b = partToBytes(part);
    h = splitmix64(h ^ BigInt(b.length));
    for (let i = 0; i < b.length; i++) {
      h = ((h ^ BigInt(b[i])) * 0x100000001b3n) & MASK_64;
    }
    h = splitmix64(h ^ 0xd6e8feb86659fd93n);
  }
  if (nbytes <= 8) {
    const mask = (1n << BigInt(nbytes * 8)) - 1n;
    return h & mask;
  }
  let out = 0n;
  let state = h;
  let written = 0;
  while (written < nbytes) {
    state = splitmix64(state);
    const take = Math.min(8, nbytes - written);
    const mask = (1n << BigInt(take * 8)) - 1n;
    out |= (state & mask) << BigInt(written * 8);
    written += take;
  }
  return out;
}

export function digestHex(nbytes: number, parts: Coord[]): string {
  return digestInt(nbytes, parts)
    .toString(16)
    .padStart(nbytes * 2, "0");
}

export class SeededGenerator {
  private state: bigint;

  constructor(seed: bigint) {
    this.state = seed & MASK_64;
  }

  private nextUint64(): bigint {
    this.state = (this.state + 0x9e3779b97f4a7c15n) & MASK_64;
    let z = this.state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK_64;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK_64;
    return (z ^ (z >> 31n)) & MASK_64;
  }

  nextUniform(): number {
    return Number(this.nextUint64() >> 11n) * INV_2_53;
  }

  randomRaw(n: number): BigUint64Array {
    const out = new BigUint64Array(n);
    for (let i = 0; i < n; i++) out[i] = this.nextUint64();
    return out;
  }

  random(n: number): Float64Array {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = this.nextUniform();
    return out;
  }

  standardNormal(n: number): Float64Array {
    const out = new Float64Array(n);
    let i = 0;
    while (i < n) {
      let u1 = this.nextUniform();
      if (u1 < 1e-15) u1 = 1e-15;
      const u2 = this.nextUniform();
      const r = Math.sqrt(-2 * Math.log(u1));
      const theta = TWO_PI * u2;
      out[i++] = r * Math.cos(theta);
      if (i < n) out[i++] = r * Math.sin(theta);
    }
    return out;
  }
}

export function stream(runId: string, purpose: string, ...coords: Coord[]): SeededGenerator {
  const key = digestInt(8, [RNG_NAMESPACE, runId]);
  const ctr = digestInt(8, [purpose, ...coords]);
  return new SeededGenerator(splitmix64(key ^ splitmix64(ctr)));
}

export function uniform(
  n: number,
  runId: string,
  purpose: string,
  ...coords: Coord[]
): Float64Array {
  return stream(runId, purpose, ...coords).random(n);
}

export function normal(
  n: number,
  runId: string,
  purpose: string,
  ...coords: Coord[]
): Float64Array {
  return stream(runId, purpose, ...coords).standardNormal(n);
}

export function spawnRunId(...parts: Coord[]): string {
  const v = digestInt(8, parts);
  let out = "";
  let x = v;
  for (let i = 0; i < 8; i++) {
    out += Number(x & 0xffn)
      .toString(16)
      .padStart(2, "0");
    x >>= 8n;
  }
  return out;
}

function drawBinomialSmall(gen: SeededGenerator, n: number, p: number): number {
  const q = 1 - p;
  if (n * p <= 30) {
    // Inverse CDF from 0 upward
    const qn = Math.exp(n * Math.log(q));
    const r = p / q;
    let g = r * (n + 1);
    let f = qn;
    let u = gen.nextUniform();
    let x = 0;
    while (u > f && x < n) {
      u -= f;
      x += 1;
      f *= g / x - r;
      if (f <= 0) break;
    }
    return x;
  }
  // Exact Bernoulli sum for moderate n, normal approximation for large n
  if (n <= 250) {
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (gen.nextUniform() < p) count += 1;
    }
    return count;
  }
  const mean = n * p;
  const sd = Math.sqrt(n * p * q);
  const z = gen.standardNormal(1)[0];
  return Math.max(0, Math.min(n, Math.round(mean + sd * z)));
}

export function randomBinomial(gen: SeededGenerator, n: number, p: number): number {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  return p <= 0.5 ? drawBinomialSmall(gen, n, p) : n - drawBinomialSmall(gen, n, 1 - p);
}

/** Conditional-binomial multinomial draw; always sums to exactly `n`. */
export function randomMultinomial(
  gen: SeededGenerator,
  n: number,
  pvals: ArrayLike<number>,
): Int32Array {
  const k = pvals.length;
  const out = new Int32Array(k);
  if (k === 0 || n <= 0) return out;
  let remN = n;
  let remP = 1.0;
  for (let j = 0; j < k - 1; j++) {
    const pj = pvals[j];
    if (remN <= 0 || remP <= 0) break;
    const cond = Math.min(1, Math.max(0, pj / remP));
    const drawn = randomBinomial(gen, remN, cond);
    out[j] = drawn;
    remN -= drawn;
    remP -= pj;
  }
  out[k - 1] = remN;
  return out;
}
