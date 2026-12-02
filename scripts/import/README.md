# Content import (daily mode, track A)

Tools that move content snapshot files (`content/snapshots/<slug>/<date>.json`,
format in `content/snapshot.schema.json`) into the daily-mode tables, and put
them on the calendar. See `docs/daily-mode.md` for the bigger picture.

All commands run with `npm run content -- <command>` (or `npx tsx scripts/import/cli.ts <command>`).
Database commands use `DATABASE_URL`, a direct Postgres connection string.
**It defaults to the local stack** (`postgresql://postgres:postgres@127.0.0.1:54322/postgres`),
so nothing touches production unless you set it.

## Local stack

```sh
npx supabase start        # first run pulls the Docker images
npx supabase db reset     # migrations + supabase/seed.sql
```

The seed has three fake categories (`test-countries`, `test-colours`,
`test-numbers`) and puzzles #1–#3 for today, tomorrow and the day after, in New
York puzzle dates computed **when the seed runs**. Re-run `db reset` on a later
day to move them along.

`supabase/seed.sql` is generated from `fixtures/seed/*.json`:

```sh
npm run content:build-seed
```

## Commands

### import

```sh
npm run content:import -- content/snapshots/twitch-followers/2026-12-01.json [more.json…]
npm run content:import -- --check file.json          # validate only, no database
npm run content:import -- --replace file.json        # overwrite an unscheduled snapshot with the same category + asOf
```

Each file is imported in its own transaction: category (upserted by slug),
snapshot, items, every spelling (the title is a spelling too) and off-list
candidates. Everything is normalized with `normalizeTitle` from
`supabase/functions/_shared/matcher.ts`.

A file is rejected (nothing written) when:
- it fails the JSON Schema;
- ranks are not competition ranks (1, 2, 2, 4…);
- one normalized spelling belongs to two items;
- a candidate normalizes to an item's title or alias;
- a `review.fuzzyCollisions` entry names something that is neither an item nor a candidate;
- there is no `anchorClue` and the last item has no `metricValue` to build one from;
- fewer than 50 distinct candidates (see the legacy override below).

`fuzzy_ok` is set to false on every item named in `review.fuzzyCollisions`.
Status is `approved` when `review.approvedBy` is set, otherwise `draft`.

### schedule

```sh
npm run content:schedule -- --date 2026-12-05 --snapshot test-countries
npm run content:schedule -- --date 2026-12-06 --snapshot 12 --backup 9 --clue "#100 has 4.2M followers"
```

`--snapshot` / `--backup` take a snapshot id or a category slug (its newest
snapshot). Puzzle numbers and dates are both consecutive: the date must be the
day after the last scheduled puzzle (any date from today on, for the first
one). The snapshot's own anchor clue is copied to `daily_puzzles.anchor_clue`
unless `--clue` overrides it.

It refuses, unless overridden:
- a snapshot that is not `approved` (`--allow-draft`);
- a snapshot with fewer than 50 candidates (`--allow-few-candidates`);
- a placeholder clue starting with `TODO`, or no clue for a list with no number (`--clue`).

### renormalize

```sh
npm run content:renormalize -- --dry-run
npm run content:renormalize
```

Recomputes `item_aliases.normalized`, `candidates.normalized` and
`miss_log.normalized` with the current `normalizeTitle`. Run it after
`matcher.ts` changes. Spellings of one item that now collapse together are
deduplicated; spellings of two items (or a candidate and an item) that now
collide roll the whole run back and are listed.

### convert-legacy

```sh
SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npm run content:convert-legacy
npm run content:convert-legacy -- --out /tmp/legacy --table "grossing movies" --as-of 2026-12-01T00:00:00Z
```

Reads the 15 legacy per-category tables and writes one snapshot file per table
to `content/snapshots/<slug>/<date>.json` (`--out` to change). Never commit
the key; pass it in the environment.

Legacy lists have no numbers and no off-list candidates, so the files are
marked for a human:
- `metricFormat: 'none'`, `anchorClue: "TODO: write a clue"`, a `sourceNote` saying what is missing;
- rows ranked past 100, if any, become candidates; that is the only candidate source;
- `review.approvedBy: null`, so they import as `draft`.

They import only with the clearly named override:

```sh
npm run content:import -- --legacy-allow-few-candidates content/snapshots/highest-grossing-movies/2026-12-01.json
```

which skips the 50-candidate minimum and records `legacyFewCandidates: true` in
`review_notes`. `schedule` still refuses them until a human writes the clue, adds
candidates, and approves the file (or passes every override explicitly).

The converter runs the importer's checks on each file and prints `FIX` with
the reasons for any it could not make importable (for example an alias shared
by two entries). It writes the file anyway so it can be fixed by hand.

To try it locally, load the fixture tables and point it at the local API:

```sh
docker exec -i supabase_db_on-the-dot psql -U postgres < scripts/import/fixtures/legacy-tables.sql
eval "$(npx supabase status -o env)"
SUPABASE_URL=$API_URL SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY \
  npm run content:convert-legacy -- --out /tmp/legacy --table "grossing movies" --table "most common words" --table "largest subreddits"
```

### check-rls

```sh
eval "$(npx supabase status -o env)"
SUPABASE_URL=$API_URL SUPABASE_ANON_KEY=$ANON_KEY SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY npm run content:check-rls
```

Confirms the anon key can neither read nor write any daily-mode table over
REST, and that the `anon` and `authenticated` roles see nothing in SQL. Exits 1
on a leak.

## Tests

```sh
npm test                       # vitest: validation rules, legacy conversion, matcher
npx tsc -p scripts/import      # typecheck
```
