# Content pipeline

Builds the top-100 lists for daily mode (track E in `docs/daily-mode.md`).

```
candidates()  ──▶  fetch_metrics()  ──▶  rank (1, 2, 2, 4)  ──▶  validate  ──▶  content/snapshots/<slug>/<YYYY-MM-DD>.json
 seed file,         official APIs        top 100 = items,                         (format: content/snapshot.schema.json)
 charts, AI         only                 the rest = candidates
```

AI may suggest candidates (draft a seed file, propose aliases); it never
decides the order. The order comes only from the fetched numbers.

## Setup

Python 3.9 or newer (developed on the macOS system Python 3.9.6).

```sh
python3 -m venv pipeline/.venv
pipeline/.venv/bin/pip install -r pipeline/requirements-dev.txt
```

Run everything from the repo root:

```sh
PY=pipeline/.venv/bin/python
$PY -m pipeline list                          # categories, snapshot counts
$PY -m pipeline build steam-most-played       # fetch, rank, validate, write
$PY -m pipeline build steam-most-played --dry-run
$PY -m pipeline validate                      # every file in content/snapshots
$PY -m pipeline validate path/to/file.json
$PY -m pipeline schedule                      # write content/schedule.json
$PY -m pipeline seed steam-most-played        # add new chart games to the seed
$PY -m pytest pipeline/tests                  # tests, no network
```

`build` options: `--date` (file date; default is the UTC date of `asOf`),
`--as-of`, `--out`, `--force` (write despite validation errors),
`--record cassette.json` (save every response) and `--replay cassette.json`
(build offline from a recording). Cassettes never store request headers or
POST bodies, so tokens stay out of them.

## When to run

Numbers that move daily are fetched about an hour before the puzzle goes live
(the reset is 11:59 PM New York time) and frozen for the day. Building at
about 10:59 PM New York lands on the next UTC date, which is the puzzle date,
so the default file name is the date the snapshot will be played.

## Layout

| Path | What |
|---|---|
| `adapters/base.py` | `Adapter`, `CategoryMeta`, `Candidate`: the interface. |
| `adapters/steam.py` | `steam-most-played`: players online, Steam Web API. No credentials. |
| `adapters/twitch.py` | `twitch-followers`: Helix API. Credentials from env vars. |
| `adapters/__init__.py` | `ADAPTERS` registry. Add new categories here. |
| `builder.py` | Shared ranking, top-100 cut, aliases, review fields, writing. |
| `validate.py` | All checks; runs after every build and on its own. |
| `text.py` | `normalize_title` (mirror of the TS one) and the fuzzy-collision approximation. |
| `aliases.py` | Alias merging and the optional drafting hook. |
| `scheduler.py` | Date → snapshot plan. |
| `http.py`, `cassette.py` | Polite HTTP client; record/replay. |
| `seeds/` | Candidate pools, one JSON file per category. |
| `tests/` | pytest; fixtures under `tests/fixtures/`. |

## Adding a category

1. Write a seed file in `seeds/` with about 200 candidates (hand-written,
   scraped, or AI-drafted; order does not matter). Keep it to names that
   could plausibly be in a top 100: the list needs 100 ranked entries plus at
   least 50 off-list candidates.
2. Subclass `Adapter`: set `meta`, implement `candidates()` and
   `fetch_metrics(candidates) -> {key: number or None}`. Use the shared
   `PoliteHttp` client passed in, and an official API for the numbers.
3. Register it in `adapters/__init__.py`, build with `--record`, and commit the
   cassette under `tests/fixtures/` with a replay test.

## Validation

A snapshot is written only if it passes (unless `--force`):

- the JSON Schema, including `date-time` and `uri` formats;
- ranks start at 1, run to at most 100, and follow the numbers with
  competition ranking; ties at #100 keep every tied entry on the list;
- every off-list candidate is below the list; at least 50 of them;
- titles are distinct after normalizing, no alias is shared by two items or
  equals another item's title, and no candidate equals an item spelling;
- `review.nearTies` lists every adjacent pair in ranks 85–100 whose numbers
  differ by under 1%;
