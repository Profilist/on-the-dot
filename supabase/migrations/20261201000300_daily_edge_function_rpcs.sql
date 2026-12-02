-- Server helpers for the daily-mode edge functions (track C).
--
-- The edge functions talk to the database through supabase-js with the service
-- role key, i.e. through PostgREST. PostgREST cannot do three things the game
-- needs, so they live here as functions:
--
-- 1. daily_puzzle(): today's puzzle (or a given one) with its end instant, in
--    one round trip, using the canonical puzzle_date_for()/puzzle_ends_at().
-- 2. daily_commit_guesses(): write a session's new guesses as ONE conditional
--    update (only if the session still has the number of guesses the caller
--    read and is not finished). That is the guard against a double submit: two
--    concurrent requests both read N guesses, the first update wins, the second
--    blocks on the row lock, re-checks, matches nothing and returns false. In
--    the same transaction it bumps guess_tallies (atomically, which a REST
--    upsert cannot do) and writes miss_log rows.
-- 3. daily_crowd_stats(): player count, 40-bucket histogram and the number of
--    players at or below a score, aggregated in SQL instead of shipping every
--    session row to the function.
--
-- Like the tables, these are service role only: execute is revoked from
-- public, anon and authenticated.

create function daily_puzzle(p_puzzle_no integer default null)
returns table (
  puzzle_no   integer,
  puzzle_date date,
  ends_at     timestamptz,
  snapshot_id bigint,
  anchor_clue text
)
language sql stable
set search_path = public
as $$
  select d.puzzle_no, d.puzzle_date, puzzle_ends_at(d.puzzle_date), d.snapshot_id, d.anchor_clue
  from daily_puzzles d
  where case
    when p_puzzle_no is null then d.puzzle_date = puzzle_date_for(now())
    else d.puzzle_no = p_puzzle_no
  end
$$;

-- p_tally_item_ids: the items this session hit. Pass them only on the commit
-- that finishes the session (p_finished_at not null), so the tallies count
-- finished players, the same population crowd percentages divide by.
-- p_misses: [{ "raw": text, "normalized": text, "nearest_item_id": bigint|null }]
create function daily_commit_guesses(
  p_session_id     uuid,
  p_expected_count integer,
  p_guesses        jsonb,
  p_score          integer,
  p_clock          timestamptz,
  p_finished_at    timestamptz,
  p_tally_item_ids bigint[],
  p_misses         jsonb
)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  s sessions%rowtype;
begin
  update sessions
     set guesses = p_guesses,
         score = p_score,
         current_guess_started_at = p_clock,
         finished_at = p_finished_at
   where id = p_session_id
     and finished_at is null
     and jsonb_array_length(guesses) = p_expected_count
  returning * into s;

  if not found then
    return false;
  end if;

  if p_finished_at is not null and coalesce(cardinality(p_tally_item_ids), 0) > 0 then
    insert into guess_tallies (puzzle_no, variant, item_id, hits)
    select s.puzzle_no, s.variant, t.item_id, 1
      from (select distinct unnest(p_tally_item_ids) as item_id) t
    on conflict (puzzle_no, variant, item_id)
      do update set hits = guess_tallies.hits + 1;
  end if;

  insert into miss_log (puzzle_no, raw, normalized, nearest_item_id)
  select s.puzzle_no, m ->> 'raw', m ->> 'normalized', (m ->> 'nearest_item_id')::bigint
    from jsonb_array_elements(coalesce(p_misses, '[]'::jsonb)) m;

  return true;
end
$$;

-- Histogram buckets: index 0 is scores 0–9 … index 39 is 390 and up.
create function daily_crowd_stats(p_puzzle_no integer, p_variant text, p_score integer)
returns jsonb
language sql stable
set search_path = public
as $$
  with finished as (
    select score
      from sessions
     where puzzle_no = p_puzzle_no
       and variant = p_variant
       and finished_at is not null
  ),
  buckets as (
    select least(score / 10, 39) as bucket, count(*) as n
      from finished
     group by 1
  )
  select jsonb_build_object(
    'players',     (select count(*) from finished),
    'at_or_below', (select count(*) from finished where score <= p_score),
    'histogram',   (select jsonb_agg(coalesce(b.n, 0) order by g.i)
                      from generate_series(0, 39) as g(i)
                      left join buckets b on b.bucket = g.i)
  )
$$;

revoke all on function daily_puzzle(integer) from public;
revoke all on function daily_commit_guesses(uuid, integer, jsonb, integer, timestamptz, timestamptz, bigint[], jsonb) from public;
revoke all on function daily_crowd_stats(integer, text, integer) from public;

do $$
declare
  r text;
  f text;
begin
  foreach f in array array[
    'daily_puzzle(integer)',
    'daily_commit_guesses(uuid, integer, jsonb, integer, timestamptz, timestamptz, bigint[], jsonb)',
    'daily_crowd_stats(integer, text, integer)'
  ] loop
    foreach r in array array['anon', 'authenticated'] loop
      -- Plain Postgres (no Supabase roles) skips these.
      continue when not exists (select 1 from pg_roles where rolname = r);
      execute format('revoke all on function public.%s from %I', f, r);
    end loop;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end
$$;

notify pgrst, 'reload schema';
