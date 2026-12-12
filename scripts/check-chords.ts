// Chord diagrams + chart theory gate (lib/music/chords.ts, chartTheory.ts, chartFormat.ts).
//
// Checked against the notes themselves, not against the tables:
//   - every root × every quality gets at least one voicing, and EVERY voicing
//     returned sounds only chord tones, contains the tones the quality needs,
//     stays within a four-fret stretch, and (slash chords) has the named bass
//     as its lowest note — so a diagram can never show a wrong note;
//   - anchors a guitarist knows by heart: C = x32010, G = 320003, F = 133211,
//     Bm = x24432, D/F# = 200232, Cadd9 = x32033;
//   - chord-name parsing, including the words that look like chords;
//   - key estimates and numerals on real progressions, and every practice
//     link's progression parses in the tools' own Roman parser;
//   - the layout guard refuses a changed chord, a changed word and a moved
//     word, and accepts a pure reformat.

import { parseRoman } from "../lib/music/roman.ts";
import { isChordLine } from "../lib/chord-wrap.ts";
import {
  QUALITIES,
  chordDefinitionsIn,
  chordsInChart,
  fretsToString,
  parseChordName,
  transposeChordName,
  voicingBass,
  voicingFits,
  voicingPcs,
  voicingSpan,
  voicingsFor,
  type ChordQualityId,
} from "../lib/music/chords.ts";
import { capoOptions, displayNumeral, estimateKey, practiceLinks, songSeconds, toolProgression, validateReading } from "../lib/music/chartTheory.ts";
import { chordSequence, guardStandardized, tidyWhitespace, transposeChart } from "../lib/music/chartFormat.ts";

let failures = 0;
let checks = 0;
function ok(cond: boolean, msg: string) {
  checks++;
  if (!cond) {
    failures++;
    console.error(`  ✗ ${msg}`);
  }
}

const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

// 1. Every root × quality: voicings exist and every one is right.
let voicingCount = 0;
for (let root = 0; root < 12; root++) {
  for (const q of Object.keys(QUALITIES) as ChordQualityId[]) {
    const c = { name: `${NAMES[root]}${QUALITIES[q].suffix}`, root, quality: q, bass: null, approximate: false };
    const vs = voicingsFor(c);
    ok(vs.length > 0, `${c.name}: no voicing`);
    for (const v of vs) {
      voicingCount++;
      const allowed = new Set(QUALITIES[q].tones.map((t) => (root + t) % 12));
      const pcs = voicingPcs(v.frets).filter((p): p is number => p !== null);
      ok(pcs.every((p) => allowed.has(p)), `${c.name} ${fretsToString(v.frets)}: a note outside the chord`);
      ok(QUALITIES[q].required.every((t) => pcs.includes((root + t) % 12)), `${c.name} ${fretsToString(v.frets)}: missing a needed tone`);
      ok(voicingSpan(v.frets) <= 4, `${c.name} ${fretsToString(v.frets)}: stretch over four frets`);
      ok(v.frets.every((f) => f >= -1 && f <= 15), `${c.name}: fret out of range`);
    }
    // Slash chords over each chord tone and the common non-chord basses.
    for (const b of [2, 4, 7, 9, 11]) {
      const bass = (root + b) % 12;
      const sc = { ...c, name: `${c.name}/${NAMES[bass]}`, bass };
      for (const v of voicingsFor(sc)) {
        ok(voicingBass(v.frets) === bass, `${sc.name} ${fretsToString(v.frets)}: lowest note isn't the bass`);
        ok(voicingFits(sc, v.frets), `${sc.name} ${fretsToString(v.frets)}: doesn't fit`);
      }
    }
  }
}

// 2. Anchors.
const first = (n: string) => fretsToString(voicingsFor(parseChordName(n)!)[0].frets);
for (const [n, f] of [
  ["C", "x32010"], ["G", "320003"], ["F", "133211"], ["Bm", "x24432"], ["D/F#", "200232"], ["Cadd9", "x32033"],
  ["Am", "x02210"], ["E7", "020100"], ["Bb", "x13331"], ["F#m", "244222"], ["G/B", "x20003"], ["Fmaj7", "xx3210"],
] as const)
  ok(first(n) === f, `${n} should open as ${f}, got ${first(n)}`);

// 3. Parsing.
for (const [n, q] of [["F#m7b5", "m7b5"], ["Bbmaj7", "maj7"], ["Asus", "sus4"], ["A2", "sus2"], ["C°", "dim"], ["E+", "aug"], ["Dm(maj7)", "mmaj7"], ["G13", "7"]] as const)
  ok(parseChordName(n)?.quality === q, `${n} reads as ${q}, got ${parseChordName(n)?.quality}`);
