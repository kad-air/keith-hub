# jobs-fixture

What `npm run check:jobs` reads. Nothing here is fetched at build time.

- `expected.json` — the ten roles checked by hand on 2026-12-08 (the watchlist
  Sheet's "Matches today" tab): posted range, fit against ~$400K total comp,
  remote-eligible. This is the second source the gate is anchored on. Never
  regenerate it from the collectors' output.
- `http.json` — real responses from the boards those roles were on, recorded
  the same day and trimmed (a handful of postings per board, descriptions cut),
  keyed `METHOD url[ body]`. Also one real Workday search + detail (Illumina),
  an Oracle board (Myriad), a Teamtailor feed (Automata), and Workable's real
  answers for a wrong slug and for somebody else's account.

The postings will close; the snapshot stays valid as a record of what those
boards answered and what the right reading of it was.
