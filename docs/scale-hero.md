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
  48 kHz, 3.5 periods of low E2 at 82 Hz), hop 256–512. Range 70–1400 Hz
  (E2 to past E6). Each frame gives `{time, freq, clarity, rms}`; a frame is
  voiced when clarity ≥ 0.8 and the level is a margin above the calibrated
  noise floor. Hand-rolled rather than `pitchy` so the worker and the build
  check share one dependency-free file.
- **Note events** (`lib/scale-hero/noteEvents.ts`): an onset is a jump in
  frame energy over the recent minimum (a pluck), or a voiced pitch change of
  more than half a semitone held for the stability window. A note is emitted
  once its pitch has been stable for ~45 ms: `{midi, cents, onsetTime,
  confidence}`. Octave errors: a frame an exact octave from the running
  median of the note so far is folded back before the median is taken.
- **Calibration**, stored in settings: noise floor (3 s of silence, 90th
  percentile of frame RMS), input latency (play along to 8 clicks; median
  detected-onset minus click time, subtracted from every event), and a tuning
  check showing cents per string.
- **Bleed:** a headphones hint on first play; the click is a short 2.6–3.2 kHz
  blip, above the guitar's fundamentals; optional suppression drops detected
  notes whose pitch class matches something the app itself is sounding in that
  frame (backing tiers only).

## Game model

- **Pattern → chart** (`lib/scale-hero/patterns.ts`): a pattern is
  `{scale, key, position, direction, sequence, subdivision, octaves}`; it
  resolves to fretted notes (`string`, `fret`, `midi`) and then to a chart of
  expected notes at beat times. Positions are computed from the scale's pitch
  classes inside a fret window, three notes per string for 7-note scales and
  two for pentatonics, so every key and mode reuses one generator.
- **Judge** (`lib/scale-hero/judge.ts`): each expected note has a time and a
  midi. Windows Perfect/Good/OK scale with the level's tolerance (±250 ms at
  level 1 down to ±60 ms). Pitch is pitch-class only early, exact octave later.
  Each detected note matches at most one expected note (closest in time among
  pitch matches); extra or wrong notes cost a small fixed amount. Score =
  base points × combo multiplier (1×, 2× from 8, 3× from 16, 4× from 32).
  Results: accuracy, 1–3 stars, mean signed timing ("rushing by ~40 ms"), and
  the worst fretboard spots.
- **Levels** (`lib/scale-hero/levels.ts`): the ladder from the brief, 1–13,
  seeded into `scale_levels` on boot (idempotent). Stars unlock the next level.
- **Speed ladder:** loop a pattern, +4 bpm (configurable) after each clean
  pass (≥ 90 % and no miss streak), ends after two failed passes; max clean
  bpm per pattern goes into `speed_bests` with its history.
- **Free play:** any scale, position, key, direction, sequence and tempo.
- **Improvisation** (`lib/scale-hero/improv.ts`): stay-in-key (duration
  weighted), target-the-changes (chord tones on beats 1 and 3 and just after a
  change) and the full solo breakdown — in key, fits the chords, phrasing,
  range and motion, rhythm, ending — each a 0–100 sub-score with the numbers
  that produced it. The solo replays as a timeline coloured chord-tone /
  scale-tone / outside against the chord chart.
- **AI coach:** `POST /api/scale-hero/coach` sends the note log (never audio)
  and the progression to Claude with the hub's existing key; rate-limited per
  minute and per day.
- **Backing** (`lib/scale-hero/backing.ts` schedules, the client synthesises):
  click, a simple bass and a pad per chord, one-bar count-in, volume and mute.

## Rendering

Canvas highway, six lanes, high e on top like tab, fret-number gems moving
right to left into a hit line, drawn every animation frame from
`AudioContext.currentTime`. Gems burst on a hit and grey out on a miss; the
combo counter sits by the hit line. The current position's Fretboard diagram
sits above. Big type for a music stand.

## Data (SQLite, `lib/db.ts`)

| table | what |
|---|---|
| `scale_levels` | level definitions, re-seeded from `levels.ts` on boot |
| `scale_progress` | per level: stars, best score, best accuracy, unlocked |
| `scale_runs` | every run: mode, pattern, bpm, accuracy, score, timing offset, date |
| `speed_bests` | every clean speed-ladder pass; the max per pattern is the best |
| `solo_runs` | note log JSON, score breakdown, progression, date |
| `kv: scale_hero_settings` | latency offset, noise floor, tab orientation, instrument |

Settings are also mirrored in localStorage so the game starts offline.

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
- The latency calibration measures mic + detector delay together; output
  latency of the click itself (`outputLatency`) is added when the browser
  reports it.

## Status

- Phase 0: section entry, this note, shared progression library and parser.
- Phase 1: mic engine (worklet → worker), MPM detector, tuner page with cents
  readout, level meter, per-string tuning check and noise-floor calibration;
  settings in kv + localStorage; `check:scale-hero` (synthetic strings E2–E6:
  worst error under 3 cents) and the browser check.
