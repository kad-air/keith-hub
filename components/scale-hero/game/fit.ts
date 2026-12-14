// Sizing that keeps the highway and the fretboard on one screen, on a phone
// and on a big foldable screen in either orientation (Keith's Surface Duo
// showed the fretboard pushed below the fold at the old sizes).

/** The most the fretboard under the highway may take, as a CSS length. */
export const FRETBOARD_MAX_H = "22vh";

/**
 * When a run starts, scroll the game block to the top of the screen (under
 * the sticky masthead, via the block's scroll-margin) so the page header
 * doesn't take room from the highway and fretboard while playing.
 */
export function scrollGameIntoView(el: HTMLElement | null): void {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  // Already fully on screen with room to spare: leave the page alone.
  if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
}
