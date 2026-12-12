// Writes the synthetic plucked-string fixtures as WAV files so you can listen
// to what the build check tests against. Nothing here plays audio.
//
//   node scripts/scale-hero-fixtures.ts --out /tmp/scale-hero-wavs
import fs from "node:fs";
import path from "node:path";
import { addNoise, encodeWav, midiFreq, renderPlucks } from "./lib/scale-hero-synth.ts";

const outIdx = process.argv.indexOf("--out");
const out = outIdx > 0 ? process.argv[outIdx + 1] : "/tmp/scale-hero-wavs";
fs.mkdirSync(out, { recursive: true });
const sr = 48000;

// A minor pentatonic, box 1, ascending, quarter notes at 60 bpm.
const box1 = [45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72];
const scale = renderPlucks(
  box1.map((m, i) => ({ freq: midiFreq(m), start: 0.5 + i, dur: 0.95 })),
  sr,
  box1.length + 1,
);
addNoise(scale, 0.002);
fs.writeFileSync(path.join(out, "a-minor-pentatonic-box1.wav"), encodeWav(scale, sr));

// Open strings, a little out of tune.
const open = [40, 45, 50, 55, 59, 64];
const cents = [-12, 3, 0, 8, -5, 15];
const tune = renderPlucks(
  open.map((m, i) => ({ freq: midiFreq(m, cents[i]), start: 0.3 + i * 1.5, dur: 1.4 })),
  sr,
  open.length * 1.5 + 0.5,
);
fs.writeFileSync(path.join(out, "open-strings-detuned.wav"), encodeWav(tune, sr));
console.log(`wrote 2 fixtures to ${out}`);
