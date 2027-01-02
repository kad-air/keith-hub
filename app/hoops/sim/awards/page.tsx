import type { Metadata } from "next";
import { Suspense } from "react";
import AwardsClient from "@/components/hoops/AwardsClient";
import HoopsNav from "@/components/hoops/HoopsNav";
import { DEFAULT_AWARDS_VIEW, normalizeAwardsView } from "@/lib/hoops/awards";
import { getLockedAllStar } from "@/lib/hoops/awardsLocks";
import { DEFAULT_PLAYER_BASIS, normalizePlayerBasis } from "@/lib/hoops/playervalue";
import { getAllPlayers, getHoopsMeta, getResultsWindow, getTeamRows } from "@/lib/hoops/queries";
import type { Conference } from "@/lib/hoops/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hoops · Awards — hub" };

export default function HoopsAwardsPage({
  searchParams,
}: {
  searchParams: { view?: string; basis?: string; mode?: string };
}) {
  const rows = getAllPlayers();
  const meta = getHoopsMeta();
  const teams = getTeamRows();
  const teamConferences: Record<string, Conference> = {};
  for (const t of teams) teamConferences[t.tri] = t.conference;

  const seasonStartYear = meta.mvpMeta?.season_start_year ?? meta.seasonStartYear;
  const lockedAllStar = seasonStartYear != null ? getLockedAllStar(seasonStartYear) : null;

  const initialView = normalizeAwardsView(searchParams.view) ?? DEFAULT_AWARDS_VIEW;
  const initialBasis = normalizePlayerBasis(searchParams.basis) ?? DEFAULT_PLAYER_BASIS;
  const initialMode: "locked" | "live" =
    lockedAllStar != null && searchParams.mode?.trim().toLowerCase() !== "live"
      ? "locked"
      : "live";

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <HoopsNav area="sim" active="awards" through={getResultsWindow()?.to ?? null} />
      <Suspense>
        <AwardsClient
          rows={rows}
          teamConferences={teamConferences}
          meta={meta}
          initialView={initialView}
          initialBasis={initialBasis}
          lockedAllStar={lockedAllStar}
          initialMode={initialMode}
        />
      </Suspense>
    </article>
  );
}
