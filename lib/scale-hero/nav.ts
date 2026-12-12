// Scale Hero's in-page tabs: the tab row (ScaleHeroNav), the 1..n number
// keys, and the help overlay's rows (lib/shortcuts.ts) all read this list.
export const SCALE_HERO_TABS = [
  { href: "/practice/scale-hero", label: "Play" },
  { href: "/practice/scale-hero/tuner", label: "Tuner" },
  { href: "/practice/scale-hero/calibrate", label: "Calibrate" },
  { href: "/practice/scale-hero/notes", label: "Note log" },
] as const;
