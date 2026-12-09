"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import SectionTabKeys from "@/components/SectionTabKeys";
import Toast from "@/components/Toast";
import { FIT_LABEL } from "@/lib/jobs/fit";
import type { JobAction } from "@/lib/jobs/store";
import type { Fit } from "@/lib/jobs/types";
import type { JobView, JobsPageData, JobsStatus } from "@/lib/jobs/view";
import { useKeyboard } from "@/lib/useKeyboard";
import { JOB_VIEWS } from "./views";
import type { JobsViewKey } from "./views";

// The Jobs page: roles the Mac Mini collector found, grouped by fit, with the
// three verdicts (save, not for me, applied) and the collector's status.
//
// Everything here is display. Fit, "new" and the status block are worked out
// on the server (lib/jobs/view.ts) against the current config/jobs.yml.

const TZ = "America/Denver";
// Fixed time zone and locale so the server render and the browser agree.
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" });
const DAY_YEAR = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" });
const DAY_TIME = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function day(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Date.now() - d.getTime() > 300 * 86_400_000 ? DAY_YEAR.format(d) : DAY.format(d);
}

const dollars = (n: number) => `$${Math.round(n / 1000)}K`;

/** The groups of the Open roles view, in page order. The last three start collapsed. */
const GROUPS: Array<{ fit: Fit; blurb: string; collapsed?: boolean }> = [
  { fit: "likely", blurb: "Posted base tops out at or above the Likely line." },
  { fit: "possible", blurb: "Posted base is in the Possible band — worth it if the equity is real." },
  { fit: "unknown", blurb: "No posted range. Check the posting." },
  { fit: "unscored", blurb: "Waiting for the scoring pass." },
  { fit: "below", blurb: "A match on level and function, but the posted range tops out under the Possible line.", collapsed: true },
  { fit: "filtered", blurb: "Passed the title filter; the scoring pass says it isn't your kind of role. Here so the filter can be tuned.", collapsed: true },
];

function sortRoles(a: JobView, b: JobView): number {
  if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
  const seen = b.firstSeenAt.localeCompare(a.firstSeenAt);
  if (seen !== 0) return seen;
  const posted = (b.postedAt ?? "").localeCompare(a.postedAt ?? "");
  if (posted !== 0) return posted;
  return (b.score ?? -1) - (a.score ?? -1);
}

function workplaceChip(job: JobView): { label: string; flag: boolean } {
  if (job.workplace === "remote" || (job.remote === true && job.workplace === null)) return { label: "Remote", flag: false };
  if (job.workplace === "hybrid") return { label: job.remote ? "Hybrid · remote OK" : "Hybrid", flag: !job.remote };
  if (job.workplace === "onsite" || job.remote === false) return { label: "Onsite", flag: true };
  if (job.remote === true) return { label: "Remote OK", flag: false };
  return { label: "Remote not stated", flag: false };
}

const FIT_CHIP: Record<Fit, string> = {
  likely: "border-job-likely/60 text-job-likely",
  possible: "border-job-possible/60 text-job-possible",
  unknown: "border-rule-strong text-cream-dim",
  below: "border-rule text-cream-dimmer",
  filtered: "border-rule text-cream-dimmer",
  unscored: "border-rule text-cream-dimmer",
};

