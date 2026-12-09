// Jobs — the loose title filter the collector applies before anything is sent
// to the hub. Pure, imports only types.
//
// Loose on purpose: it exists to turn a 3,000-posting board into a few dozen
// candidates, not to decide what fits — the scoring pass does that. A title
// passes when it names a senior level AND touches a relevant function AND hits
// no hard exclude. The three lists are regexes in config/jobs.yml
// (`title_filter:`), matched case-insensitively.
import type { TitleFilterConfig } from "./types.ts";

export type CompiledTitleFilter = { level: RegExp[]; function: RegExp[]; exclude: RegExp[] };

export function compileTitleFilter(cfg: TitleFilterConfig): CompiledTitleFilter {
  const compile = (list: string[], what: string) =>
    list.map((src) => {
      try {
        return new RegExp(src, "i");
      } catch (err) {
        throw new Error(`title_filter.${what}: bad pattern ${JSON.stringify(src)} — ${(err as Error).message}`);
      }
    });
  return {
    level: compile(cfg.level, "level"),
    function: compile(cfg.function, "function"),
    exclude: compile(cfg.exclude, "exclude"),
  };
}

export function passesTitleFilter(title: string, f: CompiledTitleFilter): boolean {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) return false;
  if (!f.level.some((re) => re.test(t))) return false;
  if (f.function.length > 0 && !f.function.some((re) => re.test(t))) return false;
  if (f.exclude.some((re) => re.test(t))) return false;
  return true;
}

/** Does the title name a senior level at all (the `level` list alone)? */
export function namesSeniorLevel(title: string, f: CompiledTitleFilter): boolean {
  const t = title.replace(/\s+/g, " ").trim();
  return f.level.some((re) => re.test(t));
}
