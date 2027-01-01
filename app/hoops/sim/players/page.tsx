import type { Metadata } from "next";
import { Suspense } from "react";
import HoopsNav from "@/components/hoops/HoopsNav";
import PlayersClient from "@/components/hoops/PlayersClient";
import {
  DEFAULT_PLAYER_BASIS,
  defaultSortFor,
  normalizePlayerBasis,
  normalizePlayerSort,
} from "@/lib/hoops/playervalue";
import { getAllPlayers, getHoopsMeta, getResultsWindow, getTeamRows } from "@/lib/hoops/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hoops · Players — hub" };

export default function HoopsPlayersPage({
  searchParams,
}: {
  searchParams: { sort?: string; team?: string; basis?: string };
}) {
  const rows = getAllPlayers();
  const meta = getHoopsMeta();
  const tris = getTeamRows().map((t) => t.tri);

  const initialSort = normalizePlayerSort(searchParams.sort) ?? defaultSortFor(rows);
  const initialBasis = normalizePlayerBasis(searchParams.basis) ?? DEFAULT_PLAYER_BASIS;
  const wanted = searchParams.team?.toUpperCase();
  const initialTeam = wanted && tris.includes(wanted) ? wanted : null;

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <HoopsNav area="sim" active="players" through={getResultsWindow()?.to ?? null} />
      <Suspense>
        <PlayersClient
          rows={rows}
          tris={tris}
          meta={meta}
          initialSort={initialSort}
          initialTeam={initialTeam}
          initialBasis={initialBasis}
        />
      </Suspense>
    </article>
  );
}
