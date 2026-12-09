// The Jobs page's four views. Plain data, shared by the server page (which
// reads ?view=) and the client. Keep the order in step with lib/shortcuts.ts
// (the `jobs` rows: 1–4).
export const JOB_VIEWS = [
  { key: "roles", label: "Open roles", href: "/jobs" },
  { key: "saved", label: "Saved", href: "/jobs?view=saved" },
  { key: "applied", label: "Applied", href: "/jobs?view=applied" },
  { key: "dismissed", label: "Dismissed", href: "/jobs?view=dismissed" },
] as const;

export type JobsViewKey = (typeof JOB_VIEWS)[number]["key"];
