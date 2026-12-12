// Roman-numeral parsing and chord spelling, lifted from Keith's Triad trainer
// (docs/reference/triad-trainer.html: `parse`, `spell`, `kpc`, `DEG`, `IV`,
// `SUF`) so every tool in the hub reads numerals the same way.
//
// Behaviour is the trainer's, byte for byte where it matters: tokens split on
// whitespace, commas and dashes; a b/♭ or #/♯ prefix moves the degree a
// semitone; case gives major/minor; a trailing ° or o is diminished, + is
// augmented. A string with any unparseable token parses to null.
//
// Pure, no imports: build checks run it with plain node.

export type ChordQuality = "maj" | "min" | "dim" | "aug";

export type RomanChord = {
  /** The token as written ("bVII", "ii°"). */
  rn: string;
  /** Semitones above the key's tonic, 0–11. */
  off: number;
  q: ChordQuality;
};

export const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
/** The keys the trainer offers, in its order. */
export const KEY_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

const DEG: Record<string, number> = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };

/** Chord-tone intervals above the root, by quality. */
export const QUALITY_INTERVALS: Record<ChordQuality, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
};

export const QUALITY_SUFFIX: Record<ChordQuality, string> = { maj: "", min: "m", dim: "°", aug: "+" };

const RX = /^([b#♭♯]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)([°o+]?)$/;

/** Pitch class of a key name ("Bb" → 10, "F#" → 6); -1 when unknown. */
export function keyPc(key: string): number {
  const k = key.replace("♭", "b").replace("♯", "#");
  const f = FLAT_NAMES.indexOf(k);
  return f >= 0 ? f : SHARP_NAMES.indexOf(k);
}

export function parseRoman(s: string): RomanChord[] | null {
  const t = s.trim().split(/[\s,–-]+/).filter(Boolean);
  if (!t.length) return null;
  const out: RomanChord[] = [];
  for (const x of t) {
    const m = x.match(RX);
    if (!m) return null;
    let off = DEG[m[2].toUpperCase()];
    if (m[1] === "b" || m[1] === "♭") off -= 1;
    if (m[1] === "#" || m[1] === "♯") off += 1;
    const low = m[2] === m[2].toLowerCase();
    const q: ChordQuality =
      m[3] === "+" ? "aug" : m[3] === "°" || m[3] === "o" ? "dim" : low ? "min" : "maj";
    out.push({ rn: x, off: (off + 12) % 12, q });
  }
  return out;
}

/** The trainer's sharp/flat choice for naming chords in a key. */
export function spellingFor(key: string, minor: boolean): string[] {
  const flatsMaj = ["F", "Bb", "Eb", "Ab", "Db"];
  const flatsMin = ["D", "G", "C", "F", "Bb", "Eb", "Ab", "Db"];
  return (minor ? flatsMin : flatsMaj).includes(key) ||
    key === "Db" || key === "Ab" || key === "Eb" || key === "Bb"
    ? FLAT_NAMES
    : SHARP_NAMES;
}

export type ResolvedChord = RomanChord & {
  /** Root pitch class. */
  root: number;
  /** Chord name in the key, e.g. "Am", "Bb", "F#°". */
  name: string;
  /** Chord-tone pitch classes, root first. */
  pcs: number[];
};

/** Numerals → concrete chords in a key. A minor first chord picks minor-key spelling. */
export function resolveProgression(numerals: string, key: string): ResolvedChord[] | null {
  const ps = parseRoman(numerals);
  const tonic = keyPc(key);
  if (!ps || tonic < 0) return null;
  const names = spellingFor(key, ps[0].q === "min");
  return ps.map((c) => {
    const root = (tonic + c.off) % 12;
    return {
      ...c,
      root,
      name: names[root] + QUALITY_SUFFIX[c.q],
      pcs: QUALITY_INTERVALS[c.q].map((i) => (root + i) % 12),
    };
  });
}
