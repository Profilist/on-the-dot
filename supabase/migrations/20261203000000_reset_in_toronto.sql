-- The daily reset belongs to Toronto, not New York.
--
-- Both are US/Canada Eastern and have kept the same DST rules for decades, so
-- this changes no instant today: 11:59 PM reads the same in both zones, in EDT
-- and in EST alike, because the boundary was always a named zone rather than a
-- fixed offset. What it buys is that the rule says what it means. If the two
-- countries' rules ever part — the US has repeatedly debated permanent DST,
-- which Canada would not automatically follow — the puzzle day stays pinned to
-- the city it is meant to be pinned to, and nothing here has to be remembered.
--
-- create or replace keeps the signatures, so every caller (puzzle_ends_at in
-- the RPCs, the importer's schedule and seed) picks this up untouched.

-- Which puzzle day an instant belongs to. The +1 minute is what moves the
-- reset to 11:59 PM: at 23:59:00 Toronto time it is already tomorrow's puzzle.
create or replace function puzzle_date_for(ts timestamptz default now())
returns date
language sql stable
as $$
  select ((ts at time zone 'America/Toronto') + interval '1 minute')::date
$$;

-- The instant the given puzzle day ends (its 11:59 PM, Toronto time).
create or replace function puzzle_ends_at(d date)
returns timestamptz
language sql stable
as $$
  select (d::timestamp + time '23:59') at time zone 'America/Toronto'
$$;
