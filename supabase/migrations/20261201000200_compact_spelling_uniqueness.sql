-- The matcher ignores spaces ("Spider Man" = "Spiderman"; see compactTitle in
-- supabase/functions/_shared/matcher.ts), but `normalized` keeps them because
-- the typo rules need word boundaries. So "one spelling, one item" has to be
-- enforced on the compact form, not on `normalized` itself.

alter table item_aliases drop constraint item_aliases_snapshot_id_normalized_key;
create unique index item_aliases_snapshot_compact_key
  on item_aliases (snapshot_id, replace(normalized, ' ', ''));

create unique index candidates_snapshot_compact_key
  on candidates (snapshot_id, replace(normalized, ' ', ''));
