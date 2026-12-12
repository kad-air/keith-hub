// Note arithmetic shared by the detector, the tuner and the game. Pure.

export const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

/** Standard tuning, string 1 (high e) to 6 (low E), as MIDI numbers. */
export const STANDARD_TUNING: Record<1 | 2 | 3 | 4 | 5 | 6, number> = {
  1: 64,
  2: 59,
  3: 55,
  4: 50,
  5: 45,
  6: 40,
};

export const STRING_LABELS: Record<1 | 2 | 3 | 4 | 5 | 6, string> = {
  1: "e",
  2: "B",
  3: "G",
  4: "D",
  5: "A",
  6: "E",
};

export function midiToFreq(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

/** Fractional MIDI number for a frequency. */
export function freqToMidi(freq: number, a4 = 440): number {
  return 69 + 12 * Math.log2(freq / a4);
}

/** Nearest note and the offset from it in cents (-50..50). */
export function nearestNote(freq: number, a4 = 440): { midi: number; cents: number } {
  const m = freqToMidi(freq, a4);
  const midi = Math.round(m);
  return { midi, cents: (m - midi) * 100 };
}

export function pitchClass(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

export function noteName(midi: number): string {
  return NOTE_NAMES[pitchClass(midi)];
}

/** "A4", "E2". */
export function noteLabel(midi: number): string {
  return `${noteName(midi)}${Math.floor(Math.round(midi) / 12) - 1}`;
}

/**
 * Which open string a frequency is closest to, for the tuning check: the
 * string whose open note is nearest in cents, and how far off it is. Only
 * meaningful when the player is plucking open strings.
 */
export function nearestOpenString(freq: number): { string: 1 | 2 | 3 | 4 | 5 | 6; cents: number } {
  const m = freqToMidi(freq);
  let best: 1 | 2 | 3 | 4 | 5 | 6 = 1;
  let bestD = Infinity;
  for (const s of [1, 2, 3, 4, 5, 6] as const) {
    const d = Math.abs(m - STANDARD_TUNING[s]);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return { string: best, cents: (m - STANDARD_TUNING[best]) * 100 };
}
