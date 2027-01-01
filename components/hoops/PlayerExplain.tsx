import Link from "next/link";
import NotesDrawer from "@/components/hoops/NotesDrawer";
import { ledgerLines, seasonLabel, shiftExplainToReplacement } from "@/lib/hoops/compare";
import type { ReplacementLevels } from "@/lib/hoops/playervalue";
import { fmtSigned } from "@/lib/hoops/rating";
import type { ExplainItem, ExplainModel, RawPlayerExplain } from "@/lib/hoops/types";

// The ledger's ROWS, their wording and the two small formatters moved to
// lib/hoops/compare.ts when the side-by-side comparison shipped, so both
// screens say the same things in the same words and only one of them can go
// stale. This file is what turns those rows into markup. `seasonLabel` is
// re-exported because it was part of this module's surface before the split.
export { seasonLabel };

// The player page's "how we got here" — every number below comes off the
// bundle's explain block and reconciles to the rating it explains
// (check:hoops:explain re-adds it on every build). Nothing here is computed
// from a formula of our own; where a sentence needs arithmetic (the tape's
// share of the answer) the constant it uses is named on screen.
//
// Read it top to bottom as a story: what his line is worth, what his history
// said, how the two are mixed, what age costs him, and how far seven seasons
// of tape moved him from there. Basketball words, never model words.

/** The wage sheet's features, in the words a box score uses. */
export const STAT_COPY: Record<string, { label: string; unit: string }> = {
  pts: { label: "Scoring", unit: "pts / 36" },
  load: { label: "Shots used", unit: "shots + TOs / 36" },
  tov: { label: "Turnovers", unit: "TOs / 36" },
  ast: { label: "Assists", unit: "ast / 36" },
  oreb: { label: "Offensive boards", unit: "oreb / 36" },
  load_x_eff: { label: "Efficiency on volume", unit: "volume × efficiency" },
  stl: { label: "Steals", unit: "stl / 36" },
  blk: { label: "Blocks", unit: "blk / 36" },
  dreb: { label: "Defensive boards", unit: "dreb / 36" },
  dreb_contest: { label: "Contested def. boards", unit: "dreb / 36" },
  dreb_uncontest: { label: "Uncontested def. boards", unit: "dreb / 36" },
  rim_fga: { label: "Rim shots defended", unit: "dfga / 36" },
  rim_stop: { label: "Rim stops", unit: "stops / 36" },
  defl_extra: { label: "Extra deflections", unit: "defl vs avg / 36" },
  charges_drawn: { label: "Charges drawn", unit: "chg vs avg / 36" },
  def_boxouts: { label: "Defensive box-outs", unit: "box-outs vs avg / 36" },
  contested_3pt: { label: "Contested threes", unit: "3PA cont. vs avg / 36" },
  nonrim_2pt_stop: { label: "Paint & mid stops", unit: "stops vs avg / 36" },
  rim_deterred: { label: "Rim attempts deterred", unit: "rim FGA saved / 36" },
  matchup_diff: { label: "Matchup difficulty", unit: "opp load vs avg" },
  // Arrived with the group-interacted wage sheet (issue #70 round 2).
  mpg: { label: "Playing time", unit: "min / game" },
  ast_potential_extra: { label: "Potential assists", unit: "extra ast / 36" },
};

const WAGE_COPY: Array<[string, string]> = [
  ["made_2", "a made two"],
  ["made_3", "a made three"],
  ["missed_fg", "a missed shot"],
  ["turnover", "a turnover"],
  ["assist", "an assist"],
  ["oreb", "an offensive board"],
  ["steal", "a steal"],
  ["block", "a block"],
  ["dreb", "a defensive board"],
];

/** Two numbers, offence and defence, on one row of the ledger. */
function LedgerRow({
  label,
  sub,
  off,
  def,
  emphasis,
  op,
}: {
  label: string;
  sub?: string;
  off: number | null;
  def: number | null;
  emphasis?: "result" | "muted";
  /** A leading operator glyph, so the column reads as a sum. */
  op?: string;
}) {
  const num = (v: number | null): string => (v == null ? "—" : fmtSigned(v, 2));
  const tone =
    emphasis === "result"
      ? "font-display text-base text-cream"
      : emphasis === "muted"
        ? "text-cream-dimmer"
        : "text-cream-dim";
  return (
    <li
      className={`grid grid-cols-[1.2rem_1fr_4rem_4rem] items-baseline gap-x-2 py-1.5 ${
        emphasis === "result" ? "border-t border-rule/60 pt-2" : "border-b border-rule/30"
      }`}
    >
      <span className="font-mono text-kicker text-cream-dimmer">{op ?? ""}</span>
      <span className="min-w-0">
        <span className={`block ${emphasis === "result" ? "font-display text-body text-cream" : "text-body text-cream-dim"}`}>
          {label}
        </span>
        {sub && <span className="block text-meta text-cream-dimmer">{sub}</span>}
      </span>
      <span className={`text-right font-mono text-data ${tone}`}>{num(off)}</span>
      <span className={`text-right font-mono text-data ${tone}`}>{num(def)}</span>
    </li>
  );
}

