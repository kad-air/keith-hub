import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Scale Hero — Practice — hub" };

// Phase 0 placeholder: the section exists so the nav entry lands somewhere.
// The game arrives phase by phase; see docs/scale-hero.md.
export default function ScaleHeroPage() {
  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <p className="font-mono text-[0.7rem] uppercase tracking-kicker text-cat-practice">
        Practice
      </p>
      <h1 className="mt-1 font-display text-2xl text-cream">Scale Hero</h1>
      <p className="mt-2 text-sm text-cream-dim">
        A scale game that listens to your guitar through the microphone and
        scores you. It is being built in phases, starting with the tuner.
      </p>
      <p className="mt-6 text-sm">
        <Link href="/practice" className="text-accent underline-offset-4 hover:underline">
          ← Practice
        </Link>
      </p>
    </article>
  );
}
