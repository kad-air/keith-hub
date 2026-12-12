import type { Metadata } from "next";
import { SpeedClient } from "@/components/scale-hero/SpeedClient";
import { levelById, levelNumber } from "@/lib/scale-hero/levels";
import { fromQuery, toQuery, type PatternParams } from "@/lib/scale-hero/patternParams";

export const metadata: Metadata = { title: "Speed ladder — Scale Hero — hub" };

type SP = Record<string, string | string[] | undefined>;

/** ?level=N climbs that level's pattern; otherwise the pattern is in the query (free play). */
export default function SpeedPage({ searchParams }: { searchParams: SP }) {
  const level = levelById(Number(searchParams.level));
  if (level) {
    const p: PatternParams = {
      key: level.key,
      scale: level.scale,
      lo: level.lo,
      hi: level.hi,
      fromRoot: !!level.fromRoot,
      octaves: level.octaves,
      order: level.order,
      sequence: level.sequence ?? "straight",
      perBeat: level.perBeat,
      bpm: level.bpm,
      okMs: level.okMs,
      exactOctave: level.exactOctave,
    };
    return <SpeedClient pattern={p} backHref={`/practice/scale-hero/level/${level.id}`} backLabel={`Level ${levelNumber(level.id)}`} />;
  }
  const p = fromQuery(searchParams);
  return <SpeedClient pattern={p} backHref={`/practice/scale-hero/free?${toQuery(p)}`} backLabel="Free play" />;
}
