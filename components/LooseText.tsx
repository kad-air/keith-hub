"use client";
// Text that comes loose when the blog is overdue (lib/overdue.ts). Normally it renders the string
// untouched. Once the wobble is on (and motion is allowed) every character becomes its own
// inline-block `.wob-ch` that OverdueWobble moves on a spring; words stay unbreakable and every
// space and newline is kept exactly, so the text wraps where it always did. The plain string is
// kept in a visually hidden copy, so screen readers and the accessible name never see the pieces.
import { memo, useMemo } from "react";
import { useOverdue } from "@/lib/overdueStore";

type Segmenter = { segment(s: string): Iterable<{ segment: string }> };

function graphemes(word: string): string[] {
  // Intl.Segmenter keeps emoji (ZWJ sequences, flags, skin tones) in one piece — splitting those
  // by code point would print the parts.
  const S = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => Segmenter }).Segmenter;
  return S ? Array.from(new S(undefined, { granularity: "grapheme" }).segment(word), (g) => g.segment) : Array.from(word);
}

const LooseText = memo(function LooseText({ text }: { text: string | null | undefined }) {
  const { intensity, motion } = useOverdue();
  const on = motion && intensity > 0;
  const pieces = useMemo(() => {
    if (!on || !text) return null;
    return text.split(/(\s+)/).map((part, i) => {
      if (!part) return null;
      if (/^\s+$/.test(part)) return part;
      return (
        <span key={i} className="wob-word">
          {graphemes(part).map((g, j) => (
            <span key={j} className="wob-ch">
              {g}
            </span>
          ))}
        </span>
      );
    });
  }, [on, text]);
  if (!pieces) return <>{text}</>;
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{pieces}</span>
    </>
  );
});

export default LooseText;
