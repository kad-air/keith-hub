import type { Metadata } from "next";
import Link from "next/link";
import { ScaleHeroNav } from "@/components/scale-hero/ScaleHeroNav";

export const metadata: Metadata = { title: "Scale Hero — Practice — hub" };

export default function ScaleHeroPage() {
  return (
    <article className="mx-auto max-w-[720px] px-4 pb-24 pt-6 sm:px-6 lg:max-w-[960px]">
      <ScaleHeroNav />
      <h1 className="font-display text-2xl text-cream">Scale Hero</h1>
      <p className="mt-2 text-sm text-cream-dim">
        A scale game that listens to your guitar through the microphone and
        scores you. Start with the tuner: it checks the mic can hear you and
        measures how quiet your room is.
      </p>
      <Link
        href="/practice/scale-hero/tuner"
        className="mt-6 inline-block rounded-md bg-cat-practice px-6 py-4 font-display text-xl text-ink"
      >
        Open the tuner
      </Link>
    </article>
  );
}
