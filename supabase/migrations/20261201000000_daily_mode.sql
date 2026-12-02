-- Daily mode: one shared category a day, checked on the server.
--
-- This migration is additive. The old per-category tables, `plays`,
-- `guess_counts` and `user_stats` stay untouched so the current game keeps
-- working until the client switches over.
--
-- Every table here has row-level security on and NO policies, so the anon key
-- cannot read any of it. Only the edge functions (service role) can. That is
-- what stops the answers, and tomorrow's category, leaking to the browser.

-- ---------------------------------------------------------------------------
-- Content
-- ---------------------------------------------------------------------------

create table categories (
  id            bigint generated always as identity primary key,
  slug          text not null unique,                 -- 'twitch-followers'
  display_name  text not null,                        -- 'most followed twitch streamers'
  family        text not null,                        -- scheduler spacing: 'music', 'gaming', 'geography'…
  metric_label  text,                                 -- 'followers'; null when the list has no number
  metric_format text not null default 'none'
                check (metric_format in ('compact', 'currency_usd', 'count', 'year', 'none')),
  difficulty    smallint not null default 3 check (difficulty between 1 and 5),
  source_note   text,
  created_at    timestamptz not null default now()
);

-- A frozen list. A category gets a new snapshot every time it is refreshed, so
-- a past puzzle always reveals exactly the list it was played on.
create table snapshots (
  id           bigint generated always as identity primary key,
  category_id  bigint not null references categories (id),
  as_of        timestamptz not null,                  -- when the numbers were fetched
  source_urls  text[] not null default '{}',
  status       text not null default 'draft'
               check (status in ('draft', 'approved', 'rejected')),
  review_notes jsonb not null default '{}',           -- near-ties, fuzzy collisions, who approved
  created_at   timestamptz not null default now()
);
create index snapshots_category_idx on snapshots (category_id, as_of desc);

-- The top 100. Ties share a rank (1, 2, 2, 4…), so rank is not unique.
create table items (
  id           bigint generated always as identity primary key,
  snapshot_id  bigint not null references snapshots (id) on delete cascade,
  rank         smallint not null check (rank between 1 and 100),
  title        text not null,                         -- canonical display title
  metric_value numeric,                               -- the number behind the rank
  fuzzy_ok     boolean not null default true          -- false when another entry is one typo away (Iran / Iraq)
);
create index items_snapshot_idx on items (snapshot_id, rank);

-- Every accepted spelling of an item, its own title included.
-- `normalized` is normalizeTitle(alias) from supabase/functions/_shared/matcher.ts,
-- written by the importer. Re-run the importer's renormalize step whenever
-- normalizeTitle changes.
create table item_aliases (
  item_id     bigint not null references items (id) on delete cascade,
  snapshot_id bigint not null references snapshots (id) on delete cascade,
  alias       text not null,
  normalized  text not null,
  primary key (item_id, normalized),
  -- One spelling can only ever mean one item in a list.
  unique (snapshot_id, normalized)
);

-- Names that were considered but did NOT make the top 100. They do two jobs:
-- an exact match on one is a clean miss (it blocks typo-correction into a
-- list entry), and together with the items they form the autocomplete pool.
create table candidates (
  snapshot_id  bigint not null references snapshots (id) on delete cascade,
  name         text not null,
  normalized   text not null,
  metric_value numeric,
  primary key (snapshot_id, normalized)
);

-- ---------------------------------------------------------------------------
-- Schedule
-- ---------------------------------------------------------------------------

-- A puzzle day runs from 11:59 PM to 11:59 PM New York time (DST-aware).
-- puzzle_date is the New York date of the day it ends on.
create table daily_puzzles (
  puzzle_no          integer primary key check (puzzle_no >= 1),
  puzzle_date        date not null unique,
  snapshot_id        bigint not null references snapshots (id),
  backup_snapshot_id bigint references snapshots (id),  -- swapped in if the main one fails checks
  anchor_clue        text,                              -- null: rendered from #100's metric
  created_at         timestamptz not null default now()
);

-- Which puzzle day an instant belongs to. The +1 minute is what moves the
-- reset to 11:59 PM: at 23:59:00 New York time it is already tomorrow's puzzle.
create function puzzle_date_for(ts timestamptz default now())
returns date
language sql stable
as $$
  select ((ts at time zone 'America/New_York') + interval '1 minute')::date
$$;

-- The instant the given puzzle day ends (its 11:59 PM, New York time).
create function puzzle_ends_at(d date)
returns timestamptz
language sql stable
as $$
  select (d::timestamp + time '23:59') at time zone 'America/New_York'
$$;

-- ---------------------------------------------------------------------------
-- Play
-- ---------------------------------------------------------------------------

-- One row per player per puzzle, created when they press Start. The unique
-- key is the one-play-a-day rule.
create table sessions (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  text not null,              -- anonymous id from localStorage
  puzzle_no                integer not null references daily_puzzles (puzzle_no),
  variant                  text not null check (variant in ('timed', 'untimed')),
  started_at               timestamptz not null default now(),
  current_guess_started_at timestamptz,                -- the server-held clock; null when finished
  guesses                  jsonb not null default '[]', -- GuessResult[] from contracts.ts
  score                    smallint not null default 0,
  finished_at              timestamptz,
  unique (user_id, puzzle_no)
);
create index sessions_puzzle_idx on sessions (puzzle_no, variant) where finished_at is not null;

-- Crowd stats: how many players (per timer variant) hit each item today.
create table guess_tallies (
  puzzle_no integer not null references daily_puzzles (puzzle_no),
  variant   text not null check (variant in ('timed', 'untimed')),
  item_id   bigint not null references items (id),
  hits      integer not null default 0,
  primary key (puzzle_no, variant, item_id)
);

-- Guesses that matched nothing, for the weekly alias review.
create table miss_log (
  id              bigint generated always as identity primary key,
  puzzle_no       integer not null references daily_puzzles (puzzle_no),
  raw             text not null,
  normalized      text not null,
  nearest_item_id bigint references items (id),        -- closest entry by edit distance, if any
  created_at      timestamptz not null default now()
);
create index miss_log_puzzle_idx on miss_log (puzzle_no, normalized);

-- ---------------------------------------------------------------------------
-- Lock it all down. No policies on purpose: service role only.
-- ---------------------------------------------------------------------------

alter table categories     enable row level security;
alter table snapshots      enable row level security;
alter table items          enable row level security;
alter table item_aliases   enable row level security;
alter table candidates     enable row level security;
alter table daily_puzzles  enable row level security;
alter table sessions       enable row level security;
alter table guess_tallies  enable row level security;
alter table miss_log       enable row level security;
