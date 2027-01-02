// Server-only loader for committed awards lock snapshots in `hoops-data/awards_locks.json`.
// Stored under `hoops-data/` (not gitignored `data/`) so Railway's persistent volume
// mount and `nightly.sh` pushes never overwrite frozen pre-announcement predictions.

import fs from "fs";
import path from "path";
import type { AwardsLocksFile, LockedAllStar } from "./awards";

const LOCKS_PATH = path.join(process.cwd(), "hoops-data", "awards_locks.json");

export function loadAwardsLocks(): AwardsLocksFile {
  try {
    if (!fs.existsSync(LOCKS_PATH)) return { seasons: {} };
    const parsed = JSON.parse(fs.readFileSync(LOCKS_PATH, "utf-8")) as Partial<AwardsLocksFile>;
    if (!parsed || typeof parsed !== "object" || !parsed.seasons || typeof parsed.seasons !== "object") {
      return { seasons: {} };
    }
    return { seasons: parsed.seasons };
  } catch {
    return { seasons: {} };
  }
}

export function getLockedAllStar(seasonStartYear: number): LockedAllStar | null {
  const file = loadAwardsLocks();
  return file.seasons[String(seasonStartYear)]?.all_star ?? null;
}
