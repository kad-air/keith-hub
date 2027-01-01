#!/usr/bin/env node
//
// Statistical & structural check for lib/hoops/rng.ts::randomMultinomial
// (replaces NumPy 2.x bit-parity fixture in Wave 5).

import { randomMultinomial, stream } from "../lib/hoops/rng.ts";

const problems: string[] = [];
let passed = 0;
const check = (cond: boolean, msg: string): void => {
  if (cond) passed++;
  else problems.push(msg);
};

// 1. Determinism & exact sum across edge cases
const cases: Array<{ n: number; pvals: number[]; name: string }> = [
  { name: "small n*p", n: 20, pvals: [0.1, 0.2, 0.3, 0.4] },
  { name: "p > 0.5 complement", n: 50, pvals: [0.82, 0.1, 0.05, 0.03] },
  { name: "large n", n: 400, pvals: [0.25, 0.25, 0.25, 0.25] },
  { name: "zero total", n: 0, pvals: [0.5, 0.5] },
  { name: "single bucket", n: 17, pvals: [1.0] },
];
for (const c of cases) {
  const a = Array.from(randomMultinomial(stream("m", c.name), c.n, c.pvals));
  const b = Array.from(randomMultinomial(stream("m", c.name), c.n, c.pvals));
  const sum = a.reduce((s, x) => s + x, 0);
  check(JSON.stringify(a) === JSON.stringify(b), `${c.name}: deterministic`);
  check(sum === c.n, `${c.name}: sum ${sum} === ${c.n}`);
  check(a.every((x) => x >= 0 && Number.isInteger(x)), `${c.name}: non-negative integers`);
}

// 2. Mean calibration over 1,000 draws
const reps = 1000;
const pvals = [0.45, 0.25, 0.2, 0.1];
const totalN = 100;
const sums = new Float64Array(pvals.length);
const gen = stream("calibration", "multinomial");
for (let r = 0; r < reps; r++) {
  const d = randomMultinomial(gen, totalN, pvals);
  for (let j = 0; j < pvals.length; j++) sums[j] += d[j];
}
for (let j = 0; j < pvals.length; j++) {
  const mean = sums[j] / reps;
  const want = totalN * pvals[j];
  const se = Math.sqrt((totalN * pvals[j] * (1 - pvals[j])) / reps);
  check(Math.abs(mean - want) <= 4.5 * se, `bucket ${j}: mean ${mean.toFixed(2)} vs ${want.toFixed(2)} (se=${se.toFixed(2)})`);
}

if (problems.length > 0) {
  console.error(`\nMULTINOMIAL CHECK FAILED:\n  - ${problems.join("\n  - ")}\n`);
  process.exit(1);
}
console.log(`hoops multinomial check ok — ${passed}/${passed} checks passed`);
