# Scale Hero — design note

A mic-scored guitar scale game inside the Practice area (`/practice/scale-hero`,
`g e`). It listens to a real guitar through the phone's microphone, scores
scale runs against a scrolling tab highway, ramps from five notes at 50 bpm up
to sequences, positions, keys and modes, and at the top rates a free solo over
a backing track. Built from Keith's brief (Guitar toys project, 2026-12-12),
one PR per phase.

This note is kept current with each phase. **Status** at the bottom says what
has shipped.

## Where it sits

- **Section:** `SCALE_HERO_SECTION` in `lib/sections.ts`, group **Guitar**,
  listed before Practice because `/practice/scale-hero` is under `/practice`
  and `getCurrentSection` returns the first match (the Discworld/Books rule).
  Also a tile on the Practice landing page.
- **Reused, not duplicated:** scale interval tables (`SCALES`) and the
  open-string pitch classes come from `lib/practice/theory.ts`; the small
  position diagram is `components/fretboard/Fretboard.tsx`. The progression
  library and the Roman-numeral parser are lifted out of the Triad trainer
  into `lib/music/progressions.ts` and `lib/music/roman.ts` (shared; the
  trainer itself is kept for reference at `docs/reference/triad-trainer.html`).
- **Pure modules** live in `lib/scale-hero/` and import each other with
  explicit `.ts` specifiers, the hoops/books convention, so the build checks
  (`scripts/check-scale-hero-*.ts`, run by `prebuild`) drive the real code with
  plain node.

## Audio pipeline (client only; no audio ever leaves the phone)

```
mic ─getUserMedia─▶ AudioContext ─▶ capture worklet ──MessagePort──▶ pitch worker
                    (started on a tap)  (public/scale-hero/         (lib/scale-hero/pitch.worker.ts:
                                         capture-worklet.js:         MPM detector + note-event tracker)
                                         copies samples, stamps              │
                                         each block with its frame)          ▼
                                                                      main thread (UI, judge)
```

- `getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})`.
  The context is created and resumed inside the tap handler (iOS). A denied
  permission shows how to turn it back on in iOS Settings.
- **Why a worker and not the worklet itself:** the worklet has to be a plain
  file Next.js does not bundle, while a `new Worker(new URL(…))` is bundled
  from TypeScript. So the worklet stays tiny (copy samples, stamp the frame
  index) and hands them over a `MessageChannel` straight to the worker, where
  the same `lib/scale-hero/pitch.ts` the build check tests runs off the main
  thread. Rendering jank can delay a result but never moves its timestamp.
- **Clock:** every sample block carries `currentFrame`, so every pitch frame
  and note event is stamped in `AudioContext.currentTime` seconds. The game
  clock is the same clock; nothing reads `Date` for timing.
