import Link from "next/link";
import NotesDrawer from "@/components/hoops/NotesDrawer";
import { STAT_COPY } from "@/components/hoops/PlayerExplain";
import {
  LEDGER_ORDER,
  LEDGER_SHORT,
  compareVerdict,
  ledgerLines,
  pct,
  seasonLabel,
  shiftExplainToReplacement,
  verdictSentence,
} from "@/lib/hoops/compare";
import type { LedgerKey, LedgerLine } from "@/lib/hoops/compare";
import { stackDisplay } from "@/lib/hoops/playervalue";
import type { ReplacementLevels } from "@/lib/hoops/playervalue";
import { fmtSigned, teamName } from "@/lib/hoops/rating";
import type { ExplainItem, ExplainModel, PlayerRow } from "@/lib/hoops/types";

// Two players' ledgers side by side — the same rows the player page prints,
// in the same words (lib/hoops/compare.ts owns both), with a second column of
// numbers and one plain-language sentence at the bottom saying who is rated
// higher and why.
//
// Two narrow columns AT EVERY WIDTH, on purpose: a comparison read one player
// at a time is not a comparison. That is what sets every size decision here —
// four-digit numbers, short row labels, and the per-player prose moved out of
// the table into a fine-print line underneath it.

export interface ComparePlayer {
  row: PlayerRow;
  rank: { rank: number; of: number };
}

/** The colour that means "the left-hand man" everywhere on this page. */
const A_TONE = "text-cat-hoops";
const B_TONE = "text-cream";
const A_BAR = "bg-cat-hoops/70";
const B_BAR = "bg-cream/50";

const GRID = "grid grid-cols-[minmax(0,1fr)_3rem_3rem_3rem_3rem] items-baseline gap-x-1.5";

function lastName(n: string): string {
  return n.split(" ").slice(-1)[0] || n;
}

function num(v: number | null): string {
  return v == null ? "—" : fmtSigned(v, 2);
}

// ---------------------------------------------------------------------------
// 1. The two headers
// ---------------------------------------------------------------------------

function PlayerColumn({
  p,
  tone,
  levels,
}: {
  p: ComparePlayer;
  tone: string;
  levels: ReplacementLevels | null;
}) {
  const r = p.row;
  const m = r.mvp;
  const { net, off, def, valuePg } = stackDisplay(r, levels);
  return (
    <div className="min-w-0">
      <p className="font-mono text-kicker uppercase leading-snug tracking-kicker text-cream-dimmer">
        <Link href={`/hoops/sim/teams/${r.tri}`} className="hover:underline">
          {r.tri} · {teamName(r.tri)}
        </Link>
      </p>
      <h3 className={`mt-0.5 font-display text-lg leading-tight ${tone}`}>
        <Link href={`/hoops/sim/players/${r.athlete_id}`} className="hover:underline">
          {r.name}
        </Link>
      </h3>
      <p className="mt-0.5 font-mono text-kicker uppercase leading-tight tracking-kicker text-cream-dimmer">
        {p.rank.rank > 0 ? (
          <>
            #{p.rank.rank} of {p.rank.of}
            <span className="block">Overall</span>
          </>
        ) : (
          "0 GP this season"
        )}
      </p>
      <dl className="mt-2 space-y-1.5">
        <Cell
          label="Season / Team G"
          value={m ? fmtSigned(m.overall, 2) : "—"}
          sub={
            m
              ? `${fmtSigned(m.off, 1)} off · ${fmtSigned(m.def, 1)} def · ${fmtSigned(m.wins_added, 1)}W`
              : undefined
          }
        />
        <Cell label="Active val / G" value={valuePg != null ? fmtSigned(valuePg, 2) : "—"} />
        <Cell
          label="Rate / 36"
          value={net != null ? fmtSigned(net, 2) : "—"}
          sub={off != null && def != null ? `${fmtSigned(off, 1)} off · ${fmtSigned(def, 1)} def` : undefined}
        />
        <Cell label="Expected min" value={(r.expected_minutes ?? r.minutes).toFixed(1)} />
      </dl>
    </div>
  );
}

