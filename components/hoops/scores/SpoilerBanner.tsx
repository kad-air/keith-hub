"use client";

import { useSpoiler } from "./LiveProvider";
import { HoldBar, useLongPress } from "./useLongPress";

/**
 * The spoiler banner above a guarded day's games: explains the card gestures
 * and offers a Hold-to-reveal-all control that reveals every unrevealed game
 * in this section without disturbing games the viewer explicitly synced.
 * Disappears once every started game in the section is revealed or synced.
 */
export default function SpoilerBanner({
  date,
  startedIds,
}: {
  date: string;
  startedIds: string[];
}) {
  const sp = useSpoiler();
  const hiddenIds = startedIds.filter((id) => !sp.spoiler[id]);
  const syncedCount = startedIds.filter((id) => sp.spoiler[id]?.mode === "synced").length;
  const hold = useLongPress(() => sp.revealMany(hiddenIds, date), hiddenIds.length > 0);

  if (hiddenIds.length === 0) return null;
  const label = syncedCount > 0 ? "Hold to reveal hidden" : "Hold to reveal all";

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="min-w-0 font-mono text-kicker uppercase tracking-kicker text-cream-dim">
        Scores hidden · hold a game to reveal it · tap to sync to where you are
      </p>
      <button
        type="button"
        {...hold.handlers}
        title="Press and hold to reveal hidden scores"
        style={{
          touchAction: "none",
          WebkitTouchCallout: "none",
          WebkitUserSelect: "none",
          userSelect: "none",
        }}
        className={`relative shrink-0 overflow-hidden border px-3 py-1.5 font-mono text-kicker uppercase tracking-kicker text-cream transition-colors ${
          hold.holding
            ? "border-cat-hoops bg-ink-raised/70"
            : "border-cat-hoops/60 bg-ink-raised/30 hover:border-cat-hoops hover:bg-ink-raised/60"
        }`}
      >
        <HoldBar holding={hold.holding} />
        {label}
      </button>
    </div>
  );
}