/** One wage-sheet line: what the stat earned him, as a bar around zero. */
function ItemRow({ item, maxAbs }: { item: ExplainItem; maxAbs: number }) {
  const copy = STAT_COPY[item.stat] ?? { label: item.stat, unit: "" };
  const w = maxAbs > 0 ? Math.min(1, Math.abs(item.contrib) / maxAbs) : 0;
  const pos = item.contrib >= 0;
  const isInteraction = item.stat === "load_x_eff";
  const coefSuffix = item.coef != null ? ` · ×${item.coef.toFixed(2)}` : "";
  return (
    <li className="border-b border-rule/30 py-2">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="min-w-0 flex-1 text-body leading-snug text-cream-dim">{copy.label}</span>
        <span className="shrink-0 font-mono text-kicker text-cream-dimmer">
          {isInteraction
            ? `${item.rate.toFixed(2)}${coefSuffix}`
            : `${item.rate.toFixed(1)} vs ${item.league.toFixed(1)} lg${coefSuffix}`}
        </span>
        <span
          className={`w-14 shrink-0 text-right font-mono text-data ${
            pos ? "text-cream" : "text-cream-dim"
          }`}
        >
          {fmtSigned(item.contrib, 2)}
        </span>
      </div>
      {/* Bar around a centre line: right of centre helps, left hurts. */}
      <div className="relative mt-1 h-1.5" aria-hidden>
        <span className="absolute left-1/2 top-0 h-full w-px bg-rule" />
        <span
          className={`absolute top-0 h-full ${pos ? "bg-cat-hoops/70" : "bg-cream-dimmer/50"}`}
          style={
            pos
              ? { left: "50%", width: `${(w * 50).toFixed(1)}%` }
              : { right: "50%", width: `${(w * 50).toFixed(1)}%` }
          }
        />
      </div>
    </li>
  );
}

