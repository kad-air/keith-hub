// Scale Hero's in-page tabs: the tab row (ScaleHeroNav), the 1..n number
// keys, and the help overlay's rows (lib/shortcuts.ts) all read this list.
export const SCALE_HERO_TABS = [
  { href: "/practice/scale-hero", label: "Levels" },
  { href: "/practice/scale-hero/endless", label: "Endless" },
  { href: "/practice/scale-hero/free", label: "Free play" },
  { href: "/practice/scale-hero/jam", label: "Jam" },
  { href: "/practice/scale-hero/progress", label: "Progress" },
  { href: "/practice/scale-hero/tuner", label: "Tuner" },
  { href: "/practice/scale-hero/calibrate", label: "Calibrate" },
  { href: "/practice/scale-hero/notes", label: "Note log" },
] as const;
