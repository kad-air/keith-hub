"use client";

import Link from "next/link";
import { useMemo } from "react";
import NotesDrawer from "@/components/hoops/NotesDrawer";
import {
  fmtSigned,
  modeDisagreement,
  rankTeams,
  teamName,
} from "@/lib/hoops/rating";
import type { FormSummary, HoopsMeta, NightlyMeta } from "@/lib/hoops/queries";
import { pendingNote } from "@/lib/hoops/schedule";
import type { RatingMode, TeamRow } from "@/lib/hoops/types";

interface Props {
  rows: TeamRow[];
  rosterSizes: Record<string, number>;
  /** Recent form per team (up to last 10 games in the results window). */
  form: Record<string, FormSummary>;
  /** The results window's date span, for the form footnote. */
  resultsWindow: { from: string; to: string } | null;
  meta: HoopsMeta;
  /** Which lenses THIS bundle can offer — three, or four with `nightly`. Not a
   *  constant: an older bundle carries no nightly read and must not show the
   *  button at all. */
  modes: RatingMode[];
  nightly: NightlyMeta;
  initialMode: RatingMode;
}

// A team whose two ratings disagree by more than this is flagged inline. The
// plan's caveat is "above 30% roster churn"; the export doesn't carry churn,
// so the flag fires on the disagreement the data actually shows. 5 pts is
// comfortably above the league median (~3) — it means the ratings genuinely
// diverge about this team, not that everything is noisy.
const DISAGREEMENT_FLAG_PTS = 5;

