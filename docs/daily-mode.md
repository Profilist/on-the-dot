# Daily mode

On The Dot is becoming a daily game. Everyone plays the same category once a day,
with a 60-second countdown and five extra seconds on the first guess. This file
is the spec that the parallel build tracks work from.

Production serves the classic game by default. After deploying the daily Edge
Functions, applying the migrations and scheduling a puzzle, build with
`VITE_DAILY_API=live` to enable daily play. Development opens the daily game.

## Decisions

| Topic | Decision |
|---|---|
| Score | The sum of the ranks you hit, out of 394 (100+99+98+97). Unchanged: this is the moat. Crowd rarity is shown, never scored. |
| List size | Top 100, on the 10×10 board. |
| Cadence | One shared category a day, one play per player, puzzle number #1, #2… |
| Reset | 11:59 PM New York time (DST-aware), one global reset. The minute early is intentional. |
| Random play | The "new category" button is removed. |
| Timer | 65 seconds for the first guess and 60 for each later guess. The first ring holds full for five seconds while you read the category. A guess not sent in time is a ✕ (timeout). The clock is held on the server. A/B tested timed vs untimed. |
| Category reveal | The category appears when you play today's puzzle. The rules are available from Help. |
| Anchor clue | "#100 has 4.2M followers", behind a "Show hint" button. The server sends it only when asked (POST /hint) and records the use: results show the share of players who used it, and the share text marks the score with 💡. Handwritten for lists with no number. |
| Hits show their number | "#73 · 6.8M followers", to help players calibrate. |
| Answers | Never sent to the browser before the game ends. Guesses are checked by edge functions. |
| Matching | Strict. Aliases do the work, typos are allowed only in narrow cases (below). |
| Freshness | Each puzzle uses a snapshot fetched about an hour before release and frozen for the whole day. Results say "as of …". |
| Content | Candidates from anywhere (AI, Wikipedia, trackers); numbers from official APIs; we rank them. AI never decides the order. |

## Our words

The game has its own vocabulary, defined in `src/lib/terms.ts` and used the
same way on every screen and in the share text. Players repeat these in posts
and videos, so we keep them consistent and borrow nothing from other games.

| Term | Means | Where players see it |
|---|---|---|
| **Dot #142** | Today's puzzle | Heading, share text ("On the Dot #142"), "Next Dot in …" |
| **The dot** | #100, the target | Everywhere; the last dot on the board |
| **Dotted** | Hit exactly #100. "I dotted it." | Verdict toast, How To Play, 🎯 in the share board |
| **On the dot** | #90–99 (and a score of 360+) | Verdict, results, 🔴 in the share board |
| **Hot / Warm / Cold** | #75–89 / #50–74 / #25–49 | Verdicts, results title, How To Play scale |
| **Too famous** | #1–24: everyone knows it | Verdict, results title |
| **Off the board** | Not in the top 100: zero points | Verdict, results title |
| **Peek** / **No peek** | Show the #100 clue / a game without it | "Peek at #100" button, "No peek" on results, 👀 in the share text, "38% peeked" |
| **Rare dot** | A hit 5% or fewer of today's players found | Toast after the guess |
| **Perfect 394** | #100 + #99 + #98 + #97 | Results title |

The pitch, word for word: *Name the least famous thing that still makes the top 100.*
The risk, word for word: *Go obscure, but stay on the board.*

## Results: your constellation and badges

The results page is built around the board itself (`src/lib/constellation.ts`,
`Constellation.tsx`, `dotCard.ts`):

- **Your constellation.** The finished board with your hits joined in the order
  played by brush strokes: each lands, swells and thins to its tip like a sumi
  stroke, centre to centre. Four guesses make a shape no one else drew today; a
  miss leaves no star. On arrival the strokes are revealed along their own path.
- **Save image** renders the board and constellation on a 1080×1350 card (the
  share sheet on a phone, a PNG download on a desktop). **Share your Dot** is
  still the text.
