// Fretboard notes gate (lib/practice/noteQuiz.ts, the /practice/notes page).
//
// Anchored on facts that hold independently of the code: the notes of the
// first twelve frets of every string, written out by hand below from the
// open strings of standard tuning, and A4 = MIDI 69 sitting at the 5th fret
// of the high e. Then the behaviour the page promises: questions only ask
// what the settings put in play, never the same cell twice running, every
// cell turns up, a cell you keep missing comes back far more often than the
// rest, the mic verdict tells "right note, wrong octave for this string"
// apart from a wrong note, and the saved record survives garbage and merges
// toward the copy with more answers.

import { readFileSync } from "node:fs";
import {
  DEFAULT_QUIZ,
  OPEN_MIDI,
  STRINGS,
  UNSEEN_WEIGHT,
  cellKey,
  cellsInPlay,
  checkName,
  checkTap,
  emptyStats,
  fretsFor,
  judgeHeard,
  mastery,
  mergeStats,
  midiAt,
  nextQuestion,
  noteName,
  octaveShapes,
  positionsOf,
  unisonsOf,
  normalizeQuiz,
  normalizeStats,
  pcOf,
  pcShort,
  recordAnswer,
  weakest,
  weightOf,
  type Cell,
  type Question,
  type QuizSettings,
  type QuizStats,
  type StringNum,
} from "../lib/practice/noteQuiz.ts";

let failures = 0;
let checks = 0;
const ok = (cond: boolean, msg: string) => {
  checks++;
  if (!cond) {
    failures++;
    if (failures <= 25) console.error("  ✗ " + msg);
  }
};

// 1. The neck, by hand: frets 0..12 of each string, standard tuning.
const NECK: Record<StringNum, string> = {
  1: "E F F♯ G G♯ A A♯ B C C♯ D D♯ E",
  2: "B C C♯ D D♯ E F F♯ G G♯ A A♯ B",
  3: "G G♯ A A♯ B C C♯ D D♯ E F F♯ G",
  4: "D D♯ E F F♯ G G♯ A A♯ B C C♯ D",
  5: "A A♯ B C C♯ D D♯ E F F♯ G G♯ A",
  6: "E F F♯ G G♯ A A♯ B C C♯ D D♯ E",
};
for (const s of STRINGS) {
  NECK[s].split(" ").forEach((name, f) => {
    ok(pcShort(pcOf(midiAt(s, f))) === name, `string ${s} fret ${f} should be ${name}, got ${pcShort(pcOf(midiAt(s, f)))}`);
  });
}
ok(midiAt(1, 5) === 69, "A4 (MIDI 69, 440 Hz) is the 5th fret of the high e");
ok(midiAt(6, 5) === midiAt(5, 0) && midiAt(5, 5) === midiAt(4, 0) && midiAt(4, 5) === midiAt(3, 0), "5th-fret tuning: E→A→D→G");
ok(midiAt(3, 4) === midiAt(2, 0) && midiAt(2, 5) === midiAt(1, 0), "G→B at the 4th fret, B→e at the 5th");
ok(OPEN_MIDI[6] === 40 && OPEN_MIDI[1] === 64, "low E is E2 (40), high e is E4 (64)");

// 2. What is in play.
const settings = (p: Partial<QuizSettings>): QuizSettings => normalizeQuiz({ ...DEFAULT_QUIZ, ...p });
const all6 = settings({ strings: [1, 2, 3, 4, 5, 6], minFret: 0, maxFret: 12, naturalsOnly: false });
ok(cellsInPlay(all6).length === 72, `all strings, frets 0–12, all notes = 72 cells (got ${cellsInPlay(all6).length})`);
ok(cellsInPlay({ ...all6, naturalsOnly: true }).length === 42, "naturals only = 7 a string");
const lowOpen = settings({ strings: [6], minFret: 0, maxFret: 5, naturalsOnly: true });
ok(
  cellsInPlay(lowOpen).map((c) => pcShort(c.pc)).join(" ") === "E F G A",
  `low E, open–5, naturals = E F G A (got ${cellsInPlay(lowOpen).map((c) => pcShort(c.pc)).join(" ")})`,
);
ok(fretsFor(5, 7, 0, 12).join() === "10", "G on the A string inside 0–12 is fret 10 only");
ok(fretsFor(6, 4, 0, 12).join() === "0,12", "E on the low E inside 0–12 is frets 0 and 12");