function Cell({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-1 border-b border-rule/30 pb-1">
      <dt className="min-w-0 font-mono text-kicker uppercase leading-snug tracking-kicker text-cream-dimmer">
        {label}
      </dt>
      <dd className="shrink-0 text-right">
        <span className="font-mono text-data text-cream">{value}</span>
        {sub && (
          <span className="block font-mono text-kicker text-cream-dimmer">{sub}</span>
        )}
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. The ledger, both men
// ---------------------------------------------------------------------------

function pairRows(
  a: LedgerLine[],
  b: LedgerLine[],
): Array<{ key: LedgerKey; op?: string; a: LedgerLine | null; b: LedgerLine | null }> {
  const ai = new Map(a.map((l) => [l.key, l]));
  const bi = new Map(b.map((l) => [l.key, l]));
  return LEDGER_ORDER.filter((k) => ai.has(k) || bi.has(k)).map((k) => ({
    key: k,
    op: (ai.get(k) ?? bi.get(k))?.op,
    a: ai.get(k) ?? null,
    b: bi.get(k) ?? null,
  }));
}

/** The per-player facts that will not fit beside four columns of numbers. */
function finePrint(p: ComparePlayer, model: ExplainModel | null): string {
  const e = p.row.explain;
  if (!e) return "no breakdown in this bundle";
  const bits: string[] = [];
  if (e.box?.minutes != null) {
    bits.push(`${Math.round(e.box.minutes).toLocaleString()} minutes of box line`);
  }
  if (e.history) {
    bits.push(`history through ${seasonLabel(e.history.ref_season)}`);
    if (e.weights) {
      bits.push(
        e.weights.def !== e.weights.off
          ? `mixed ${pct(e.weights.off)} / ${pct(e.weights.def)} history`
          : `mixed ${pct(e.weights.off)} history, ${pct(1 - e.weights.off)} box`,
      );
    }
  }
  if (e.prior_floored) bits.push("scouting report set aside, under the box-evidence floor");
  bits.push(`${e.tape.n_off_poss.toLocaleString()} possessions of tape`);
  const lam = model?.lam ?? null;
  const n = Math.min(e.tape.n_off_poss, e.tape.n_def_poss);
  if (lam != null && n + lam > 0) bits.push(`${pct(n / (n + lam))} his own numbers`);
  return bits.join(" · ");
}

// ---------------------------------------------------------------------------
// 3. The wage sheet, paired
// ---------------------------------------------------------------------------

function Bar({ v, maxAbs, tone }: { v: number | null; maxAbs: number; tone: string }) {
  const w = v != null && maxAbs > 0 ? Math.min(1, Math.abs(v) / maxAbs) : 0;
  const pos = (v ?? 0) >= 0;
  return (
    <div className="relative h-1" aria-hidden>
      <span className="absolute left-1/2 top-0 h-full w-px bg-rule" />
      <span
        className={`absolute top-0 h-full ${tone}`}
        style={
          pos
            ? { left: "50%", width: `${(w * 50).toFixed(1)}%` }
            : { right: "50%", width: `${(w * 50).toFixed(1)}%` }
        }
      />
    </div>
  );
}

function ItemPair({
  stat,
  a,
  b,
  maxAbs,
}: {
  stat: string;
  a: ExplainItem | undefined;
  b: ExplainItem | undefined;
  maxAbs: number;
}) {
  const copy = STAT_COPY[stat] ?? { label: stat, unit: "" };
  const showCoefs = a?.coef != null && b?.coef != null && Math.abs(a.coef - b.coef) > 0.005;
  return (
    <li className="border-b border-rule/30 py-2">
      <div className="flex items-baseline gap-1.5">
        <span className="min-w-0 flex-1 text-body leading-snug text-cream-dim">{copy.label}</span>
        <span className={`w-12 shrink-0 text-right font-mono text-kicker ${A_TONE}`}>
          {num(a?.contrib ?? null)}
        </span>
        <span className={`w-12 shrink-0 text-right font-mono text-kicker ${B_TONE}`}>
          {num(b?.contrib ?? null)}
        </span>
      </div>
      {showCoefs && (
        <div className="flex items-baseline gap-1 text-kicker text-cream-dimmer">
          <span className="min-w-0 flex-1 leading-snug">priced at ×{(a?.coef as number).toFixed(2)} / ×{(b?.coef as number).toFixed(2)}</span>
        </div>
      )}
      <div className="mt-1 space-y-[2px]">
        <Bar v={a?.contrib ?? null} maxAbs={maxAbs} tone={A_BAR} />
        <Bar v={b?.contrib ?? null} maxAbs={maxAbs} tone={B_BAR} />
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------

export default function PlayerCompare({
  a,
  b,
  model,
  levels,
}: {
  a: ComparePlayer;
  b: ComparePlayer;
  model: ExplainModel | null;
  levels: ReplacementLevels | null;
}) {
  const rawAe = a.row.explain;
  const rawBe = b.row.explain;
  let aShort = lastName(a.row.name);
  let bShort = lastName(b.row.name);
  if (aShort === bShort) {
    aShort = a.row.name;
    bShort = b.row.name;
  }

  const header = (
    <section className="mt-4 grid grid-cols-2 gap-3">
      <PlayerColumn p={a} tone={A_TONE} levels={levels} />
      <PlayerColumn p={b} tone={B_TONE} levels={levels} />
    </section>
  );

  if (!rawAe || !rawBe) {
    const missing = [!rawAe ? a.row.name : null, !rawBe ? b.row.name : null]
      .filter(Boolean)
      .join(" and ");
    return (
      <>
        {header}
        <p className="mt-6 border-l-2 border-cat-hoops pl-3 text-body text-cream-dim">
          Breakdown missing for {missing} — run{" "}
          <span className="font-mono">hoops tape-refresh</span> and republish.
        </p>
      </>
    );
  }

  const ae = shiftExplainToReplacement(rawAe, levels);
  const be = shiftExplainToReplacement(rawBe, levels);

  const aRows = ledgerLines(ae, model);
  const bRows = ledgerLines(be, model);
  const rows = pairRows(aRows, bRows);

  const aItems = new Map((ae.box?.items ?? []).map((it) => [`${it.side}:${it.stat}`, it]));
  const bItems = new Map((be.box?.items ?? []).map((it) => [`${it.side}:${it.stat}`, it]));
  const allItems = [...(ae.box?.items ?? []), ...(be.box?.items ?? [])];
  const maxAbs = allItems.reduce((m, it) => Math.max(m, Math.abs(it.contrib)), 0);
  const statsOn = (side: "off" | "def"): string[] =>
    Object.keys(STAT_COPY).filter(
      (s) => aItems.has(`${side}:${s}`) || bItems.has(`${side}:${s}`),
    );

  const v = compareVerdict(
    { name: aShort, e: ae, valuePg: stackDisplay(a.row, levels).valuePg },
    { name: bShort, e: be, valuePg: stackDisplay(b.row, levels).valuePg },
  );
  const sentence = verdictSentence(v, aShort, bShort);

  const lam = model?.lam ?? null;
  const first = model ? seasonLabel(model.seasons.first) : "the tape window";
  const last = model ? seasonLabel(model.seasons.last) : "";

  return (
    <>
      {header}

      {/* ── The ledger ───────────────────────────────────────────────── */}
      <section className="mt-7">
        <h3 className="font-display text-lg text-cream">Rating breakdown</h3>
        <p className="mt-1 text-meta text-cream-dimmer">
          Prior blended with possessions from {first}
          {last && `–${last}`}.
        </p>

        <div className="mt-3 overflow-x-auto">
          <ol className="min-w-[300px]">
            <li className={`${GRID} border-b border-rule/60 pb-1.5`}>
              <span />
              <span
                className={`col-span-2 min-w-0 text-center font-mono text-kicker uppercase leading-snug tracking-kicker ${A_TONE}`}
              >
                {aShort}
              </span>
              <span
                className={`col-span-2 min-w-0 text-center font-mono text-kicker uppercase leading-snug tracking-kicker ${B_TONE}`}
              >
                {bShort}
              </span>
            </li>
            <li className={`${GRID} border-b border-rule/30 pb-1.5 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer`}>
              <span>per 36</span>
              <span className="text-right">Off</span>
              <span className="text-right">Def</span>
              <span className="text-right">Off</span>
              <span className="text-right">Def</span>
            </li>
            {rows.map((r) => {
              const result = r.key === "rating" || r.key === "scouting";
              const muted = r.key === "no-prior" || r.key === "floored";
              const tone = result
                ? "text-cream"
                : muted
                  ? "text-cream-dimmer"
                  : "text-cream-dim";
              return (
                <li
                  key={r.key}
                  className={`${GRID} py-2 ${
                    r.key === "rating"
                      ? "border-t border-rule/60 pt-2.5"
                      : "border-b border-rule/30"
                  }`}
                >
                  <span
                    className={`min-w-0 text-meta leading-snug ${
                      r.key === "rating" ? "font-display text-cream" : tone
                    }`}
                  >
                    <span className="font-mono text-kicker text-cream-dimmer">{r.op ?? ""}</span>{" "}
                    {LEDGER_SHORT[r.key]}
                  </span>
                  <span className={`text-right font-mono text-kicker ${tone}`}>
                    {num(r.a?.off ?? null)}
                  </span>
                  <span className={`text-right font-mono text-kicker ${tone}`}>
                    {num(r.a?.def ?? null)}
                  </span>
                  <span className={`text-right font-mono text-kicker ${tone}`}>
                    {num(r.b?.off ?? null)}
                  </span>
                  <span className={`text-right font-mono text-kicker ${tone}`}>
                    {num(r.b?.def ?? null)}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <dl className="mt-3 space-y-1.5 text-meta leading-snug text-cream-dimmer">
          <div>
            <dt className={`font-mono text-kicker uppercase tracking-kicker ${A_TONE}`}>
              {aShort}
            </dt>
            <dd>{finePrint(a, model)}</dd>
          </div>
          <div>
            <dt className={`font-mono text-kicker uppercase tracking-kicker ${B_TONE}`}>
              {bShort}
            </dt>
            <dd>{finePrint(b, model)}</dd>
          </div>
        </dl>
      </section>

      {/* ── The wage sheet, paired ───────────────────────────────────── */}
      {maxAbs > 0 && (
        <section className="mt-8">
          <h3 className="font-display text-lg text-cream">Box &amp; tracking breakdown</h3>
          <p className="mt-1 text-meta text-cream-dimmer">
            Per-36 rates vs league on a shared bar scale.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-rule/60 pb-2 font-mono text-kicker uppercase tracking-kicker">
            <span className={`flex min-w-0 items-center gap-1.5 ${A_TONE}`}>
              <span className={`h-1.5 w-4 shrink-0 ${A_BAR}`} aria-hidden />
              <span>{aShort}</span>
            </span>
            <span className={`flex min-w-0 items-center gap-1.5 ${B_TONE}`}>
              <span className={`h-1.5 w-4 shrink-0 ${B_BAR}`} aria-hidden />
              <span>{bShort}</span>
            </span>
          </div>
          <p className="mt-2 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
            Offense · {fmtSigned(ae.box?.off ?? 0, 2)} vs {fmtSigned(be.box?.off ?? 0, 2)}
          </p>
          <ol className="mt-1">
            {statsOn("off").map((s) => (
              <ItemPair
                key={`off:${s}`}
                stat={s}
                a={aItems.get(`off:${s}`)}
                b={bItems.get(`off:${s}`)}
                maxAbs={maxAbs}
              />
            ))}
          </ol>
          <p className="mt-3 font-mono text-kicker uppercase tracking-kicker text-cream-dimmer">
            Defense · {fmtSigned(ae.box?.def ?? 0, 2)} vs {fmtSigned(be.box?.def ?? 0, 2)}
          </p>
          <ol className="mt-1">
            {statsOn("def").map((s) => (
              <ItemPair
                key={`def:${s}`}
                stat={s}
                a={aItems.get(`def:${s}`)}
                b={bItems.get(`def:${s}`)}
                maxAbs={maxAbs}
              />
            ))}
          </ol>
        </section>
      )}

      {/* ── The verdict ──────────────────────────────────────────────── */}
      <section className="mt-8 border-l-2 border-cat-hoops pl-3">
        <h3 className="font-display text-lg text-cream">Summary</h3>
        <p className="mt-1 text-sm leading-relaxed text-cream-dim">{monoNumbers(sentence)}</p>
        {v.shapesDiffer && (
          <p className="mt-2 text-xs text-cream-dimmer">
            Compared on the shared prior-vs-tape split (only one has plus-minus history).
          </p>
        )}
      </section>

      <NotesDrawer>
        <p>
          Box score stats miss most of defense (rotations, switching, deterrence), so the tape
          carries most defensive credit.
        </p>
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
      </NotesDrawer>
    </>
  );
}

/** Render a generated sentence with its figures in the mono face, without
 *  letting the component invent any: the string is the single source. */
function monoNumbers(s: string): React.ReactNode[] {
  const parts = s.split(/([-+]?\d[\d,]*(?:\.\d+)?)/g);
  return parts.map((p, i) =>
    /^[-+]?\d[\d,]*(?:\.\d+)?$/.test(p) ? (
      <span key={i} className="font-mono text-cream">
        {p}
      </span>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}