export default function TeamsClient({
  rows,
  rosterSizes,
  form,
  resultsWindow,
  meta,
  nightly,
  initialMode,
}: Props) {
  const mode = initialMode;
  const teams = useMemo(() => rankTeams(rows, mode), [rows, mode]);
  const spread = useMemo(() => modeDisagreement(rows), [rows]);

  const flagged = teams.filter((t) => t.modeDisagreement >= DISAGREEMENT_FLAG_PTS);
  const modelCaption =
    mode === "nightly"
      ? `Nightly · last ${nightly.lastNGames ?? 10} games blended with season ratings.`
      : "Preseason blend · roster ratings mixed with prior results.";

  return (
    <>
      <p className="border-l-2 border-cat-hoops/50 pl-3 text-body text-cream-dim">
        {modelCaption}
      </p>

      {mode === "nightly" && nightly.present && nightly.abstained.length > 0 && (
        <p className="mt-2 border-l-2 border-cat-hoops pl-3 text-body text-cream-dim">
          No nightly read yet for{" "}
          <span className="font-mono">{nightly.abstained.join(" ")}</span> — keeping results rating
          until enough games are played.
        </p>
      )}

      <ol className="mt-5">
        <li className="flex items-baseline gap-2 border-b border-rule/60 pb-2 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
          <span className="w-7 shrink-0 text-right">#</span>
          <span className="flex-1">Team</span>
          <span className="w-14 text-right">Net</span>
          <span className="w-14 text-right max-sm:hidden">Off</span>
          <span className="w-14 text-right max-sm:hidden">Def</span>
        </li>
        {teams.map((t) => {
          const f = form[t.tri];
          return (
            <li key={t.tri}>
              <Link
                href={`/hoops/sim/teams/${t.tri}?mode=${mode}`}
                data-kb-item
                className="block border-b border-rule/40 py-2.5 transition-colors hover:bg-ink-raised/60"
              >
                <span className="flex items-baseline gap-2">
                  <span className="w-7 shrink-0 text-right font-mono text-kicker text-cream-dimmer">
                    {t.rank}
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className="font-mono text-kicker text-cat-hoops">{t.tri}</span>{" "}
                    <span className="font-display text-body text-cream">{teamName(t.tri)}</span>
                    {t.modeDisagreement >= DISAGREEMENT_FLAG_PTS && (
                      <span
                        title={`results and roster ratings differ by ${t.modeDisagreement.toFixed(1)} pts`}
                        className="ml-1 font-mono text-kicker text-cat-hoops"
                      >
                        !
                      </span>
                    )}
                  </span>
                  <span
                    className={`w-14 shrink-0 text-right font-mono text-data ${
                      t.net >= 0 ? "text-cream" : "text-cream-dim"
                    }`}
                  >
                    {fmtSigned(t.net)}
                  </span>
                  <span className="w-14 shrink-0 text-right font-mono text-data text-cream-dim max-sm:hidden">
                    {fmtSigned(t.off)}
                  </span>
                  <span className="w-14 shrink-0 text-right font-mono text-data text-cream-dim max-sm:hidden">
                    {fmtSigned(t.def)}
                  </span>
                </span>
                <span className="mt-0.5 block pl-9 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
                  {f && f.n > 0 && (
                    <>
                      <span className={f.wins >= f.losses ? "text-cream-dim" : undefined}>
                        {f.wins}–{f.losses}
                      </span>
                      <span className="max-sm:hidden"> last {f.n}</span>
                      <span className="sm:hidden"> L{f.n}</span>
                      {" · "}
                    </>
                  )}
                  <span className="sm:hidden">
                    off {fmtSigned(t.off)} · def {fmtSigned(t.def)}
                  </span>
                  <span className="max-sm:hidden">
                    {t.conference} · {rosterSizes[t.tri] ?? 0} players
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>

      <p className="mt-4 text-meta text-cream-dimmer">
        Net = Off − Def (pts / 100); lower Def is better.
        {flagged.length > 0 && (
          <>
            {" "}
            <span className="text-cat-hoops">!</span> = results and roster differ by 5+ pts.
          </>
        )}
      </p>

      <NotesDrawer summaryMeta={`as of ${meta.dataAsOf}`}>
        {mode === "nightly" && nightly.present && (
          <p>
            Nightly uses each team&rsquo;s last{" "}
            <span className="font-mono text-cream-dim">{nightly.lastNGames ?? 10}</span> games with
            player values as of{" "}
            <span className="font-mono text-cream-dim">{nightly.asOf ?? "—"}</span>.
            {!nightly.priced && " Display only — not yet used to price simulated games."}
          </p>
        )}
        <p>
          Results and roster ratings disagree by{" "}
          <span className="font-mono text-cream-dim">{spread.median.toFixed(1)}</span> pts (median),
          max <span className="font-mono text-cream-dim">{spread.max.toFixed(1)}</span> for{" "}
          {spread.maxTeam}.
          {flagged.length > 0 && (
            <>
              {" "}
              Flagged: <span className="font-mono">{flagged.map((t) => t.tri).join(" ")}</span>.
            </>
          )}
        </p>
        {resultsWindow && (
          <p>
            W–L is recent form over the last 200 completed games league-wide (
            <span className="font-mono">{resultsWindow.from}</span> –{" "}
            <span className="font-mono">{resultsWindow.to}</span>), not the full season record.
          </p>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-rule/60 pt-2.5 font-mono text-kicker text-cream-dimmer">
          <dt>Fit</dt>
          <dd className="text-right text-cream-dim">{meta.paramVersion}</dd>
          <dt>Data as of</dt>
          <dd className="text-right text-cream-dim">{meta.dataAsOf}</dd>
          <dt>Exported</dt>
          <dd className="text-right text-cream-dim">{meta.generatedAt.slice(0, 10)}</dd>
          <dt>Rows</dt>
          <dd className="text-right text-cream-dim">
            {meta.teams} teams · {meta.players} players · {meta.scheduledGames} games
            {!meta.schedule.complete && " scheduled"}
          </dd>
        </dl>
        {pendingNote(meta.schedule) && (
          <p className="font-mono text-kicker text-cream-dimmer">
            Schedule: {pendingNote(meta.schedule)}
            {meta.schedule.pendingWindow?.why ? ` — ${meta.schedule.pendingWindow.why}` : ""}.
          </p>
        )}
      </NotesDrawer>
    </>
  );
}