// 3. Answers.
const qG = { kind: "find" as const, cell: { string: 5 as StringNum, pc: 7 }, frets: [10] };
ok(checkTap(qG, 10), "tap fret 10 on A = G, right");
ok(!checkTap(qG, 9), "tap fret 9 on A = F♯, wrong");
ok(judgeHeard(qG, 55).verdict === "right", "G3 (55) answers G on the A string");
ok(judgeHeard(qG, 55.4).verdict === "right", "a slightly sharp G3 still rounds to G3");
ok(judgeHeard(qG, 43).verdict === "octave", "G2 is the right name in an octave the A string can't play below fret 12");
ok(judgeHeard(qG, 67).verdict === "octave", "G4 likewise");
ok(judgeHeard(qG, 57).verdict === "wrong", "A3 is wrong");
const qE = { kind: "find" as const, cell: { string: 6 as StringNum, pc: 4 }, frets: [0, 12] };
ok(judgeHeard(qE, 40).verdict === "right" && judgeHeard(qE, 52).verdict === "right", "E2 and E3 both answer E on the low E (0–12)");
const qN = { kind: "name" as const, cell: { string: 2 as StringNum, pc: 0 }, fret: 1 };
ok(checkName(qN, 0) && !checkName(qN, 11), "name: B string fret 1 is C, not B");

// 4. The record.
let st = emptyStats();
const c: Cell = { string: 5, pc: 7 };
ok(mastery(st.cells[cellKey(c)]) === null && weightOf(undefined) === UNSEEN_WEIGHT, "never asked: no mastery, unseen weight");
st = recordAnswer(st, c, true, 1500, 1);
const m1 = mastery(st.cells[cellKey(c)])!;
st = recordAnswer(st, c, true, 1500, 2);
st = recordAnswer(st, c, true, 1500, 3);
const m3 = mastery(st.cells[cellKey(c)])!;
ok(m1 > 0 && m3 > m1 && m3 <= 1, `right answers raise mastery (${m1.toFixed(2)} → ${m3.toFixed(2)})`);
ok(Math.abs(m3 - 1) < 1e-9, "three quick right answers in a row = known");
const known = weightOf(st.cells[cellKey(c)]);
st = recordAnswer(st, c, false, 4000, 4);
const r = st.cells[cellKey(c)];
ok(r.n === 4 && r.right === 3 && r.streak === 0, "a miss counts, keeps the rights, ends the streak");
ok(weightOf(r) > known, "a miss makes the cell more likely to come back");
ok(r.ms === 1500, "a miss doesn't change the time-to-right average");
const slow = recordAnswer(recordAnswer(recordAnswer(emptyStats(), c, true, 9000, 1), c, true, 9000, 2), c, true, 9000, 3);
ok(mastery(slow.cells[cellKey(c)])! < 0.6, "right but slow is not known");
ok(st.total === 4, "total counts every answer");

// 5. Picking: a seeded learner who knows everything but one cell.
let seed = 12345;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const play = settings({ strings: [6, 5], minFret: 0, maxFret: 12, naturalsOnly: true });
const cells = cellsInPlay(play);
const blind = cellKey({ string: 5, pc: 7 }); // G on the A string
let learner: QuizStats = emptyStats();
let last: Cell | null = null as Cell | null;
const counts = new Map<string, number>();
let repeats = 0;
let outside = 0;
const inPlay = new Set(cells.map(cellKey));
const N = 1500;
for (let i = 0; i < N; i++) {
  const q: Question = nextQuestion(learner, play, rand, last)!;
  const k = cellKey(q.cell);
  if (last && k === cellKey(last)) repeats++;
  if (!inPlay.has(k)) outside++;
  if (i >= 300) counts.set(k, (counts.get(k) ?? 0) + 1);
  if (q.kind === "find") ok(q.frets.length > 0 && q.frets.every((f) => checkTap(q, f)), `find question ${k} carries its answer frets`);
  learner = recordAnswer(learner, q.cell, k !== blind, k === blind ? 6000 : 1200, i);
  last = q.cell;
}
ok(repeats === 0, `never the same cell twice running (${repeats})`);
ok(outside === 0, `never a cell outside the settings (${outside})`);
ok(cells.every((cl) => (counts.get(cellKey(cl)) ?? 0) > 0), "every cell in play keeps turning up");
const share = (counts.get(blind) ?? 0) / (N - 300);
const fair = 1 / cells.length;
ok(share > 4 * fair, `the missed cell comes back far more often: ${(share * 100).toFixed(1)}% vs a fair ${(fair * 100).toFixed(1)}%`);
ok(cellKey(weakest(learner, cells)[0].cell) === blind, "and it heads the weak spots");
const nameMode = settings({ ...play, mode: "name" });
for (let i = 0; i < 200; i++) {
  const q = nextQuestion(learner, nameMode, rand)!;
  ok(q.kind === "name" && pcOf(midiAt(q.cell.string, q.fret)) === q.cell.pc && q.fret >= 0 && q.fret <= 12, "name question's dot is that note, inside the window");
}
const mix = settings({ ...play, mode: "mix" });
const kinds = new Set(Array.from({ length: 100 }, () => nextQuestion(learner, mix, rand)!.kind));
ok(kinds.has("find") && kinds.has("name"), "mix asks both kinds");
ok(nextQuestion(learner, settings({ strings: [6], minFret: 1, maxFret: 1, naturalsOnly: true }), rand, { string: 6, pc: 5 })?.cell.pc === 5,
  "with one cell in play, it is asked even right after itself");