- `review.fuzzyCollisions` holds every pair the Python approximation finds.

The fuzzy check here is an approximation: one edit (insert, delete,
substitute, adjacent swap) inside one word of 6+ letters, no digits, same first
letter. The authoritative check is `findFuzzyCollisions` in
`supabase/functions/_shared/matcher.ts`; the importer re-checks every list
with it. Likewise `normalize_title` mirrors the TS `normalizeTitle` and the
importer re-normalizes with the real one.

`review.approvedBy` is always written as `null`: a person sets it after
reading the near ties and collisions.

## Aliases

Aliases start from the seed file. The builder drops an alias that repeats the
title, is shared by two items, equals another item's title, or equals an
off-list candidate, and logs each drop (`-v`). An optional drafting step can
propose more: pass an object with `draft(display_name, titles) -> {title:
[aliases]}` as `build_snapshot(..., drafter=...)`. Nothing calls an LLM today;
`NoAliasDrafter` is the default.

## Scheduler

`schedule` reads the latest snapshot of each category and plans
`--days` (default 60) from tomorrow's puzzle date:

- no two days in a row from the same family;
- no category repeats within 90 days;
- Monday–Wednesday pick difficulty ≤ 2 when one fits (a warning otherwise);
  later days lean harder;
- a backup per day, checked against the previous day. If a backup is used,
  re-plan the following days with `--start <date> --replan`;
- a warning when fewer than 30 days ahead are planned.

Existing days in `content/schedule.json` are kept, so re-running only fills
gaps. Entries with `refresh: true` are rebuilt on the day; `snapshot` is the
fallback file. Loading the plan into the database is track A's schedule
command.

## Categories

### steam-most-played (no credentials)

Candidates: `seeds/steam-most-played.json` plus Steam's two public charts
(top 100 by concurrent players, top 100 by daily peak). Numbers:
`ISteamUserStats/GetNumberOfCurrentPlayers`; for the few apps with no public
count there (Deadlock), the concurrent chart's figure. Names for new app ids
come from the store `appdetails` endpoint, which also tells software (Wallpaper
Engine, OBS, Blender…) apart from games; software is left out.

### twitch-followers (credentials)

```sh
export TWITCH_CLIENT_ID=...            # https://dev.twitch.tv/console/apps
export TWITCH_CLIENT_SECRET=...
export TWITCH_USER_REFRESH_TOKEN=...   # or TWITCH_USER_ACCESS_TOKEN
```

Helix's Get Channel Followers accepts only a **user** access token with the
`moderator:read:followers` scope (an app token from client credentials is
refused). Any account works: for channels it does not moderate, Twitch still
returns `total`. A refresh token suits scheduled runs; the client secret
exchanges it for a fresh access token. Without these variables the build stops
with a message naming what is missing. Never commit them.

## Terms of use

- **Steam Web API** (steamcommunity.com/dev/apiterms): 100,000 calls a day
  (a build makes about 200); requires Valve attribution and links on pages
  that show Steam data, and no implied endorsement. The snapshot's
  `sourceNote` says "Data from Steam; not endorsed by Valve". The results page
  should show that and link to Steam. The store `appdetails` endpoint is
  public but undocumented and rate limited (about 200 calls per 5 minutes);
  we call it only for app ids not yet in the seed, spaced 1.6 s apart.
- **Twitch**: official Helix API with our own app credentials, within the
  rate limit (requests are spaced 0.1 s apart). The Developer Services
  Agreement has not been reviewed in detail yet; do that before launch.
- **Reddit** was considered for the no-credentials adapter and not used: the
  public `about.json` endpoint returned 403 to this pipeline's requests, and
  Reddit's Data API terms (not reviewed here) govern registered OAuth access.

## Replaced

`scripts/add_category.py`, `scripts/prompt.txt` and `scripts/requirements.txt`
(an LLM turned a pasted list into a per-category SQL table) are retired: the
content files and the importer replace per-category tables, and the LLM no
longer writes data, only suggestions.