- **Detector** (`lib/scale-hero/pitch.ts`): McLeod Pitch Method (normalised
  square difference via FFT autocorrelation, key-maximum picking at 0.93 × the
  highest peak, parabolic interpolation). 0.9 read a bright synthetic string
  with a dominant 3rd harmonic a fifth sharp. A sound whose true period is
  shorter than the highest guitar note (the game's own click) is rejected
  outright rather than reported as one of its multiples. 2048-sample window (≈43 ms at
  48 kHz, 3.5 periods of low E2 at 82 Hz), hop 256. Range 70–1400 Hz
  (E2 to past E6). Each frame gives `{time, freq, clarity, rms}`; a frame is
  voiced when clarity ≥ 0.8 and the level is a margin above the calibrated
  noise floor. Hand-rolled rather than `pitchy` so the worker and the build
  check share one dependency-free file.
- **Note events** (`lib/scale-hero/noteEvents.ts`, in the worker): a note
  starts at an ENERGY onset (the 1024-sample level, or the level of the
  signal's first difference, rises 7 dB / 6 dB over the quietest of the last
  60 ms; the high-frequency one catches a pluck over a loud ringing string) or
  at a PITCH onset (a different pitch holds while a note sounds: a hammer-on,
  a slide). It is emitted once its pitch has held ~45 ms within 0.4 semitone
  and within 0.35 of a real note, so an event arrives ~65 ms after the pluck
  but carries the pluck's own time: `{midi, cents, onsetTime, detectedAt,
  confidence, source}`. Things each rule is there for, all found on synthetic
  runs with strings left ringing, the way a scale is played:
  - the onset is EDGE-triggered (the rise must fall back before another can
    fire), or one pluck re-fires every 50 ms and the onset lands ~50 ms late;
  - frames whose window still mostly holds the old note are skipped
    (`acceptFrom`), so the new note's pitch isn't a blend;
  - two strings ringing a tone apart read as a steady pitch between them,
    which is why "near a real note" is required;
  - a blend can lock onto the strings' common period, an octave or two below
    the new note (E4 over a ringing A4 reads A2); a jump of more than an
    octave from the last note is folded to within a fifth of it;
  - a pitch onset to the pitch CLASS of a note plucked in the last 1.5 s is
    that string still ringing as the newer note fades, not a new note.
  Stated limit: sixteenths at 120 bpm over ringing strings are ~95% right;
  sixteenths at 150 and up are out of reach of a 43 ms window when every
  string rings. Muting as you go (as a player does at speed) helps.
- **Calibration**, stored in settings: noise floor (Tuner: 3 s of silence,
  90th percentile of frame level), input latency (Calibrate: four count-in
  clicks then pluck on eight; the median click-to-onset gap, `latencyFromPlayAlong`,
  matched within −150..+400 ms, at least five matches), and a tuning check
  showing cents per string. The latency covers everything between the click
  being scheduled and the pluck being stamped (output, ears, hands, input,
  detector), which is exactly what the game subtracts, because the player
  plays to the same clicks there.
- **Bleed:** a headphones hint on first play; the click is a short 2.9/3.4 kHz
  blip (`components/scale-hero/clicks.ts`), above the detector's ceiling, and
  the tracker never emits a note without a voiced pitch, so a click alone is
  never a note (pinned); optional suppression drops detected
  notes whose pitch class matches something the app itself is sounding in that
  frame (backing tiers only).

## Game model

- **Pattern → chart** (`lib/scale-hero/patterns.ts`): `shape(key, scale,
  loFret, hiFret)` is every scale note in the fret window, strings 6 → 1,
  ascending, each pitch once (the lower string keeps a pitch that is on two),
  so every key and mode reuses one generator; A minor pentatonic 5–8 is box 1
  exactly (pinned). `buildChart` plays it `up / down / updown / downup`,
  straight or in threes / fours / thirds, at 1–4 notes a beat (`beat` counts
  from the first note); `chartBeats` rounds up to whole bars.
- **Timeline** (`lib/scale-hero/timeline.ts`): a one-bar count-in, then the
  chart; clicks on every beat to the end of the last bar, accented on 1.
- **Repeat** (levels and free play, a checkbox by Play, per device): one
  GameRun with the chart laid out pass after pass on one timeline (count-in
  once, the click never stops, up to 100 passes), a Judge per pass, a heard
  note routed to the pass whose notes it is nearest. Each finished pass is
  reported and saved like a run; Stop shows the best pass. Asked for by Keith
  2026-12-14 ("keep going and just keep my highest score").
- **Judge** (`lib/scale-hero/judge.ts`): each chart note has an absolute
  time. A heard note (onset minus the calibrated latency) hits the NEAREST
  un-judged chart note of the right pitch inside the OK window (so a repeated
  pitch goes to the right one). Windows from the OK width: Perfect 30 %, Good
  60 % (`windowsFor`). Pitch-class only early, exact octave later; in exact
  mode an overtone read as the note (+12, +19, +24) still hits it, an octave
  down doesn't. A heard note that hits nothing is an extra: −5 points, combo
  kept (the miss that follows breaks it). Not extras (2026-12-14, Keith on a
  driven amp found them unforgiving): a note hit in the last 0.7 s ringing on
  or its overtones, any onset within 90 ms of a hit, and an unmatched pitch
  with clarity under 0.8. Points 100/70/40 × multiplier (+1 every 8 in a row, up to 4×; the
  hit that completes eight is the first at 2×). Results: grade-weighted
  accuracy (1 / .75 / .5 / 0), stars at 70 / 85 / 95 %, mean signed offset
  ("a little late, 40 ms"), and the three worst positions (misses count double
  an OK).
- **Run** (`components/scale-hero/game/engine.ts`): schedules the clicks
  ~150 ms ahead on the audio clock, feeds the mic's note events to the judge,
  closes windows 150 ms late (a verdict can't arrive before the tracker is
  sure), and ends after the last bar. The highway draws at the HEARD time
  (`currentTime − outputLatency`), so a gem crosses the line as its click
  sounds. **Demo** mode plays the chart on a Karplus-Strong pluck
  (`game/synth.ts`) and judges each note as its gem arrives; no mic.
- **Levels** (`lib/scale-hero/levels.ts`): 36 levels in five sections
  (`CHAPTERS`): Box 1 in A, Box 1 in every key, All five boxes, More scales,
  Improvise. Each level is a shape + order + tempo + OK window + octave rule;
  windows only tighten through the first section (pinned). 🔴 A level's `id`
  is stable (saved runs and progress point at it) and its NUMBER on screen is
  its position (`levelNumber`): levels 14–36 were added 2026-12-12 between
  the original 13, so ids and numbers differ. Level 1 is always open; a level
  opens once the one before it in the ladder has a star, and a level that
  already has a star stays open (so inserting levels never locks earned
  ones). A locked level can still be played for practice.
- **Boxes** (`lib/scale-hero/boxes.ts`): the five two-notes-a-string
  pentatonic boxes, built from the scale (box N starts on the scale's Nth note
  on the low E). A box is stored as a fret window, because `shape()` over
  that window is exactly the box: the check proves it for every key, both
  pentatonics and every placement, plus that neighbouring boxes interlock and
  the five tile frets 1–12. Blues uses the minor boxes. Free play's position
  list is the boxes for these scales.
- **Endless** (`boxes.ts` rules, page `/endless`): round after round in a
  random key, scale and box from the player's choices (never the same round
  twice running, a new key whenever possible, the placement nearest the hand),
  2.5 s to read it and move, then the count-in. A clean round (the speed
  ladder's rule) can add 2 bpm; it runs until Stop. Played rounds are saved as
  free-play runs (pattern marked `endless`); options and the best clean
  streak live in localStorage. "Watch 2 rounds" is a demo.
- **Speed ladder** (`lib/scale-hero/speed.ts`, page `/speed?…`): loops one
  pattern, +4 bpm (2–10) after each clean pass (≥ 90 % accuracy and at most
  one miss), ends after two failed passes in a row; the session (every pass)
  is saved and the best clean bpm per pattern key is kept with its history.
  Offered from levels marked for it once they have a star, and from Free play.
- **Free play** (`lib/scale-hero/patternParams.ts`, page `/free`): key,
  scale, position (from the scale's own boxes), direction, sequence,
  subdivision, window and tempo, all in the URL; saved as `kind: free`.
- **Pattern key**: `patternKey` names a pattern by shape + order + sequence +
  subdivision, without tempo, so a level and the same pattern in Free play
  share one speed best.
- **Backing** (`lib/scale-hero/backing.ts` is the schedule, pure;
  `game/backingPlayer.ts` synthesises it): a one-bar count-in, the click on
  every beat, a bass (root on 1, fifth on 3, C2–B2), and the chords as a
  sawtooth pad or a Karplus-Strong strum on every beat, voiced E3–E4. Each
  part on its own gain: volume, mute bass / chords / click (the count-in
  always clicks). Progressions come from the shared library
  (`lib/music/progressions.ts`, the Triad trainer's list) or typed numerals.
- **Bleed filter** (optional, off by default): a heard note whose onset lands
  −30…+150 ms from a backing attack of the same note or an octave is dropped as
  the speaker. Sustained pads make no onset, so only attacks matter. The cost,
  stated in the UI: a player landing on that exact note on the beat loses it.
- **Improvisation** (`lib/scale-hero/improv.ts`, pure, run on the phone AND on
  the server, which re-scores the saved note log). A note log is { onset, how
  long it sounded, note } on the progression's clock (`NoteLog` closes a note
  at its end event or the next onset).
  - Tier 11, stay in key: share of SOUNDING TIME on notes of the key (major or
    natural minor, minor only when the progression starts on i, plus the
    box's own scale, e.g. the blues scale's flat five). Under 12 notes the
    score is scaled down.
  - Tier 12, target the changes: the note sounding on beats 1 and 3 (struck up
    to a beat before and still ringing, or up to 150 ms after); the first beat
    of a new chord counts double. Chord tone 1, other key note 0.35, outside
    0. Play on under half the strong beats and the score is scaled down.
  - Levels 11 (Am G F G, A minor pentatonic box 1, 80 bpm × 16 bars) and 12
    (Am F C G two bars each, C major frets 5–8, 70 bpm × 24 bars). The
    timeline colours every note chord tone / key / outside.
  - **Jam** (`lib/scale-hero/jamParams.ts`, page `/jam`): any library
    progression or typed numerals, key, tempo, bars a chord, times round,
    tier, box (pentatonic / full / blues) and position, all in the URL.
- **Solo rating, tier 13** (`scoreSolo` in `improv.ts`): six parts, each
  0–100 with a sentence of the numbers behind it, total = weighted mean
  (in key .2, fits the chords .25, phrasing .15, range and motion .15,
  rhythm .15, ending .1), scaled down under 16 notes.
  - In key: share of sounding time on key notes.
  - Fits the chords: each note against the chord under it, by duration; on
    beats 1 and 3 it counts double and a non-chord note earns less (key note
    .4 there, .85 between beats; outside 0 / .2).
  - Phrasing: phrases split at a silence of a beat (≥ 0.5 s); full marks for
    20–60 % rest and 3–12 notes a phrase.
  - Range and motion: 4 → 12 semitones of range; mostly steps (≥ 45 %), some
    leaps (5–35 %), few repeated notes (≤ 40 %).
  - Rhythm: onsets on an eighth or triplet grid (±8 % of a beat, ≥ 50 ms),
    and at least three note lengths in use.
  - Ending: the last note on the key's home note or the last chord's root
    (full), another chord tone (.8), a key note (.4), let ring for a beat.
  - Level 13: 12-bar blues in A, 90 bpm, twice round, A blues box 1. Jam
    offers "Rate my solo" on any progression.
- **AI coach** (`lib/scale-hero/coach.ts`, `POST /api/scale-hero/coach`): the
  progression, key, tempo, the note log as text (≤ 400 notes, each with its
  bar, beat, length and how it sits on the chord) and the recomputed scores
  go to Claude (`claude-opus-5-5`, effort low); ≤ 150 words back, one thing
  that went well and two to try. Never audio. Offered after a played (not
  demo) improvised run. 3 a minute and 20 an hour per device, 30 a day in kv
  (`SCALE_HERO_COACH_DAILY_CAP`); 503 with a reason without
  `ANTHROPIC_API_KEY`.

## Rendering

Canvas highway (`game/Highway.tsx`), six lanes, high e on top like tab (or
inverted, from settings), fret-number gems moving right to left into a hit
line, ~6 beats visible (1.8–4 s), drawn every animation frame from the run's
clock, colours from the theme's CSS variables. Beat lines, heavier on the
bar. Gems burst at the line on a hit (colour by grade; a still ring under
reduced motion) and grey out on a miss; the count-in number fills the lane
area. Score, combo, multiplier and the last verdict sit above it; the shared
Fretboard diagram below shows the shape with the next note lit.

On the phone: the highway's height follows the screen
(`clamp(11rem, 36vh, 26rem)`), so it stays readable on the narrow cover screen
and fills more of the square inner screen; the browser check asserts no page
scrolls sideways at 280, 375, 430, 884 (inner screen) and 1280 wide. While a
run or a jam is going the screen is held awake (`useWakeLock`, let go a few
seconds after it stops, re-taken on coming back into view). A miss gives a
short buzz where the phone supports it (`haptics.ts`; Safari on iPhone
doesn't, so it's silent there) and never under reduced motion. The first
time backing plays, a one-line hint suggests headphones, since a speaker
next to the mic is what the bleed filter exists for (`backingHintSeen`).

Offline: the service worker caches every Scale Hero page (`scale-hero-pages`,
network first, keyed without the query) and the section warms all of them
once a session, so the game opens with no signal. Free play and Jam re-read
their settings from the address on load, because a cached page was rendered
without them. Runs played offline wait in the outbox.

## Data (SQLite, `lib/db.ts`)

| table | what |
|---|---|
| `scale_levels` | level definitions, re-seeded from `levels.ts` (idempotent, on every ladder read) |
| `scale_progress` | per level: best stars, best accuracy, best score, plays, first starred, last played. "Unlocked" is derived (a star on the level before), never stored |
| `scale_runs` | every played run (demos aren't saved): kind, level, pattern, bpm, window, grade counts, extras, accuracy, stars, score, combo, mean offset, trouble spots, latency used, date. Unique `client_id` |
| `speed_bests` | per pattern key: label, pattern JSON, best clean bpm, when |
| `speed_passes` | every speed-ladder pass: session, pass number, bpm, accuracy, misses, clean (the history the progress chart draws) |
| `solo_runs` | improvised runs (tiers 11–13, levels and jams): spec, note log JSON, the server's score and breakdown, date. Unique `client_id` |
| `kv: scale_hero_settings` | latency offset, noise floor, tab orientation, instrument |

The schema lives in `lib/scale-hero/schema.ts` (executed by `lib/db.ts`); every
store function (`lib/scale-hero/store.ts`) takes the DB handle so the build
check drives the real ones on a throwaway database. 🔴 The server recomputes
accuracy and stars from the grade counts and refuses a level run whose counts
don't add up to that level's chart; it never trusts the client's own figures.
Routes: `GET /api/scale-hero/levels` (ladder + progress + 20 latest runs),
`POST /api/scale-hero/runs`, `GET/POST /api/scale-hero/speed`,
`POST /api/scale-hero/improv` (note log in, server score out),
`POST /api/scale-hero/coach`,
`GET /api/scale-hero/progress` (ladder, speed bests with history, activity
times for the streak, recent runs), `GET/PUT /api/scale-hero/settings`. The
streak is counted in the viewer's time zone (`streak.ts`).

Settings are also mirrored in localStorage so the game starts offline. A
finished run goes into a localStorage outbox first and leaves it on a 2xx
(`components/scale-hero/runs.ts`); a resend is a no-op on `client_id`. The
ladder is cached locally too.

## Testing

- `npm run check:scale-hero` (in `prebuild`): Karplus-Strong plucked-string
  fixtures synthesised in node (with an allpass fractional delay, so each
  note's true frequency is known exactly) across E2–E6, with detuning, noise
  and level changes; the detector must name every note and land within a few
  cents, find nothing in silence or noise, and (from phase 2) the note-event
  layer must recover each note's onset within tolerance.
- `scale-hero-fixture/recordings/`: drop real recordings (WAV) of yourself
  with a sidecar `.json` of the notes you played, then
  `npm run scale-hero:report` prints what the detector heard against it.
- `npm run scale-hero:fixtures -- --out <dir>` writes the synthetic fixtures
  as WAVs so you can listen to them. Nothing in the build plays audio.
- `npm run check:scale-hero:browser` (needs a running server, not in
  prebuild): Chrome's fake media device feeds a fixture WAV into
  getUserMedia, so the real tap → worklet → worker → React path runs; output
  is muted. The tuner must read every open string's detuning within 2 cents.
  🔴 The first visit installs the service worker, which reloads the page once;
  tap Start after that or the reload kills the mic.

## Open questions / things not certain

- iPhone mic below ~100 Hz: MPM keys on the period, not the fundamental's
  energy, so a weak low E should still read, but this needs the phone test.
- iOS Safari routes the mic through voice processing unless the constraints
  are honoured; Safari ignores some of them. If readings are noisy on the
  phone, that is the first suspect.
- The latency calibration measures the whole round trip in one number,
  including the player's reaction habit. If players rush or drag the clicks
  consistently, that bias is baked in (which is arguably right: it is scored
  against the same clicks).

## Status

- Phase 0: section entry, this note, shared progression library and parser.
- Phase 1: mic engine (worklet → worker), MPM detector, tuner page with cents
  readout, level meter, per-string tuning check and noise-floor calibration;
  settings in kv + localStorage; `check:scale-hero` (synthetic strings E2–E6:
  worst error under 3 cents) and the browser check.
- Phase 2: note-event tracker in the worker (onsets within ±5 ms on synthetic
  runs up to eighths at 160 bpm with strings ringing), latency calibration
  page, Note log page (live pitch roll + every event), `scale-hero:report`
  over real recordings in `scale-hero-fixture/recordings/`.
- Phase 3: shapes and charts, timeline, judge, the run engine (clicks,
  count-in, demo guitar), canvas highway, results panel; the Play tab plays
  A minor pentatonic box 1 at a chosen tempo. `check:scale-hero` adds shapes,
  sequences, judging, and an end-to-end synthetic player (80 ms late, jittered)
  scoring three stars; the browser check runs the demo to 100 % and a mic run
  to the results.
- Phase 4: levels 1–3 (first five notes up at 50 bpm with ±250 ms, the same
  down, the whole box up and down), the ladder on the Play tab, a page per
  level, saved runs and best-per-level progress with the unlock rule, a local
  outbox for runs. The check adds the ladder, the store on a throwaway
  database (server-side accuracy, idempotent resend, refusals); the browser
  check saves a played level-1 run and reads it back on the ladder.
- Phase 5: levels 4–10 (pulse with exact octave, eighths, G major two
  octaves, threes, box 2, open E minor, A blues), speed ladder with saved
  sessions and per-pattern bests, Free play, Progress (streak, 12-week
  calendar, levels map, speed-best charts, recent runs). The check adds the
  new levels, speed rules, URL round trips and the streak in Mountain time;
  the browser check reads the progress page and runs a free-play demo.
- Phase 6: backing tracks (click, bass, pad or strum, volume and mutes,
  one-bar count-in) from the shared progression library, the optional bleed
  filter, improvisation tiers 11 (stay in key) and 12 (target the changes) as
  levels, and Jam over any progression. The check adds the backing schedule,
  bleed, both tiers' scoring (duration weighting, late landings, coverage),
  a synthetic solo through the tracker, and the server-scored store; the
  browser check runs a jam demo to 100 % and saves a played jam.
- Phase 7: tier 13 solo rating (six parts with their numbers, level 13 and
  Jam's "Rate my solo"), the AI coach. The check adds the rating against
  built solos (a wall of notes, a drone, off-grid, a bad ending, all outside,
  silence), the coach's prompt and its daily allowance; the browser check
  rates a jam solo and finds the coach on a played run.
- Phase 8: polish. Screen held awake during play, a buzz on a miss (not
  under reduced motion), the one-time headphones hint, the highway sized to
  the screen, every page cached for offline play. The browser check adds a
  no-sideways-scroll sweep over 11 pages at five screen sizes.
- Pentatonic track (after Keith asked for more beginner and intermediate
  minor pentatonic, 2026-12-12): 23 new levels (36 in five sections), the five
  boxes in every key, Endless mode, box names in Free play. The check adds
  the boxes against the textbook shapes and each other, the ladder's sections
  and unlock rule, and Endless's picking rules; the browser check runs two
  Endless demo rounds and reads the new ladder.
