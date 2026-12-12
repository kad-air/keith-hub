// The speed ladder's rules. Pure.
//
// Loop one pattern. A CLEAN pass (accuracy ≥ 90% and at most one miss) raises
// the tempo by `step`; a failed pass keeps it. The session ends after the
// second failed pass. The best is the highest tempo with a clean pass.

export const CLEAN_ACCURACY = 90;
export const CLEAN_MAX_MISSES = 1;
export const FAILS_TO_END = 2;
export const DEFAULT_STEP = 4;
export const MAX_BPM = 300;

export function isClean(accuracy: number, misses: number): boolean {
  return accuracy >= CLEAN_ACCURACY && misses <= CLEAN_MAX_MISSES;
}

export type Pass = { bpm: number; accuracy: number; misses: number; clean: boolean };

export type LadderState = { bpm: number; fails: number; passes: Pass[]; over: boolean; best: number | null };

export function startLadder(bpm: number): LadderState {
  return { bpm, fails: 0, passes: [], over: false, best: null };
}

/** The state after a pass at the current tempo. */
export function afterPass(s: LadderState, accuracy: number, misses: number, step = DEFAULT_STEP): LadderState {
  if (s.over) return s;
  const clean = isClean(accuracy, misses);
  const passes = [...s.passes, { bpm: s.bpm, accuracy, misses, clean }];
  const fails = s.fails + (clean ? 0 : 1);
  return {
    passes,
    fails,
    over: fails >= FAILS_TO_END || (clean && s.bpm + step > MAX_BPM),
    bpm: clean ? Math.min(MAX_BPM, s.bpm + step) : s.bpm,
    best: clean ? Math.max(s.best ?? 0, s.bpm) : s.best,
  };
}
