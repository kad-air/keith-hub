import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LevelClient } from "@/components/scale-hero/LevelClient";
import { LEVELS, levelById } from "@/lib/scale-hero/levels";

export function generateStaticParams() {
  return LEVELS.map((l) => ({ id: String(l.id) }));
}

export function generateMetadata({ params }: { params: { id: string } }): Metadata {
  const l = levelById(Number(params.id));
  return { title: l ? `Level ${l.id}: ${l.title} — Scale Hero — hub` : "Scale Hero — hub" };
}

export default function LevelPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  if (!levelById(id)) notFound();
  return <LevelClient id={id} />;
}