for (const w of ["Chorus", "Bridge", "Be", "Bad", "Ear", "Go", "N.C.", "|", "Damn", "Cab"]) ok(parseChordName(w) === null, `"${w}" is not a chord`);
ok(parseChordName("D/F#")!.bass === 6, "D/F# bass");
ok(transposeChordName("F#m7/C#", 2, false) === "G#m7/D#", "transpose F#m7/C# +2");
ok(transposeChordName("Bb", -3, false) === "G", "transpose Bb -3");

// 4. Chords in a chart, definitions, key, numerals, links.
const chart = `[Intro]\nG  D  Em  C\n\n[Verse 1]\nG              D\nHere is a line of words\nEm             C\nAnd another one [Am]here\n\nCadd9  x32033\nD/F# : 2-0-0-2-3-2\n`;
ok(JSON.stringify(chordsInChart(chart, isChordLine)) === JSON.stringify(["G", "D", "Em", "C", "Am"]), `chords in chart: ${chordsInChart(chart, isChordLine)}`);
const defs = chordDefinitionsIn(chart);
ok(defs.get("Cadd9")?.join(",") === "-1,3,2,0,3,3" && defs.get("D/F#")?.join(",") === "2,0,0,2,3,2", "chord definitions read");
ok(chordDefinitionsIn("C  x02220").size === 0, "a wrong fingering for its name is ignored");

const key = (seq: string) => {
  const k = estimateKey(seq.split(" "));
  return k ? `${NAMES[k.tonic]} ${k.mode}` : "none";
};
ok(key("G D Em C G D Em C") === "G major", `G D Em C → ${key("G D Em C G D Em C")}`);
ok(key("Am F C G Am F C G") === "A minor", `Am F C G → ${key("Am F C G Am F C G")}`);
ok(key("C Am F G7 C") === "C major", `C Am F G7 → ${key("C Am F G7 C")}`);
ok(key("D A Bm G D") === "D major", `D A Bm G → ${key("D A Bm G D")}`);
ok(key("Em C G D Em") === "E minor", `Em C G D → ${key("Em C G D Em")}`);
ok(key("E A B7 E") === "E major", `E A B7 E → ${key("E A B7 E")}`);

const nums = (seq: string, t: number, m: "major" | "minor") => seq.split(" ").map((n) => displayNumeral(parseChordName(n)!, { tonic: t, mode: m })).join(" ");
ok(nums("G D Em C", 7, "major") === "I V vi IV", nums("G D Em C", 7, "major"));
ok(nums("Am F C G", 9, "minor") === "i bVI bIII bVII", nums("Am F C G", 9, "minor"));
ok(nums("Cmaj7 G7 Dm7 Bm7b5", 0, "major") === "Imaj7 V7 ii7 viiø7", nums("Cmaj7 G7 Dm7 Bm7b5", 0, "major"));

const tp = toolProgression(["Am", "F", "C", "G"], { tonic: 9, mode: "minor" });
ok(tp?.numerals === "vi IV I V" && tp.key === "C", `minor song → relative major numerals: ${JSON.stringify(tp)}`);
const tp2 = toolProgression(["G", "G", "D", "Em", "C", "G"], { tonic: 7, mode: "major" });
ok(tp2?.numerals === "I V vi IV", `repeats folded: ${tp2?.numerals}`);
for (let t = 0; t < 12; t++)
  for (const m of ["major", "minor"] as const)
    for (const p of [["C", "Bb", "F#dim", "Ab+", "Dm7", "E7", "B/D#"], ["Eb", "Fm", "Gm7b5"]]) {
      const r = toolProgression(p, { tonic: t, mode: m });
      ok(!!r && !!parseRoman(r.numerals), `tool progression parses (${p} in ${t} ${m})`);
    }
const links = practiceLinks({ progression: ["G", "D", "Em", "C"], key: { tonic: 7, mode: "major" }, bpm: 96, skaFit: true });
ok(links.map((l) => l.tool).join(",") === "triads,jam,ska", `links: ${links.map((l) => l.tool)}`);
ok(links[1].href.includes("bpm=96") && links[0].href.includes("p=I+V+vi+IV") && links[0].href.includes("key=G"), `link hrefs: ${links.map((l) => l.href)}`);
ok(practiceLinks({ progression: ["C", "Bdim"], key: { tonic: 0, mode: "major" }, bpm: null, skaFit: true }).every((l) => l.tool !== "ska"), "no ska link for a diminished chord");

