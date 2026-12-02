-- Test fixture for `convert-legacy`: three tables shaped like the legacy
-- per-category tables (rank, title, aliases[], category). Load it into the
-- LOCAL stack only; see scripts/import/README.md.

drop table if exists "grossing movies", "most common words", "largest subreddits";

-- 100 ranked rows plus 3 past #100 (these become off-list candidates).
-- Row 1 repeats its own title as an alias, which the converter drops.
create table "grossing movies" (rank int, title text, aliases text[], category text);
insert into "grossing movies"
select n, 'Movie ' || n,
       case n when 1 then array['movie 1', 'The First Movie'] when 2 then array['Movie Two'] else '{}' end,
       'grossing movies'
from generate_series(1, 103) n;

-- Exactly 100 rows, null aliases on some, a tie at 10.
create table "most common words" (rank int, title text, aliases text[], category text);
insert into "most common words"
select case when n = 11 then 10 else n end, 'word' || n, case when n % 2 = 0 then null else '{}'::text[] end, 'most common words'
from generate_series(1, 100) n;

-- An alias shared by two entries: converted, but flagged as must-fix.
create table "largest subreddits" (rank int, title text, aliases text[], category text);
insert into "largest subreddits"
select n, 'r/sub' || n, case n when 2 then array['r/sub1'] else '{}' end, 'largest subreddits'
from generate_series(1, 100) n;

notify pgrst, 'reload schema';