- **Badges.** Coins earned for any score strictly above 200. The four most
  recent appear below the guesses, each with its score and unlock date. Players
  can expand the collection to see earlier badges. Each coin carries that day's
  constellation in thick, sharp brush strokes. A guess of #90 or better turns
  the strokes red. Flat colors pick out the face, rim, and edge. From 350 the
  coin is solid red, with a gold rim from 300, yellow from 250, and grey below.
  This device keeps each day's result in localStorage (`otd-dots`).
- The placing line says where you stood among today's players; the share of
  players who peeked is not shown.

## Sound

`src/lib/sfx.ts`, synthesised with Web Audio (no files). On by default, with a
toggle in the header remembered per device. On iPhone it stays "ambient": it obeys
the silent switch and mixes with music. Sound only repeats what the screen shows.

- **The board is an instrument:** each row is one note of G major pentatonic, low
  at #1–10, rising to #100's bell two octaves up. Closer sounds higher.
- A hit plays its note as the dot lands; on the dot adds a sparkle; **dotted**
  climbs the scale with the bottom row's bounce and rings the bell.
- Off the board, a repeat, or time's up: a soft muted "thup" with the shake.
- The hint's "Psst…", the category reveal, share copied: small, quiet cues.
- Results replay your four notes ("your Dot's tune") and a closing chord.
- Silent on purpose: typing, buttons, the score counter and the clock.
- Android also gets short vibrations (iOS Safari has no web vibration).
- Tune by ear on the dev-only sound board: `npm run dev`, then `/#sounds`.

## Architecture

```
pipeline/ (Python)  ──writes──▶  content/snapshots/<slug>/<date>.json
                                        │
                     scripts/import (TS, track A) ──▶ Supabase tables (RLS: service role only)
                                                              │
src/ (client) ──POST──▶ supabase/functions/{today,start,hint,guess,reveal} (Deno)
                                  └── imports supabase/functions/_shared/{contracts,matcher}.ts
```

The interfaces every track builds against:

- `supabase/migrations/20261201000000_daily_mode.sql`: tables, `puzzle_date_for()`, `puzzle_ends_at()`.
- `supabase/functions/_shared/contracts.ts`: API request/response types, game constants, content file types.
- `supabase/functions/_shared/matcher.ts`: `normalizeTitle()` and the `matchGuess()` signature.
- `content/snapshot.schema.json`: the content file format (twin of `ContentSnapshot`).

Changing any of these is a cross-track change: update this file and the
contract together, and say so in your summary.

## Matching rules

1. Exact match of `normalizeTitle(guess)` against an item's title or any alias.
2. Otherwise a typo is accepted only if **all** hold:
   - one edit in the whole guess (insert, delete, substitute, or swap two adjacent letters);
   - the edited word is at least 6 letters;
   - the first letter is right;
   - the edited word contains no digits;
   - the item has `fuzzyOk`;
   - exactly one item is within that one edit.
3. A guess that exactly matches an off-list candidate is a miss, never corrected into a list item.
4. No partial names: "taylor" matches Taylor Swift only if "Taylor" is an alias.

Known false positives of the old matcher that must fail: Toy Story 3 → Toy
Story 4, Iran → Iraq, Mason → Jason, Ava → Eva, she → the.

## Tracks

Each track works on its own branch in its own worktree. **Only touch the
files your track owns.** If you need a change elsewhere, note it in your
summary instead.

### A. Database and import
Owns: `supabase/config.jsonc`, `supabase/migrations/` (new files after the Step 0
one), `supabase/seed.sql`, `scripts/import/`.

- Set up the Supabase project files (`npx supabase init` if needed) and check that the Step 0 migration applies cleanly on a local Postgres (Docker is available). Fix bugs in it if you find any, and report them.
- An importer (`scripts/import/`, TypeScript run with Node or bun) that loads a `content/snapshots/**.json` file: validates it against the JSON Schema, normalizes titles, aliases and candidates with `normalizeTitle` from `_shared/matcher.ts`, sets `fuzzy_ok`, and inserts the category, snapshot, items, aliases and candidates in one transaction.
- A `renormalize` command that recomputes every `normalized` column (for when `normalizeTitle` changes).
- A schedule command that inserts a `daily_puzzles` row for a date and snapshot.
- A one-off converter from the 15 legacy per-category tables (`grossing movies`, `most streamed songs`, …; the list is in `src/hooks/useSupabase.ts`) into content snapshot JSON files. They have no metric values yet, so use `metricFormat: 'none'` with a placeholder `anchorClue` flagged for a human to write.
- A seed with a few days of puzzles so tracks C and D can run locally.

