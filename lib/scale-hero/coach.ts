// The AI coach's prompt and its allowance. Pure except `takeCoachAllowance`,
// which takes the DB handle. 🔴 What is sent: the progression, the key, the
// tempo, the note LOG (note names and times) and the scores. Never audio —
// there is no audio anywhere on the server to send.

import type Database from "better-sqlite3";
import { chordAt, gridOf, keySet, classify, type ImprovResult, type ImprovSpec, type PlayedNote } from "./improv.ts";

export const COACH_MODEL = "claude-opus-5-5";
/** Notes sent at most (the first ones, in time order). */
export const COACH_MAX_NOTES = 400;
export const COACH_DAILY_CAP_DEFAULT = 30;

export const COACH_SYSTEM = `You are a guitar teacher giving one student feedback on an improvised solo they just played over a backing track, on their phone, in a practice app called Scale Hero.

You receive the progression, key and tempo, the notes the app heard (from a microphone, so expect a few wrong or missing notes, and treat octave slips gently), and the app's own scores with the numbers behind them.

Write at most 150 words of plain prose, no headings and no lists. Say one specific thing that went well, with the bar or the notes where it happened. Then give two concrete things to try next time, each tied to something in this solo (a bar, a chord change, a note they leaned on) and phrased as something to do with their hands on the guitar. Use note names and chord names; don't invent fret numbers you can't know. Speak to them directly. Don't repeat the scores back.`;

const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const nn = (m: number) => `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
const r2 = (x: number) => Math.round(x * 100) / 100;

/** The user message: everything the coach knows, as text. */
export function coachPrompt(spec: ImprovSpec, notes: PlayedNote[], result: ImprovResult): string {
  const g = gridOf(spec);
  const inKey = keySet(spec);
  const chordsByBar: string[] = [];
  for (let b = 0; b < g.bars; b++) chordsByBar.push(chordAt(g, b * g.barDur + 1e-6)?.name ?? "?");
  const sorted = [...notes].filter((n) => n.t >= 0 && n.t < g.length).sort((a, b) => a.t - b.t);
  const sent = sorted.slice(0, COACH_MAX_NOTES);
  const lines = sent.map((n) => {
    const bar = Math.floor(n.t / g.barDur);
    const beat = (n.t - bar * g.barDur) / g.beat + 1;
    const chord = chordAt(g, n.t);
    const cls = classify(n.midi, chord, inKey);
    return `bar ${bar + 1} beat ${r2(beat)}: ${nn(n.midi)} for ${r2(n.d / g.beat)} beats (${cls === "chord" ? "chord tone" : cls === "scale" ? "in key" : "outside"} over ${chord?.name ?? "?"})`;
  });
  const b = result.breakdown;
  const scores =
    b.tier === "solo"
      ? b.parts.map((p) => `${p.label}: ${p.score}/100. ${p.why}`).join("\n")
      : b.tier === "key"
        ? `Stay in key: ${result.score}/100. ${b.inKeyPct}% of the sounding time in key, ${b.notes} notes.`
        : `Target the changes: ${result.score}/100. A note on ${b.played} of ${b.landings} strong beats; ${b.chordTones} chord tones, ${b.scaleTones} other key notes, ${b.outside} outside; a chord tone on ${b.changesHit} of ${b.changes} changes.`;
  return [
    `Key: ${spec.key}. Tempo: ${spec.bpm} bpm, 4/4. ${g.bars} bars.`,
    `Chords by bar: ${chordsByBar.map((c, i) => `${i + 1} ${c}`).join(", ")}.`,
    `Overall: ${result.score}/100.`,
    scores,
    `Notes heard (${sorted.length}${sorted.length > sent.length ? `, first ${sent.length} shown` : ""}):`,
    ...lines,
  ].join("\n");
}

/** A durable cap on coach calls per UTC day, in kv. False once the day's allowance is spent. */
export function takeCoachAllowance(db: Database.Database, cap: number, now = new Date()): boolean {
  const k = `scale_hero_coach_day:${now.toISOString().slice(0, 10)}`;
  let ok = false;
  db.transaction(() => {
    const row = db.prepare(`SELECT value FROM kv WHERE key = ?`).get(k) as { value: string } | undefined;
    const used = Number(row?.value ?? 0) || 0;
    if (used >= cap) return;
    db.prepare(`INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(k, String(used + 1));
    ok = true;
  })();
  db.prepare(`DELETE FROM kv WHERE key LIKE 'scale_hero_coach_day:%' AND key < ?`).run(k);
  return ok;
}