// 5. Reading validation.
const good = validateReading({ key: { tonic: "Bb", mode: "major" }, capo: 3, tuning: "Standard", bpm: 300, timeSignature: "6/8", feel: "x", summary: "y", progression: ["Bb", "Nope", "F"], sections: [{ name: "Verse", chords: ["Bb"], strum: "d-du-udu" }], skaFit: false });
ok(good.ok && good.reading.key.tonic === 10 && good.reading.bpm === null && good.reading.progression.join() === "Bb,F" && good.reading.sections[0].strum === "D-DU-UDU", `reading tidied: ${JSON.stringify(good)}`);
ok(!validateReading({ key: { tonic: "H" }, progression: ["C"] }).ok, "bad tonic refused");
ok(good.ok && JSON.stringify(validateReading(JSON.parse(JSON.stringify(good.reading)))) === JSON.stringify(good), "a stored reading reads back the same");
ok(!validateReading({ key: { tonic: "C" }, progression: [] }).ok, "no progression refused");

// 6. Layout guard.
const orig = "Wonderwall chords by Oasis\nTabbed by someone\n\nVerse:\nEm7   G\nToday is gonna be the day\n\t\n\n\nChorus\nC  D  Em\nAnd all the [G]roads   \n";
const fine = "[Verse 1]\nEm7   G\nToday is gonna be the day\n\n[Chorus]\nC  D  Em\n     G\nAnd all the roads\n";
ok(guardStandardized(orig, fine).ok, `a reformat passes: ${JSON.stringify(guardStandardized(orig, fine))}`);
ok(!guardStandardized(orig, fine.replace("Em7", "Em")).ok, "a changed chord is refused");
ok(!guardStandardized(orig, fine.replace("C  D", "D  C")).ok, "reordered chords are refused");
ok(!guardStandardized(orig, fine.replace("roads", "rooads")).ok, "a changed word is refused");
ok(!guardStandardized(orig, fine.replace("Today is gonna be the day", "Today the day is gonna be")).ok, "moved words are refused");
ok(!guardStandardized(orig, fine + "\n\n\n").ok || tidyWhitespace(fine + "\n\n\n") === fine, "blank runs");
ok(tidyWhitespace("a\t b  \r\n\r\n\r\n\r\nc\n\n") === "a     b\n\nc\n", "tidyWhitespace");

// 7. Transposing a chart keeps chords over their syllables.
const src = "[Verse]\nG      D/F#   Em\nWords go here and there\nAnd [C]inline\nCadd9  x32033\n";
const up = transposeChart(src, 2, false);
ok(up.split("\n")[1] === "A      E/G#   F#m", `transposed chord line: "${up.split("\n")[1]}"`);
ok(up.split("\n")[3] === "And [D]inline" && up.split("\n")[4] === "Cadd9  x32033", "inline mark moves, fingering line doesn't");
ok(transposeChart("C Bb C", 1, false) === "C# B C#", `push-right: "${transposeChart("C Bb C", 1, false)}"`);
ok(transposeChart(src, 12, false) === src && transposeChart(src, 0, false) === src, "a whole octave is no change");
const round = transposeChart(transposeChart(src, 5, true), -5, false);
ok(chordSequence(round).join() === chordSequence(src).join(), "up and back down gives the same chords");
ok(guardStandardized(src, up).ok === false, "transposed text would fail the layout guard (chords differ) — it is display only");

// 8. Capo: a Bb song with Bb F Gm Eb plays best as G D Em C at capo 3.
const caps = capoOptions(["Bb", "F", "Gm", "Eb"], { tonic: 10, mode: "major" }, 0, 0);
ok(caps[0].capo === 3 && caps[0].shapesKey.tonic === 7 && caps[0].ease === 1, `best capo for Bb: ${JSON.stringify(caps[0])}`);
const caps2 = capoOptions(["G", "D", "Em", "C"], { tonic: 7, mode: "major" }, 2, 0);
ok(caps2[0].capo === 2 && caps2[0].shift === 0, `a chart already at capo 2 in G stays put: ${JSON.stringify(caps2[0])}`);
ok(songSeconds(64, 120, "4/4") === 128 && songSeconds(4, 200, "4/4") === 60 && songSeconds(64, 120, "3/4") === 96, "song length estimate");

console.log(`check:chords — ${checks} checks over ${voicingCount} voicings, ${failures} failed`);
process.exit(failures ? 1 : 0);