### B. Matcher
Owns: `supabase/functions/_shared/matcher.ts`, its tests, `src/utils/titleMatcher.ts`,
`scripts/test-title-matcher.js` (delete it), test runner config.

- Implement `matchGuess` with the rules above. `normalizeTitle` is yours to refine.
- Add vitest; tests import the real module. Cover every rule, the known false positives, accents ("Beyonce" ↔ "Beyoncé"), "&" ↔ "and", spaces vs hyphens ("Spider-Man" / "Spiderman" / "Spider Man"), non-Latin titles, and numbers.
- Make `src/utils/titleMatcher.ts` a thin wrapper over the new matcher and update `checkRank` in `src/hooks/useSupabase.ts` to use it (exact title/alias match first, strict typo second, and if a typo is close to several items, no match). That fixes the false positives in the **current** game straight away, before daily mode ships.
- Also export a helper the content pipeline and importer can use to find fuzzy collisions in a list.

### C. Edge functions
Owns: `supabase/functions/{today,start,hint,guess,reveal}/`, `supabase/functions/_shared/` files other than contracts and matcher.
Starts after A has a working local schema and seed.

- Implement the four endpoints exactly as typed in `contracts.ts`.
- The server holds the clock using `current_guess_started_at`. The first deadline includes `FIRST_GUESS_HEAD_START_SECONDS`; network grace applies after each deadline. Reloading mid-guess keeps the same deadline.
- One play per day (`sessions` unique key), variant by a stable hash of the anon id with a `TIMER_EXPERIMENT` env var, crowd tallies, miss log, anchor clue rendered from #100's metric when `anchor_clue` is null.
- Streak = consecutive puzzle numbers played.

### D. Client daily loop
Owns: `src/`. **Branch from `board-redesign`**, which has the current visual direction
(flat, inked puzzle style). Keep to logic and new components; don't restyle the board.

- Open the puzzle directly from the landing page. Reveal the category, put the anchor clue behind a hint button, and show a 60-second ring with a five-second hold on the first guess. Show timeout ✕ and hits with their rank. Omit autocomplete, resume after reload, lock results until `endsAt`, include the puzzle number in share text, and remove the "new category" button.
- Results name only what you found. The reveal endpoint sends your hits (with crowd share and metric) and the crowd stats, never the rest of the list: other players are still on today's puzzle, and the answers would spread. It also sends `foundByRank`, the share of players who hit each rank (numbers only), so hovering any dot on the finished board says "12% of players found this" without naming it.
- Results show `category.sourceNote` when present (e.g. "Data from Steam; not endorsed by Valve" with a link to Steam). Steam's API terms require it on any page showing Steam data.
- Build against a mock implementing `contracts.ts` until C lands; swap in the real API behind one module.

### E. Content pipeline
Owns: `pipeline/` (Python), `content/snapshots/`. Move `scripts/add_category.py`,
`scripts/prompt.txt` and `scripts/requirements.txt` here or retire them.

- Candidate gathering → number fetching (official APIs) → rank → validate → write a snapshot JSON that passes `content/snapshot.schema.json`.
- Validation: at least 100 ranked items with ranks 1–100, at least 50 off-list candidates, no alias shared by two items, `nearTies` and `fuzzyCollisions` filled in, sources listed.
- First adapters: one that needs no credentials (subreddits via Reddit's public about.json, or Steam) and Twitch followers (credentials come from env vars; never commit them).
- A scheduler that picks a category per date with family spacing, a 90-day repeat rule, easier lists early in the week, and a backup per day.

## Merge order

1. Step 0 (this file and the contracts) on the plan branch.
2. A, B and E in parallel from Step 0. B's client fix can ship on its own.
3. C from A + B. D in parallel against the mock.
4. D switches to C. Then the results screen and the A/B readout.
