import type { Metadata } from "next";
import JobsClient from "@/components/jobs/JobsClient";
import { JOB_VIEWS } from "@/components/jobs/views";
import type { JobsViewKey } from "@/components/jobs/views";
import { getDb } from "@/lib/db";
import { getJobsConfig } from "@/lib/jobs/configFile";
import { getJobsPageData } from "@/lib/jobs/view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Jobs — hub" };

export default function JobsPage({ searchParams }: { searchParams: { view?: string } }) {
  const view = (JOB_VIEWS.find((v) => v.key === searchParams.view)?.key ?? "roles") as JobsViewKey;
  let data;
  try {
    data = getJobsPageData(getDb(), getJobsConfig());
  } catch (err) {
    // A broken config/jobs.yml should say so on the page, not 500 it.
    return (
      <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
        <h1 className="font-display text-2xl text-cream">Jobs</h1>
        <p className="mt-3 text-sm text-accent">The jobs config could not be read: {(err as Error).message}</p>
      </article>
    );
  }
  return <JobsClient initial={data} view={view} />;
}
