/**
 * SQLite storage for the latest pushed Money read model.
 * Accepts an explicit Database handle so scripts/check-money.ts can test against a temp DB.
 */
import type Database from "better-sqlite3";
import type { MoneyReadModel, StoredMoneyModel } from "./types.ts";

export class StaleMoneyReplayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaleMoneyReplayError";
  }
}

export const MONEY_MODEL_DDL = `
  CREATE TABLE IF NOT EXISTS money_model (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    as_of TEXT NOT NULL,
    generated_at TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    pushed_at TEXT NOT NULL
  );
`;

export function readMoneyModel(db: Database.Database): StoredMoneyModel | null {
  const row = db
    .prepare(
      `SELECT as_of, generated_at, content_hash, payload_json, pushed_at FROM money_model WHERE id = 1`,
    )
    .get() as
    | {
        as_of: string;
        generated_at: string;
        content_hash: string;
        payload_json: string;
        pushed_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    asOf: row.as_of,
    generatedAt: row.generated_at,
    contentHash: row.content_hash,
    pushedAt: row.pushed_at,
    model: JSON.parse(row.payload_json) as MoneyReadModel,
  };
}

export function saveMoneyModel(
  db: Database.Database,
  input: { model: MoneyReadModel; contentHash: string; now?: Date },
): { imported: boolean; reason: "imported" | "unchanged"; pushedAt: string } {
  const existing = db
    .prepare(`SELECT content_hash, generated_at, pushed_at FROM money_model WHERE id = 1`)
    .get() as { content_hash: string; generated_at: string; pushed_at: string } | undefined;

  if (existing && existing.content_hash === input.contentHash) {
    return { imported: false, reason: "unchanged", pushedAt: existing.pushed_at };
  }

  const nextMs = Date.parse(input.model.generated);
  const prevMs = existing ? Date.parse(existing.generated_at) : NaN;
  if (existing && Number.isFinite(nextMs) && Number.isFinite(prevMs) && nextMs < prevMs) {
    throw new StaleMoneyReplayError(
      `stale replay: generated ${input.model.generated} is older than stored ${existing.generated_at}`,
    );
  }

  const pushedAt = (input.now ?? new Date()).toISOString();
  db.prepare(
    `INSERT INTO money_model (id, as_of, generated_at, content_hash, payload_json, pushed_at)
     VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       as_of = excluded.as_of,
       generated_at = excluded.generated_at,
       content_hash = excluded.content_hash,
       payload_json = excluded.payload_json,
       pushed_at = excluded.pushed_at`,
  ).run(
    input.model.as_of,
    input.model.generated,
    input.contentHash,
    JSON.stringify(input.model),
    pushedAt,
  );
  return { imported: true, reason: "imported", pushedAt };
}
