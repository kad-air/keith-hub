import type { Metadata } from "next";
import { Suspense } from "react";
import HoopsNav from "@/components/hoops/HoopsNav";
import TeamsClient from "@/components/hoops/TeamsClient";
import {
  availableRatingModes,
  getHoopsMeta,
  getLeagueFormSummaries,
  getNightlyMeta,
  getResultsWindow,
  getRosterSizes,
  getTeamRows,
  isRatingMode,
  resolveRatingMode,
} from "@/lib/hoops/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Hoops · Teams — hub" };

export default function HoopsTeamsPage() {
  const rows = getTeamRows();
  const meta = getHoopsMeta();
  const sizes = Object.fromEntries(getRosterSizes());
  const modes = availableRatingModes(rows);
  const nightly = getNightlyMeta();
  const initialMode = resolveRatingMode(rows);

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <HoopsNav area="sim" active="teams" through={getResultsWindow()?.to ?? null} />
      <Suspense>
        <TeamsClient
          rows={rows.map((r) => ({ ...r, nightly_movers_json: null }))}
          rosterSizes={sizes}
          form={getLeagueFormSummaries()}
          resultsWindow={getResultsWindow()}
          meta={meta}
          modes={modes}
          nightly={nightly}
          initialMode={initialMode}
        />
      </Suspense>
    </article>
  );
}