function ActionButton({ label, active, onClick, title }: { label: string; active?: boolean; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={[
        "border px-2.5 py-1.5 font-mono text-[0.64rem] uppercase tracking-kicker transition-colors",
        active ? "border-accent/50 bg-accent-soft text-accent" : "border-rule/70 text-cream-dim hover:border-rule-strong hover:text-cream",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

function JobCard({ job, onAction }: { job: JobView; onAction: (job: JobView, action: JobAction) => void }) {
  const wp = workplaceChip(job);
  const posted = day(job.postedAt);
  const gone = day(job.goneAt);
  return (
    <li className="border-b border-rule/50 py-4" data-job-card={job.id}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate font-mono text-[0.68rem] uppercase tracking-kicker text-cream-dim">
          {job.company}
          {job.utah && <span className="text-cream-dimmer"> · Utah</span>}
          {job.isNew && <span className="ml-2 text-accent">New</span>}
        </p>
        <span className={`shrink-0 whitespace-nowrap border px-1.5 py-0.5 font-mono text-[0.6rem] uppercase tracking-kicker ${FIT_CHIP[job.fit]}`}>
          {FIT_LABEL[job.fit]}
        </span>
      </div>

      <h3 className="mt-1 font-display text-[1.15rem] leading-snug">
        <a
          href={job.url}
          target="_blank"
          rel="noopener noreferrer"
          data-kb-item
          data-job-id={job.id}
          className={job.goneAt ? "text-cream-dim line-through decoration-rule-strong" : "text-cream hover:text-accent"}
        >
          {job.title}
        </a>
      </h3>

      {job.reason && <p className="mt-1 text-[0.92rem] leading-snug text-cream-dim">{job.reason}</p>}

      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[0.68rem] text-cream-dim">
        <span className={job.pay ? "text-cream" : "text-cream-dimmer"}>{job.pay ?? "No posted range"}</span>
        {job.location && <span>{job.location}</span>}
        <span className={wp.flag ? "text-accent" : wp.label === "Remote not stated" ? "text-cream-dimmer" : ""}>{wp.label}</span>
        {posted && <span className="text-cream-dimmer">posted {posted}</span>}
        {job.score !== null && <span className="text-cream-dimmer">match {job.score}</span>}
        {job.notifyState === "held" && <span className="text-cream-dimmer">would have alerted</span>}
      </p>

      {gone && (
        <p className="mt-1.5 font-mono text-[0.68rem] text-accent">Posting removed {gone}</p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton label={job.savedAt ? "Saved" : "Save"} active={!!job.savedAt} onClick={() => onAction(job, job.savedAt ? "unsave" : "save")} />
        <ActionButton
          label={job.dismissedAt ? "Dismissed" : "Not for me"}
          active={!!job.dismissedAt}
          title="Hides the role and teaches the scoring pass what you don't want"
          onClick={() => onAction(job, job.dismissedAt ? "undismiss" : "dismiss")}
        />
        <ActionButton label="Applied" active={!!job.appliedAt} onClick={() => onAction(job, job.appliedAt ? "unapplied" : "applied")} />
      </div>
    </li>
  );
}

function Group({
  title,
  blurb,
  jobs,
  collapsed,
  onAction,
}: {
  title: string;
  blurb: string;
  jobs: JobView[];
  collapsed?: boolean;
  onAction: (job: JobView, action: JobAction) => void;
}) {
  if (jobs.length === 0) return null;
  const heading = (
    <>
      <span className="font-display text-xl text-cream">{title}</span>
      <span className="ml-2 font-mono text-[0.7rem] text-cream-dim">{jobs.length}</span>
    </>
  );
  const list = (
    <>
      <p className="mt-0.5 text-sm text-cream-dimmer">{blurb}</p>
      <ul className="mt-1">
        {jobs.map((j) => (
          <JobCard key={j.id} job={j} onAction={onAction} />
        ))}
      </ul>
    </>
  );
  if (collapsed) {
    return (
      <details className="mt-8 border-t border-rule/60 pt-4">
        <summary className="cursor-pointer select-none marker:text-cream-dimmer">{heading}</summary>
        {list}
      </details>
    );
  }
  return (
    <section className="mt-8">
      <h2>{heading}</h2>
      {list}
    </section>
  );
}

function StatusSection({ status }: { status: JobsStatus }) {
  const run = status.lastRun;
  const minutes = run ? Math.max(1, Math.round((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 60_000)) : null;
  const bad = run && run.status !== "ok";
  const push = status.lastRolesPush;
  return (
    <section className="mt-12 border-t border-rule pt-5" aria-label="Collector status">
      <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">Collector status</p>

      {run ? (
        <p className={`mt-2 text-sm ${bad || status.stale ? "text-accent" : "text-cream"}`}>
          Last run {DAY_TIME.format(new Date(run.received_at))}
          {run.partial ? " (partial, by hand)" : ""}
          {run.status === "failed" ? " — failed" : run.status === "degraded" ? " — most boards failed" : ""}
          {status.stale ? ` — nothing received for ${Math.round(status.hoursSinceLastRun ?? 0)} hours` : ""}
        </p>
      ) : (
        <p className="mt-2 text-sm text-cream-dim">No run received yet. The collector runs on the Mac Mini once a day.</p>
      )}
      {run && (
        <p className="mt-1 font-mono text-[0.68rem] text-cream-dim">
          {minutes} min · {run.boards_ok} of {run.boards_total} boards read · {run.candidates} candidates · {run.new_count} new · {run.gone_count} removed
          {run.host ? ` · ${run.host}` : ""}
        </p>
      )}
      {run?.fatal && <p className="mt-1 font-mono text-[0.68rem] text-accent">{run.fatal}</p>}

      <p className="mt-3 text-sm text-cream-dim">
        Role alerts are <span className="text-cream">{status.alerts.roles ? "on" : "off"}</span> ({status.alerts.fits.join(" + ")}); health alerts are{" "}
        <span className="text-cream">{status.alerts.health ? "on" : "off"}</span>.
      </p>
      {!status.pushSubscribed && (
        <p className="mt-1 text-sm text-accent">
          No device is subscribed, so alerts have nowhere to go. Turn them on from the gear menu on your phone (Enable alerts).
        </p>
      )}
      {push && (
        <p className="mt-1 text-sm text-cream-dim">
          {push.sent ? "Last alert sent" : push.reason === "no-subscription" ? "Last alert had no device to go to" : "Alerts were off; this would have been sent"}{" "}
          {DAY_TIME.format(new Date(push.at))}: <span className="text-cream">{push.title} — {push.body}</span>
        </p>
      )}
      {status.unscored > 0 && (
        <p className="mt-1 text-sm text-cream-dim">
          {status.unscored} role{status.unscored === 1 ? "" : "s"} waiting to be scored
          {status.scoreError ? <span className="text-accent"> — {status.scoreError}</span> : "."}
        </p>
      )}

      {/* Boards = companies on the watchlist; Roles = postings that passed the title filter on the last read. */}
      <table className="mt-4 w-full max-w-[34rem] border-collapse font-mono text-[0.68rem]">
        <thead>
          <tr className="border-b border-rule text-left uppercase tracking-normal text-cream-dimmer sm:tracking-kicker">
            <th className="py-1.5 pr-3 font-normal">Platform</th>
            <th className="py-1.5 pr-3 text-right font-normal">Boards</th>
            <th className="py-1.5 pr-3 text-right font-normal">Read</th>
            <th className="py-1.5 pr-3 text-right font-normal">Failed</th>
            <th className="py-1.5 text-right font-normal">Roles</th>
          </tr>
        </thead>
        <tbody>
          {status.platforms.map((p) => (
            <tr key={p.platform} className="border-b border-rule/40 text-cream-dim">
              <td className="py-1.5 pr-3 text-cream">{p.platform}</td>
              <td className="py-1.5 pr-3 text-right">{p.companies}</td>
              <td className="py-1.5 pr-3 text-right">{p.ok}</td>
              <td className={`py-1.5 pr-3 text-right ${p.failed ? "text-accent" : ""}`}>{p.failed}</td>
              <td className="py-1.5 text-right">{p.candidates}</td>
            </tr>
          ))}
          <tr className="text-cream">
            <td className="py-1.5 pr-3">All</td>
            <td className="py-1.5 pr-3 text-right">{status.companies}</td>
            <td className="py-1.5 pr-3 text-right">{status.platforms.reduce((n, p) => n + p.ok, 0)}</td>
            <td className="py-1.5 pr-3 text-right">{status.platforms.reduce((n, p) => n + p.failed, 0)}</td>
            <td className="py-1.5 text-right">{status.platforms.reduce((n, p) => n + p.candidates, 0)}</td>
          </tr>
        </tbody>
      </table>

      {status.failedBoards.length > 0 && (
        <div className="mt-4">
          <p className="font-mono text-[0.68rem] uppercase tracking-kicker text-accent">
            {status.failedBoards.length} board{status.failedBoards.length === 1 ? "" : "s"} failing
          </p>
          <ul className="mt-1">
            {status.failedBoards.map((b) => (
              <li key={b.company} className="border-b border-rule/40 py-1.5 text-sm">
                <a href={b.url} target="_blank" rel="noopener noreferrer" className="text-cream hover:text-accent">
                  {b.company}
                </a>{" "}
                <span className="font-mono text-[0.68rem] text-cream-dimmer">
                  {b.platform} · {b.failures} run{b.failures === 1 ? "" : "s"} in a row{b.lastOkAt ? ` · last read ${day(b.lastOkAt)}` : " · never read"}
                </span>
                <p className="break-words font-mono text-[0.68rem] text-cream-dim">{b.error}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {status.emptyBoards.length > 0 && (
        <p className="mt-4 text-sm text-cream-dim">
          Read fine but listed no postings at all (worth a look — a company that moves its jobs leaves an empty board behind):{" "}
          {status.emptyBoards.map((b, i) => (
            <span key={b.company}>
              {i > 0 ? ", " : ""}
              <a href={b.url} target="_blank" rel="noopener noreferrer" className="text-cream hover:text-accent">
                {b.company}
              </a>
            </span>
          ))}
          .
        </p>
      )}

      <p className="mt-4 font-mono text-[0.64rem] text-cream-dimmer">
        Likely ≥ {dollars(status.thresholds.likelyMin)} · Possible ≥ {dollars(status.thresholds.possibleMin)} posted base · match ≥ {status.thresholds.minScore} · watchlist and
        thresholds: config/jobs.yml
      </p>
    </section>
  );
}

export default function JobsClient({ initial, view }: { initial: JobsPageData; view: JobsViewKey }) {
  const [jobs, setJobs] = useState<JobView[]>(initial.jobs);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  // A navigation between views re-renders the server page; take its data.
  useEffect(() => setJobs(initial.jobs), [initial.jobs]);

  const act = useCallback(async (job: JobView, action: JobAction, quiet = false) => {
    const now = new Date().toISOString();
    const patch: Partial<JobView> =
      action === "save" ? { savedAt: now, dismissedAt: null }
      : action === "unsave" ? { savedAt: null }
      : action === "dismiss" ? { dismissedAt: now, savedAt: null }
      : action === "undismiss" ? { dismissedAt: null }
      : action === "applied" ? { appliedAt: now, dismissedAt: null }
      : { appliedAt: null };
    setJobs((cur) => cur.map((j) => (j.id === job.id ? { ...j, ...patch } : j)));
    if (!quiet) {
      const undo: Partial<Record<JobAction, JobAction>> = { dismiss: "undismiss", applied: "unapplied", save: "unsave" };
      const said: Partial<Record<JobAction, string>> = { dismiss: "Not for me", applied: "Marked applied", save: "Saved" };
      const back = undo[action];
      if (back && said[action]) setToast({ message: `${said[action]} — ${job.title}`, undo: () => void act({ ...job, ...patch }, back, true) });
    }
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(job.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
        keepalive: true,
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { job: JobView };
      setJobs((cur) => cur.map((j) => (j.id === job.id ? data.job : j)));
    } catch {
      setJobs((cur) => cur.map((j) => (j.id === job.id ? job : j)));
      setToast({ message: "That didn't save — try again" });
    }
  }, []);

  // s / x / a act on the role j/k landed on (its title link carries data-job-id).
  const focused = useCallback(() => {
    const id = (document.activeElement as HTMLElement | null)?.dataset.jobId;
    return id ? jobs.find((j) => j.id === id) : undefined;
  }, [jobs]);
  useKeyboard({
    s: () => { const j = focused(); if (j) void act(j, j.savedAt ? "unsave" : "save"); },
    x: () => { const j = focused(); if (j) void act(j, j.dismissedAt ? "undismiss" : "dismiss"); },
    a: () => { const j = focused(); if (j) void act(j, j.appliedAt ? "unapplied" : "applied"); },
  });

  const open = useMemo(() => jobs.filter((j) => !j.dismissedAt && !j.appliedAt && !j.goneAt), [jobs]);
  const byFit = useMemo(() => {
    const m = new Map<Fit, JobView[]>();
    for (const j of [...open].sort(sortRoles)) m.set(j.fit, [...(m.get(j.fit) ?? []), j]);
    return m;
  }, [open]);
  const removed = useMemo(
    () => jobs.filter((j) => j.goneAt && !j.dismissedAt && !j.appliedAt && j.fit !== "filtered").sort((a, b) => (b.goneAt ?? "").localeCompare(a.goneAt ?? "")),
    [jobs],
  );
  const saved = useMemo(() => jobs.filter((j) => j.savedAt).sort((a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? "")), [jobs]);
  const applied = useMemo(() => jobs.filter((j) => j.appliedAt).sort((a, b) => (b.appliedAt ?? "").localeCompare(a.appliedAt ?? "")), [jobs]);
  const dismissed = useMemo(() => jobs.filter((j) => j.dismissedAt).sort((a, b) => (b.dismissedAt ?? "").localeCompare(a.dismissedAt ?? "")), [jobs]);

  const counts: Record<JobsViewKey, number> = {
    roles: (byFit.get("likely")?.length ?? 0) + (byFit.get("possible")?.length ?? 0) + (byFit.get("unknown")?.length ?? 0),
    saved: saved.length,
    applied: applied.length,
    dismissed: dismissed.length,
  };
  const newCount = open.filter((j) => j.isNew && (j.fit === "likely" || j.fit === "possible" || j.fit === "unknown")).length;
  const run = initial.status.lastRun;

  const flat = (list: JobView[], empty: string) =>
    list.length === 0 ? (
      <p className="mt-8 text-sm text-cream-dim">{empty}</p>
    ) : (
      <ul className="mt-4">
        {list.map((j) => (
          <JobCard key={j.id} job={j} onAction={act} />
        ))}
      </ul>
    );

  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <header>
        <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cream-dimmer">Section</p>
        <h1 className="mt-1 font-display text-2xl text-cream">Jobs</h1>
        <p className="mt-1 text-sm text-cream-dim">
          {counts.roles} open role{counts.roles === 1 ? "" : "s"} worth a look
          {newCount > 0 ? `, ${newCount} new` : ""} across {initial.status.companies} companies
          {run ? ` · read ${DAY_TIME.format(new Date(run.received_at))}` : ""}
          {initial.status.failedBoards.length > 0 ? (
            <a href="#jobs-status" className="text-accent">
              {" "}· {initial.status.failedBoards.length} board{initial.status.failedBoards.length === 1 ? "" : "s"} failing
            </a>
          ) : null}
        </p>
        <SectionTabKeys hrefs={JOB_VIEWS.map((v) => v.href)} />
        <nav className="mt-3 flex gap-1.5 overflow-x-auto sm:gap-2">
          {JOB_VIEWS.map((v) => (
            <Link
              key={v.key}
              href={v.href}
              className={`whitespace-nowrap border px-2 py-1 font-mono text-[0.64rem] uppercase tracking-normal transition-colors sm:px-3 sm:text-[0.7rem] sm:tracking-kicker ${
                v.key === view ? "border-accent/70 text-accent" : "border-rule/60 text-cream-dim hover:border-accent/40 hover:text-cream"
              }`}
            >
              {v.label}
              {counts[v.key] > 0 ? <span className="ml-1.5 text-cream-dimmer">{counts[v.key]}</span> : null}
            </Link>
          ))}
        </nav>
      </header>

      {view === "roles" && (
        <>
          {open.length === 0 && (
            <p className="mt-8 text-sm text-cream-dim">
              {run ? "Nothing open right now." : "Nothing here yet — the first collector run fills this in."}
            </p>
          )}
          {GROUPS.map((g) => (
            <Group key={g.fit} title={FIT_LABEL[g.fit]} blurb={g.blurb} jobs={byFit.get(g.fit) ?? []} collapsed={g.collapsed} onAction={act} />
          ))}
          <Group
            title="Recently removed"
            blurb="Postings that have left their board. Saved and applied roles keep their own record."
            jobs={removed}
            collapsed
            onAction={act}
          />
        </>
      )}
      {view === "saved" && flat(saved, "Nothing saved yet.")}
      {view === "applied" && flat(applied, "Nothing marked applied yet.")}
      {view === "dismissed" && flat(dismissed, "Nothing dismissed. “Not for me” on a role puts it here and teaches the scoring pass.")}

      <div id="jobs-status" className="scroll-mt-24">
        <StatusSection status={initial.status} />
      </div>

      {toast && (
        <Toast
          message={toast.message}
          actionLabel={toast.undo ? "Undo" : undefined}
          onAction={toast.undo ? () => { toast.undo?.(); setToast(null); } : undefined}
          onDismiss={() => setToast(null)}
        />
      )}
    </article>
  );
}
