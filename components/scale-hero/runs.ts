"use client";

// Saving runs and reading the ladder, local first. A finished run goes into a
// localStorage outbox before it is POSTed and leaves it only on a 2xx, so a
// run finished with no signal (or a phone put away mid-request) is sent next
// time; the server ignores a resend (clientId). The ladder is cached locally
// so the Play tab opens offline.

import { useCallback, useEffect, useState } from "react";
import type { RunResults } from "@/lib/scale-hero/judge";
import type { ImprovSpec, PlayedNote } from "@/lib/scale-hero/improv";
import type { ImprovRecordResult, LadderRow, RecordResult, RunRow, SpeedResult } from "@/lib/scale-hero/store";

const OUTBOX = "scale-hero:outbox:v1";
const LADDER = "scale-hero:ladder:v1";

type Pending = { endpoint: string; id: string; body: Record<string, unknown> };

function readOutbox(): Pending[] {
  try {
    const xs = JSON.parse(localStorage.getItem(OUTBOX) ?? "[]") as (Pending | (Record<string, unknown> & { clientId: string }))[];
    // Entries written before speed sessions joined the queue were bare runs.
    return xs.map((x) =>
      "endpoint" in x && typeof x.endpoint === "string"
        ? (x as Pending)
        : { endpoint: "/api/scale-hero/runs", id: String((x as { clientId: string }).clientId), body: x as Record<string, unknown> },
    );
  } catch {
    return [];
  }
}
function writeOutbox(xs: Pending[]) {
  try {
    localStorage.setItem(OUTBOX, JSON.stringify(xs.slice(-50)));
  } catch {}
}

function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

async function post<T>(item: Pending): Promise<T | null> {
  const body = JSON.stringify(item.body);
  const r = await fetch(item.endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    // keepalive bodies are capped at 64 KB; a long solo's note log can be more.
    keepalive: body.length < 60000,
  });
  if (r.ok) return (await r.json()) as T;
  // A 400 will never succeed; drop it rather than wedge the queue.
  if (r.status === 400) return null;
  throw new Error(`HTTP ${r.status}`);
}

export async function flushOutbox(): Promise<void> {
  for (const item of readOutbox()) {
    try {
      await post(item);
      writeOutbox(readOutbox().filter((x) => x.id !== item.id));
    } catch {
      return; // offline or server trouble: try again later, in order
    }
  }
}

export type SaveArgs = {
  kind: "level" | "free";
  levelId: number | null;
  pattern: Record<string, unknown>;
  bpm: number;
  okMs: number;
  exactOctave: boolean;
  latencyMs: number;
  results: RunResults;
};

/** Queue and send a run. Resolves with the server's verdict, or null if it's still queued. */
export async function saveRun(a: SaveArgs): Promise<RecordResult | null> {
  const id = newId();
  const run: Record<string, unknown> = {
    clientId: id,
    kind: a.kind,
    levelId: a.levelId,
    pattern: a.pattern,
    bpm: a.bpm,
    okMs: a.okMs,
    exactOctave: a.exactOctave,
    counts: a.results.counts,
    extras: a.results.extras,
    score: a.results.score,
    maxCombo: a.results.maxCombo,
    meanOffsetMs: a.results.meanOffsetMs,
    trouble: a.results.trouble,
    latencyMs: Math.round(a.latencyMs),
    playedAt: new Date().toISOString(),
  };
  return send<RecordResult>({ endpoint: "/api/scale-hero/runs", id, body: run });
}

async function send<T>(item: Pending): Promise<T | null> {
  writeOutbox([...readOutbox(), item]);
  try {
    const res = await post<T>(item);
    writeOutbox(readOutbox().filter((x) => x.id !== item.id));
    void flushOutbox();
    return res;
  } catch {
    return null; // stays queued
  }
}

export type SpeedSave = {
  patternKey: string;
  label: string;
  pattern: Record<string, unknown>;
  passes: { bpm: number; accuracy: number; misses: number; playedAt: string }[];
};

export function saveSpeedSession(s: SpeedSave): Promise<SpeedResult | null> {
  const id = newId();
  return send<SpeedResult>({ endpoint: "/api/scale-hero/speed", id, body: { sessionId: id, ...s } });
}

export type ImprovSave = { levelId: number | null; spec: ImprovSpec; notes: PlayedNote[]; latencyMs: number };

/** Queue and send an improvised run's note log; the server scores it. */
export function saveImprovRun(a: ImprovSave): Promise<ImprovRecordResult | null> {
  const id = newId();
  const notes = a.notes.map((n) => ({ t: Math.round(n.t * 1000) / 1000, d: Math.round(n.d * 1000) / 1000, midi: n.midi }));
  return send<ImprovRecordResult>({
    endpoint: "/api/scale-hero/improv",
    id,
    body: { clientId: id, levelId: a.levelId, spec: a.spec, notes, latencyMs: Math.round(a.latencyMs), playedAt: new Date().toISOString() },
  });
}

export type Ladder = { ladder: LadderRow[]; recent: RunRow[] };

export function useLadder(): [Ladder | null, () => void] {
  const [data, setData] = useState<Ladder | null>(null);
  const load = useCallback(() => {
    flushOutbox()
      .catch(() => {})
      .then(() => fetch("/api/scale-hero/levels"))
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Ladder | null) => {
        if (!j) return;
        setData(j);
        try {
          localStorage.setItem(LADDER, JSON.stringify(j));
        } catch {}
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LADDER);
      if (raw) setData(JSON.parse(raw));
    } catch {}
    load();
  }, [load]);
  return [data, load];
}