// 6. Storage.
const junk = normalizeStats({
  total: 7,
  cells: {
    "5:7": { n: 2, right: 1, streak: 1, acc: 0.6, ms: 2000, at: 5 },
    "7:1": { n: 1, right: 1, streak: 1, acc: 1, ms: 1, at: 1 },
    "5:12": { n: 1, right: 1, streak: 1, acc: 1, ms: 1, at: 1 },
    "4:2": { n: 1, right: 3, streak: 1, acc: 1, ms: 1, at: 1 },
    "3:3": "nope",
  },
});
ok(Object.keys(junk.cells).join() === "5:7" && junk.total === 7, "garbage cells dropped, good ones kept");
ok(normalizeStats(null).total === 0 && Object.keys(normalizeStats("x").cells).length === 0, "anything at all normalises");
const a = recordAnswer(emptyStats(), c, true, 1000, 10);
const b = recordAnswer(recordAnswer(emptyStats(), c, false, 1000, 1), c, false, 1000, 2);
ok(mergeStats(a, b).cells[cellKey(c)].n === 2 && mergeStats(b, a).cells[cellKey(c)].n === 2, "merge keeps the copy with more answers, either way round");
ok(normalizeQuiz({ strings: [], minFret: 9, maxFret: 3, mode: "x" }).strings.length > 0, "settings never end up with no strings");
const sw = normalizeQuiz({ minFret: 9, maxFret: 3 });
ok(sw.minFret === 3 && sw.maxFret === 9 && sw.mode === "find", "a backwards window is put right");


// 6b. Explore: names, positions, unisons and the octave shapes.
ok(noteName(40) === "E2" && noteName(64) === "E4" && noteName(60) === "C4" && noteName(69) === "A4", "E2, E4, C4, A4 by name");
ok(noteName(midiAt(5, 10)) === "G3" && noteName(midiAt(3, 0)) === "G3", "A string 10th fret and open G are both G3");
const gAll = positionsOf(7, 12);
ok(gAll.map((p) => `${p.string}:${p.fret}`).join() === "6:3,5:10,4:5,3:0,3:12,2:8,1:3", `G inside 0–12, low string first (got ${gAll.map((p) => `${p.string}:${p.fret}`).join()})`);
ok(gAll.every((p) => pcOf(p.midi) === 7 && p.midi === midiAt(p.string, p.fret)), "every G position is a G");
for (let pc = 0; pc < 12; pc++) {
  const n = positionsOf(pc, 11).length;
  ok(n === 6, `frets 0–11 hold every note exactly once a string (${pcShort(pc)}: ${n})`);
}
ok(unisonsOf(5, 10, 12).map((p) => `${p.string}:${p.fret}`).join() === "4:5,3:0", "G3 on the A is also D 5 and open G");
ok(unisonsOf(6, 0, 12).length === 0, "nothing else plays the open low E");
ok(octaveShapes(6, 3, 12).map((p) => `${p.string}:${p.fret}`).join() === "4:5", "low E root: two strings over, two frets up");
ok(octaveShapes(5, 3, 12).map((p) => `${p.string}:${p.fret}`).join() === "3:5", "A root: two strings over, two frets up");
ok(octaveShapes(4, 5, 12).map((p) => `${p.string}:${p.fret}`).join() === "2:8,6:3", "D root: three frets up to the B (the B-string fret), two down to the low E");
ok(octaveShapes(3, 0, 12).map((p) => `${p.string}:${p.fret}`).join() === "1:3", "open G: high e 3rd fret, nothing below the nut on the A");
for (const s of STRINGS) for (let f = 0; f <= 15; f++) {
  for (const p of octaveShapes(s, f, 15)) {
    ok(Math.abs(p.midi - midiAt(s, f)) === 12 && Math.abs(p.string - s) === 2 && p.midi === midiAt(p.string, p.fret) && p.fret >= 0 && p.fret <= 15,
      `octave shape from ${s}:${f} to ${p.string}:${p.fret} is a real octave on the neck`);
  }
}

// 7. Purity: the module imports nothing (it ships to the client).
const src = readFileSync(new URL("../lib/practice/noteQuiz.ts", import.meta.url), "utf8");
ok(!/^\s*import\s/m.test(src), "lib/practice/noteQuiz.ts imports nothing");

if (failures) {
  console.error(`check:note-quiz — ${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`check:note-quiz — ${checks} checks passed`);
