# Your recordings

Drop real recordings of yourself here to see what Scale Hero's detector hears.

1. Record on the phone (Voice Memos is fine) a foot or two from the guitar,
   the way you'd play the game. Convert to WAV (any sample rate, 16/24-bit or
   float, mono or stereo). On a Mac: `afconvert -f WAVE -d LEI16 in.m4a out.wav`.
2. Optionally add a sidecar `out.json` with what you played, in order:
   `{ "notes": ["A2", "C3", "D3", "E3", "G3"] }`, or with times in seconds:
   `{ "notes": [{ "note": "A2", "t": 1.02 }, …] }`.
3. Run `npm run scale-hero:report` (or pass a file:
   `npm run scale-hero:report -- path/to/file.wav`).

The report lists every note event the detector found (time, note, cents,
confidence) and, with a sidecar, which expected notes it heard, missed, or
heard as something else. Recordings stay on your machine: `*.wav` here is
gitignored.