export function PlayerExplainBlock({
  name,
  e: rawE,
  model,
  expectedMinutes,
  levels,
}: {
  name: string;
  e: RawPlayerExplain;
  model: ExplainModel | null;
  expectedMinutes: number | null;
  levels: ReplacementLevels | null;
}) {
  const first = model ? seasonLabel(model.seasons.first) : "the tape window";
  const last = model ? seasonLabel(model.seasons.last) : "";
  const lam = model?.lam ?? null;
  const hasReplacementScale = levels != null;

  const e = shiftExplainToReplacement(rawE, levels);
  const net = e.final.off + e.final.def;
  const valuePg = expectedMinutes != null ? (net * expectedMinutes) / 36 : null;

  const rows = ledgerLines(e, model);
  const items = e.box?.items ?? [];
  const maxAbs = items.reduce((m, it) => Math.max(m, Math.abs(it.contrib)), 0);
  const offItems = items.filter((it) => it.side === "off");
  const defItems = items.filter((it) => it.side === "def");
  const groupPriced = model?.positional_arm != null && model.positional_arm !== "arm1";

  return (
    <>
      {/* ── 1. The number ─────────────────────────────────────────────── */}
      <section className="mt-6">
        <p className="text-body text-cream-dim">
          <span className="font-mono text-cream">{fmtSigned(net, 2)}</span> pts/36{" "}
          {hasReplacementScale ? "above replacement" : "vs. league average"} (
          <span className="font-mono">{fmtSigned(e.final.off, 2)}</span> off,{" "}
          <span className="font-mono">{fmtSigned(e.final.def, 2)}</span> def)
          {valuePg != null && expectedMinutes != null && (
            <>
              {" · "}
              <span className="font-mono text-cream">{fmtSigned(valuePg, 2)}</span> pts/g at{" "}
              <span className="font-mono">{expectedMinutes.toFixed(1)}</span> expected min
            </>
          )}
          .
        </p>
      </section>

      {/* ── 2. The ledger ─────────────────────────────────────────────── */}
      <section className="mt-6">
        <h3 className="font-display text-lg text-cream">How we got there</h3>
        <p className="mt-1 text-meta text-cream-dimmer">
          Pre-tape prior blended with every possession from {first}
          {last && `–${last}`}.
        </p>

        <ol className="mt-3">
          <li className="grid grid-cols-[1.2rem_1fr_4rem_4rem] gap-x-2 border-b border-rule/60 pb-2 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
            <span />
            <span>per 36 minutes</span>
            <span className="text-right">Off</span>
            <span className="text-right">Def</span>
          </li>

          {rows.map((r) => (
            <LedgerRow
              key={r.key}
              op={r.op}
              label={r.label}
              sub={r.sub}
              off={r.off}
              def={r.def}
              emphasis={r.emphasis}
            />
          ))}
        </ol>
      </section>

      {/* ── 3. Box & tracking breakdown ──────────────────────────────── */}
      {e.box && items.length > 0 && (
        <section className="mt-8">
          <h3 className="font-display text-lg text-cream">Box &amp; tracking breakdown</h3>
          <p className="mt-1 text-meta text-cream-dimmer">
            Per-36 rates vs. league, priced by {groupPriced ? "position group" : "league"} weights.
          </p>
          <p className="mt-2 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
            Offense · {fmtSigned(e.box.off, 2)}/36
          </p>
          <ol className="mt-1">
            {offItems.map((it) => (
              <ItemRow key={`${it.side}:${it.stat}`} item={it} maxAbs={maxAbs} />
            ))}
          </ol>
          <p className="mt-3 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
            Defense · {fmtSigned(e.box.def, 2)}/36
          </p>
          <ol className="mt-1">
            {defItems.map((it) => (
              <ItemRow key={`${it.side}:${it.stat}`} item={it} maxAbs={maxAbs} />
            ))}
          </ol>
        </section>
      )}

      {/* ── 4. Notes, wage sheet & tape ───────────────────────────────── */}
      <NotesDrawer label="Notes, wage sheet & tape">
        <p>
          Positive defense means points stopped; offense + defense = net.
          {lam != null && (
            <>
              {" "}
              Prior and tape get equal weight around{" "}
              <span className="font-mono text-cream-dim">{lam.toLocaleString()}</span> possessions.
            </>
          )}
        </p>

        {e.box && items.length > 0 && (
          <p>
            {hasReplacementScale ? "Replacement" : "League-average"} baseline:{" "}
            <span className="font-mono text-cream-dim">{fmtSigned(e.box.baseline_off, 2)}</span> off
            / <span className="font-mono text-cream-dim">{fmtSigned(e.box.baseline_def, 2)}</span>{" "}
            def. Box stats miss most of defense (rotations, switching, deterrence), so the tape
            carries most defensive credit.
          </p>
        )}

        {model && Object.keys(model.wage_sheet).length > 0 && (
          <div className="border-t border-rule/60 pt-2.5">
            <p className="font-mono text-kicker uppercase tracking-kicker text-cream-dim">
              Wage sheet{groupPriced ? " (league-wide reference)" : ""}
            </p>
            <p className="mt-1">
              Points value per event for a starter.{groupPriced ? " Breakdown above uses position-group rates." : ""}
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-data sm:grid-cols-3">
              {WAGE_COPY.filter(([k]) => model.wage_sheet[k] != null).map(([k, label]) => (
                <div key={k} className="flex items-baseline justify-between border-b border-rule/30 py-1.5">
                  <dt className="text-cream-dimmer">{label}</dt>
                  <dd className={(model.wage_sheet[k] ?? 0) >= 0 ? "text-cream" : "text-cream-dim"}>
                    {fmtSigned(model.wage_sheet[k] ?? 0, 2)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {model && (
          <div className="border-t border-rule/60 pt-2.5">
            <p className="font-mono text-kicker uppercase tracking-kicker text-cream-dim">Tape</p>
            <p className="mt-1">
              All 10-man possessions from {first}–{last} (recent seasons weighted highest).
              {model.playoffs_included && " Playoff possessions count 1×."}
              {model.luck_adjusted && " Opponent 3PT defense is luck-adjusted."}{" "}
              {name}: <span className="font-mono text-cream-dim">{e.tape.n_off_poss.toLocaleString()}</span>{" "}
              possessions
              {e.tape.n_def_poss !== e.tape.n_off_poss && (
                <>
                  {" "}
                  (<span className="font-mono text-cream-dim">{e.tape.n_def_poss.toLocaleString()}</span>{" "}
                  defense)
                </>
              )}
              .
            </p>
          </div>
        )}
      </NotesDrawer>

      <p className="mt-4 text-meta text-cream-dimmer">
        <Link href="/hoops/sim/players" className="underline hover:text-cream-dim">
          ← League ranking
        </Link>
      </p>
    </>
  );
}
