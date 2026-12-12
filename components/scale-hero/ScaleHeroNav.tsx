"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import SectionTabKeys from "@/components/SectionTabKeys";
import { SCALE_HERO_TABS } from "@/lib/scale-hero/nav";
import { useOfflineWarm } from "./useOfflineWarm";

export function ScaleHeroNav() {
  const path = usePathname() ?? "";
  useOfflineWarm();
  // The longest matching tab wins, so /tuner doesn't also light "Play".
  const active = [...SCALE_HERO_TABS]
    .filter((t) => path === t.href || path.startsWith(t.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <header className="mb-5">
      <SectionTabKeys hrefs={SCALE_HERO_TABS.map((t) => t.href)} />
      <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cat-practice">
        <Link href="/practice" className="hover:underline">Practice</Link> · Scale Hero
      </p>
      <nav className="mt-2 flex gap-1 overflow-x-auto [scrollbar-width:none]" aria-label="Scale Hero">
        {SCALE_HERO_TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active === t.href ? "page" : undefined}
            className={[
              "whitespace-nowrap rounded-sm border px-3 py-1.5 font-mono text-[0.7rem] uppercase tracking-kicker transition-colors",
              active === t.href
                ? "border-cat-practice bg-cat-practice/15 text-cream"
                : "border-rule/60 bg-ink-raised/30 text-cream-dim hover:border-cat-practice/60 hover:text-cream",
            ].join(" ")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
