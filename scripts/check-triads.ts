// Triad trainer gate: the in-hub port (lib/music/triads.ts + roman.ts +
// progressions.ts) must pick the SAME voicings as Keith's original page.
//
// The external anchor is the original itself: the reference copy at
// docs/reference/triad-trainer.html is read, its pure functions and its
// `build`/`groups`/`squash` are cut out of the <script> by their own source
// text and run here beside the port. Every library progression (plus a few
// hand-typed ones) × 12 keys × both string sets × eight neck positions ×
// both movements × grouping on/off × a few re-tap overrides must agree on
// every chord's name, inversion and frets, on the grouped cards, and on the
// squashed numerals. Also: every root × quality × string set (all four,
// including E-A-D and A-D-G, which the original never offered) has a voicing
// (an empty list would crash the page), and the progression list in the
// original equals the shared one.

import { readFileSync } from "node:fs";
import { ALL_PROGRESSIONS } from "../lib/music/progressions.ts";
import { KEY_NAMES } from "../lib/music/roman.ts";
import {
  STRING_SETS,
  TUNING,
  buildTrainer,
  groupCards,
  squashNumerals,
  voicings,
  type StringSet,
} from "../lib/music/triads.ts";

let failures = 0;
const fail = (m: string) => {
  failures++;
  if (failures <= 20) console.error("  ✗ " + m);
};

const html = readFileSync(new URL("../docs/reference/triad-trainer.html", import.meta.url), "utf8");
const script = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));
function cut(from: string, to: string): string {
  const a = script.indexOf(from);
  const b = script.indexOf(to, a + 1);
  if (a < 0 || b < 0) throw new Error(`reference script changed: can't find ${from} … ${to}`);
  return script.slice(a, b);
}
const libSrc = cut("const LIB=", "const SH=");
const pureSrc = cut("const SH=", "let S=");
const buildSrc = cut("function build(){", "function render(){");
const helpSrc = cut("function groups(){", "function esc(");

// The original, as a factory over its own closure state (S, over, chords…).
const factory = new Function(
  `${libSrc}
   ${pureSrc}
   let S={},chords=[],picks=[],cur=0,over={};
   const render=()=>{};
   function curProg(){ if(S.prog==='custom')return{n:'Your progression',p:S.custom,e:'',k:S.key}; return ALL.find(x=>x.id===S.prog)||ALL[0]; }
   ${buildSrc}
   ${helpSrc}
   return {
     ALL, voicings,
     run(state, ov){ S=state; over=ov; cur=0; build(); return {chords, picks, cards: groups()}; },
     squash(p, g){ S={group:g}; return squash(p); },
   };`,
);
const orig = factory() as {
  ALL: { id: string; n: string; p: string; e: string; k: string; g: string }[];
  voicings: (r: number, q: string, set: string) => { fr: number[]; inv: string }[];
  run: (
    s: Record<string, unknown>,
    ov: Record<number, number>,
  ) => {
    chords: { name: string; rn: string }[];
    picks: { fr: number[]; inv: string }[];
    cards: { s: number; n: number }[];
  };
  squash: (p: string, g: boolean) => string;
};

// 1. Same library.
if (orig.ALL.length !== ALL_PROGRESSIONS.length) fail(`library size ${orig.ALL.length} vs ${ALL_PROGRESSIONS.length}`);
orig.ALL.forEach((o, i) => {
  const s = ALL_PROGRESSIONS[i];
  if (!s || o.id !== s.id || o.n !== s.n || o.p !== s.p || o.e !== s.e || o.k !== s.k || o.g !== s.g)
    fail(`library entry ${i} differs: ${o.id} ${o.p} vs ${s?.id} ${s?.p}`);
});

// 2. Every triad has a voicing on both sets, and the voicing lists match.
for (const set of ["DGB", "GBE"] as StringSet[])
  for (let r = 0; r < 12; r++)
    for (const q of ["maj", "min", "dim", "aug"] as const) {
      const a = voicings(r, q, set);
      const b = orig.voicings(r, q, set);
      if (!a.length) fail(`no voicing for root ${r} ${q} on ${set}`);
      const ka = a.map((v) => v.fr.join("-") + v.inv).join(",");
      const kb = b.map((v) => v.fr.join("-") + v.inv).join(",");
      if (ka !== kb) fail(`voicings differ for ${r} ${q} ${set}`);
    }

// 2b. The two sets the original never had (E-A-D, A-D-G) are checked on their
// own terms: every triad has a voicing, and every voicing really is that
// triad on those strings, inside the original's stretch rule.
for (const set of ["EAD", "ADG"] as StringSet[])
  for (let r = 0; r < 12; r++)
    for (const q of ["maj", "min", "dim", "aug"] as const) {
      const vs = voicings(r, q, set);
      if (!vs.length) fail(`no voicing for root ${r} ${q} on ${set}`);
      const want = new Set({ maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8] }[q].map((i) => (r + i) % 12));
      for (const v of vs) {
        const got = new Set(v.fr.map((f, i) => (TUNING[STRING_SETS[set][i]] + f) % 12));
        if (got.size !== 3 || [...got].some((pc) => !want.has(pc))) fail(`${set} ${r} ${q}: ${v.fr.join("-")} is not the triad`);
        const fretted = v.fr.filter((f) => f > 0);
        const span = v.fr.includes(0) ? Math.max(...v.fr) : Math.max(...v.fr) - Math.min(...fretted);
        if (v.fr.includes(0) ? span > 4 : span > 3) fail(`${set} ${r} ${q}: ${v.fr.join("-")} stretches too far`);
      }
    }

// 3. Whole-trainer agreement.
const extra = ["I bVII IV I", "i iv V", "I, IV – V", "♭VI ♭VII I", "I+ vi° iii", "not numerals"];
const progs = [...ALL_PROGRESSIONS.map((p) => p.p), ...extra];
const overs: Record<number, number>[] = [{}, { 1: 2, 3: 1 }];
let cases = 0;
for (const p of progs)
  for (const key of KEY_NAMES)
    for (const set of ["DGB", "GBE"] as StringSet[])
      for (const pos of [0, 1, 3, 5, 7, 9, 11, 13])
        for (const mode of ["lead", "stay"] as const)
          for (const group of [true, false])
            for (const over of overs) {
              cases++;
              const o = orig.run({ prog: "custom", custom: p, key, set, pos, mode, group }, over);
              const n = buildTrainer({ numerals: p, key, set, pos, mode, group, over });
              const fo = o.chords.map((c, i) => `${c.name}:${o.picks[i].inv}:${o.picks[i].fr.join("-")}`).join(" ");
              const fn = n.chords.map((c, i) => `${c.name}:${n.picks[i].inv}:${n.picks[i].fr.join("-")}`).join(" ");
              if (fo !== fn) fail(`${p} in ${key} ${set} pos ${pos} ${mode} group=${group} over=${JSON.stringify(over)}\n      original ${fo}\n      port     ${fn}`);
              const co = JSON.stringify(o.cards);
              const cn = JSON.stringify(groupCards(n.chords, n.picks, group));
              if (co !== cn) fail(`cards differ: ${p} ${key} ${set} ${pos} ${mode} ${group}`);
            }
for (const p of progs)
  for (const g of [true, false])
    if (orig.squash(p, g) !== squashNumerals(p, g)) fail(`squash differs for "${p}" group=${g}`);

if (failures) {
  console.error(`check:triads FAILED — ${failures} problem(s) over ${cases} trainer states`);
  process.exit(1);
}
console.log(`check:triads ok — port matches the original over ${cases} trainer states, ${progs.length} progressions`);
