"use client";

// Saving runs and reading the ladder, local first. A finished run goes into a
// localStorage outbox before it is POSTed and leaves it only on a 2xx, so a
// run finished with no signal (or a phone put away mid-request) is sent next
// time; the server ignores a resend (clientId). The ladder is cached locally
// so the Play tab opens offline.

import { useCallback, useEffect, useState } from "react";
import type { RunResults } from "@/lib/scale-hero/judge";
import type { LadderRow, RecordResult, RunRow } from "@/lib/scale-hero/store";

const OUTBOX = "scale-hero:outbox:v1";
const LADDER = "scale-hero:ladder:v1";

type Pending = Record<string, unknown> & { clientId: string };

function readOutbox(): Pending[] {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX) ?? "[]");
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

async function post(run: Pending): Promise<RecordResult | null> {
  const r = await fetch("/api/scale-hero/runs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(run),
    keepalive: true,
  });
  if (r.ok) return (await r.json()) as RecordResult;
  // A 400 will never succeed; drop it rather than wedge the queue.
  if (r.status === 400) return null;
  throw new Error(`HTTP ${r.status}`);
}

export async function flushOutbox(): Promise<void> {
  for (const run of readOutbox()) {
    try {
      await post(run);
      writeOutbox(readOutbox().filter((x) => x.clientId !== run.clientId));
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
  const run: Pending = {
    clientId: newId(),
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
  writeOutbox([...readOutbox(), run]);
  try {
    const res = await post(run);
    writeOutbox(readOutbox().filter((x) => x.clientId !== run.clientId));
    void flushOutbox();
    return res;
  } catch {
    return null; // stays queued
  }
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
