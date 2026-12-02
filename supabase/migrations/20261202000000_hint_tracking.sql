-- The anchor clue is now shown on request. Record when a player asked for it,
-- so results and shares can say so and the crowd stats can count it.
alter table sessions add column hint_used_at timestamptz;
