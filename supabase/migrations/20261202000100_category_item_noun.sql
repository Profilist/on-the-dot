-- What one entry in a category is called ("company", "game", "streamer"), so
-- the guess field can say "Name a company…". Singular, lowercase, no article.
alter table categories add column item_noun text;
