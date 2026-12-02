-- Follow-up to 20261201000000_daily_mode.sql (track A, database and import).
--
-- 1. snapshots.anchor_clue: the content file's `anchorClue` needs a home. It
--    belongs to the frozen list, not to the day, so a backup snapshot swapped
--    in carries its own clue. The schedule command copies it into
--    daily_puzzles.anchor_clue unless a clue override is given.
--
-- 2. One snapshot per category per as_of, so importing the same file twice
--    fails instead of creating a silent duplicate.
--
-- 3. Defence in depth for "service role only": on Supabase, tables in `public`
--    are granted to anon and authenticated by default. RLS with no policies
--    already hides every row; revoking the grants as well means a policy added
--    by mistake later still cannot expose the answers.

alter table snapshots add column anchor_clue text;

alter table snapshots
  add constraint snapshots_category_as_of_key unique (category_id, as_of);

do $$
declare
  t text;
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    -- Plain Postgres (no Supabase roles) skips this block.
    continue when not exists (select 1 from pg_roles where rolname = r);
    foreach t in array array[
      'categories', 'snapshots', 'items', 'item_aliases', 'candidates',
      'daily_puzzles', 'sessions', 'guess_tallies', 'miss_log'
    ] loop
      execute format('revoke all on table public.%I from %I', t, r);
    end loop;
  end loop;
end
$$;
