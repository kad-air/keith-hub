// The progression library, lifted from Keith's Triad trainer
// (docs/reference/triad-trainer.html, the `LIB` constant) so Scale Hero's
// backing tracks and a future in-hub Triad trainer read ONE list.
//
// Shape: genre → items of { n: name, p: Roman numerals, e: examples, k: the
// suggested key }. Numerals are parsed by `./roman.ts`. `id` is
// "<genre>|<index>", the same id the trainer stores in localStorage, so a
// saved choice in either tool names the same progression.
//
// Pure data, no imports: build checks run it with plain node.

export type ProgressionItem = {
  /** Display name. */
  n: string;
  /** Roman numerals, space separated, one per bar/chord. */
  p: string;
  /** Example songs or a note. */
  e: string;
  /** Suggested key (tonic name, flats as "b"). */
  k: string;
};

export type ProgressionGenre = { g: string; items: ProgressionItem[] };

export type Progression = ProgressionItem & { id: string; g: string };

export const PROGRESSION_LIB: ProgressionGenre[] = [
  { g: "Pop", items: [
    { n: "Axis of pop", p: "I V vi IV", e: "Let It Be, Don't Stop Believin', With or Without You", k: "C" },
    { n: "Minor-start loop", p: "vi IV I V", e: "Save Tonight, Zombie", k: "G" },
    { n: "50s doo-wop", p: "I vi IV V", e: "Stand By Me, Earth Angel, Every Breath You Take", k: "A" },
    { n: "Pop-punk rotation", p: "IV I V vi", e: "The axis loop started on IV", k: "D" },
    { n: "Royal road", p: "IV V iii vi", e: "J-pop and anime staple", k: "C" },
    { n: "Pachelbel", p: "I V vi iii IV I IV V", e: "Canon in D, Graduation, Basket Case verse (close)", k: "D" },
    { n: "Four-chord climb", p: "I iii IV V", e: "Step-wise lift into the dominant", k: "G" },
    { n: "Deceptive turn", p: "I IV V vi", e: "V lands on vi instead of home", k: "C" },
    { n: "Creep", p: "I III IV iv", e: "Creep", k: "G" },
    { n: "Minor plagal", p: "I IV iv I", e: "The bittersweet minor iv", k: "C" },
    { n: "Wonderwall", p: "vi I V II", e: "Wonderwall (sus colors removed)", k: "G" },
  ] },
  { g: "Rock", items: [
    { n: "Three-chord rock", p: "I IV V IV", e: "Louie Louie, Wild Thing, Twist and Shout, La Bamba", k: "A" },
    { n: "Bad Moon", p: "I V IV I", e: "Bad Moon Rising", k: "D" },
    { n: "Mixolydian vamp", p: "I bVII IV I", e: "Sweet Child O' Mine verse, Hey Jude coda", k: "D" },
    { n: "Garage stomp", p: "I bVII IV", e: "Gloria", k: "E" },
    { n: "Watchtower", p: "i bVII bVI bVII", e: "All Along the Watchtower", k: "A" },
    { n: "Aeolian descent", p: "i bVII bVI", e: "Stairway to Heaven outro", k: "A" },
    { n: "Eight Days", p: "I II IV I", e: "Eight Days a Week", k: "D" },
    { n: "Mario cadence", p: "bVI bVII I", e: "Arena-rock and video-game victory endings", k: "C" },
    { n: "Epic minor loop", p: "i bVI bIII bVII", e: "Zombie and many big choruses", k: "E" },
    { n: "Power-pop push", p: "I bIII IV I", e: "Borrowed bIII before IV", k: "A" },
  ] },
  { g: "Heartland & country", items: [
    { n: "Free Fallin'", p: "I IV I V", e: "Free Fallin' (minus the sus moves)", k: "F" },
    { n: "Learning to Fly", p: "IV I vi V", e: "Learning to Fly", k: "C" },
    { n: "Classic country", p: "I IV I V I", e: "Two-step bread and butter", k: "G" },
    { n: "Ragtime circle", p: "I VI II V", e: "Alice's Restaurant, Salty Dog", k: "C" },
    { n: "Secondary dominant", p: "I II V I", e: "The V-of-V pull", k: "G" },
    { n: "Bluegrass verse", p: "I IV I V I IV V I", e: "Fiddle-tune form", k: "G" },
    { n: "Folk ballad", p: "I iii IV I", e: "Gentle lift and back", k: "D" },
    { n: "Heartland lift", p: "I V vi IV I V IV IV", e: "Long anthem verse", k: "E" },
  ] },
  { g: "Blues", items: [
    { n: "12-bar blues", p: "I I I I IV IV I I V IV I V", e: "The standard form", k: "A" },
    { n: "Quick-change 12-bar", p: "I IV I I IV IV I I V IV I V", e: "IV in bar 2", k: "E" },
    { n: "Minor blues", p: "i i i i iv iv i i bVI V i V", e: "The Thrill Is Gone feel", k: "B" },
    { n: "8-bar blues", p: "I V IV IV I V I V", e: "Key to the Highway", k: "E" },
    { n: "Blues turnaround", p: "I IV I V", e: "Last four bars, looped", k: "A" },
  ] },
  { g: "Jazz (as triads)", items: [
    { n: "ii V I", p: "ii V I", e: "The core move", k: "C" },
    { n: "Rhythm changes A", p: "I vi ii V", e: "I Got Rhythm A-section", k: "Bb" },
    { n: "Rhythm changes bridge", p: "III VI II V", e: "I Got Rhythm bridge", k: "Bb" },
    { n: "Long turnaround", p: "iii vi ii V I", e: "Back home through the circle", k: "F" },
    { n: "Minor ii V i", p: "ii° V i", e: "Minor-key cadence", k: "A" },
    { n: "Autumn Leaves", p: "iv bVII bIII bVI ii° V i", e: "Autumn Leaves (minor-key numbering)", k: "E" },
    { n: "Backdoor", p: "iv bVII I", e: "Sneaking home from bVII", k: "C" },
    { n: "Diatonic circle", p: "I IV vii° iii vi ii V I", e: "Every chord in the key, by fourths", k: "C" },
  ] },
  { g: "Soul, R&B & gospel", items: [
    { n: "Just the Two of Us", p: "IV III vi v I", e: "Just the Two of Us", k: "Ab" },
    { n: "Ain't No Sunshine", p: "i v bVII i", e: "Ain't No Sunshine", k: "A" },
    { n: "Soul vamp", p: "I IV", e: "Two-chord groove", k: "E" },
    { n: "Gospel amen", p: "IV iv I", e: "Major to minor iv, home", k: "C" },
    { n: "Sweet soul climb", p: "I iii IV V", e: "Classic ballad bridge move", k: "Eb" },
    { n: "Motown turn", p: "I vi ii V", e: "Girl-group circle", k: "C" },
  ] },
  { g: "Minor, film & metal", items: [
    { n: "Andalusian cadence", p: "i bVII bVI V", e: "Hit the Road Jack, Runaway, Stray Cat Strut", k: "A" },
    { n: "Natural minor", p: "i iv v i", e: "Plain Aeolian cadence", k: "D" },
    { n: "Minor circle", p: "i iv bVII bIII", e: "Fourths through relative major", k: "A" },
    { n: "Harmonic minor drive", p: "i bVI iv V", e: "Dramatic minor push", k: "E" },
    { n: "Hero theme", p: "bVI bVII i", e: "Film-trailer climb", k: "D" },
    { n: "Phrygian stomp", p: "i bII i bII", e: "Metal and flamenco", k: "E" },
    { n: "La Folia", p: "i V i bVII bIII bVII i V", e: "The Baroque dance theme", k: "D" },
  ] },
  { g: "Punk & indie", items: [
    { n: "Ramones", p: "I IV V", e: "Three chords, all downstrokes", k: "A" },
    { n: "Indie loop", p: "I iii vi IV", e: "Wistful four-chord loop", k: "D" },
    { n: "Modal drone", p: "I bVII", e: "Two-chord jangle", k: "D" },
    { n: "Emo minor", p: "vi IV I V", e: "Same as minor-start loop, faster", k: "E" },
  ] },
  { g: "Reggae & Latin", items: [
    { n: "Oye Como Va", p: "i IV", e: "Oye Como Va", k: "A" },
    { n: "Skank loop", p: "I IV V IV", e: "One-drop groove", k: "G" },
    { n: "Minor skank", p: "i iv", e: "Roots minor groove", k: "A" },
    { n: "Guajira", p: "I IV V IV I", e: "Guantanamera feel", k: "G" },
  ] },
  { g: "Classical", items: [
    { n: "Authentic cadence", p: "I IV V I", e: "Hymn-book ending", k: "G" },
    { n: "Pachelbel", p: "I V vi iii IV I IV V", e: "Canon in D", k: "D" },
    { n: "Deceptive cadence", p: "I IV V vi", e: "The \"not yet\" ending", k: "F" },
  ] },
];

/** Every progression, flattened, with the trainer's `<genre>|<index>` id. */
export const ALL_PROGRESSIONS: Progression[] = PROGRESSION_LIB.flatMap((g) =>
  g.items.map((it, i) => ({ ...it, g: g.g, id: `${g.g}|${i}` })),
);

export function findProgression(id: string): Progression | undefined {
  return ALL_PROGRESSIONS.find((p) => p.id === id);
}
