import json
from datetime import date, datetime, timedelta, timezone

from pipeline.builder import build_snapshot, snapshot_path, write_snapshot
from pipeline.adapters.base import CategoryMeta
from pipeline.scheduler import (
    MIN_DAYS_AHEAD,
    REPEAT_DAYS,
    Option,
    current_puzzle_date,
    load_options,
    load_schedule,
    plan_schedule,
    write_schedule,
)

from .helpers import FakeAdapter, synthetic_entries

MONDAY = date(2027, 1, 4)


def make_options(n_per_family=40, families=("gaming", "music", "film", "sport")):
    opts = []
    for f in families:
        for i in range(n_per_family):
            opts.append(Option(slug=f"{f}-{i}", family=f, difficulty=1 + i % 5, snapshot=f"content/snapshots/{f}-{i}/x.json", refresh=False))
    return opts


def primaries(plan):
    return [(d, plan[d]["primary"]) for d in sorted(plan)]


def test_rules_hold_over_120_days():
    plan, warnings = plan_schedule(make_options(), MONDAY, 120, today=MONDAY - timedelta(days=1))
    assert warnings == []
    days = primaries(plan)
    assert len(days) == 120
    for (d1, p1), (d2, p2) in zip(days, days[1:]):
        assert p1["family"] != p2["family"], (d1, d2)
    last_seen = {}
    for d, p in days:
        if p["slug"] in last_seen:
            assert (d - last_seen[p["slug"]]).days >= REPEAT_DAYS
        last_seen[p["slug"]] = d
        if d.weekday() <= 2:
            assert p["difficulty"] <= 2, d
    for d in plan:
        backup = plan[d]["backup"]
        assert backup and backup["slug"] != plan[d]["primary"]["slug"]
        prev = d - timedelta(days=1)
        if prev in plan:
            assert backup["family"] != plan[prev]["primary"]["family"]


def test_weekend_leans_harder():
    plan, _ = plan_schedule(make_options(), MONDAY, 14, today=MONDAY - timedelta(days=1))
    weekend = [p["difficulty"] for d, p in primaries(plan) if d.weekday() >= 5]
    early = [p["difficulty"] for d, p in primaries(plan) if d.weekday() <= 2]
    assert min(weekend) > max(early)


def test_runs_out_and_warns():
    opts = make_options(n_per_family=2, families=("a", "b"))
    plan, warnings = plan_schedule(opts, MONDAY, 60, today=MONDAY - timedelta(days=1))
    assert len(plan) == 4  # four categories, then the 90-day rule blocks everything
    assert any("no category fits" in w for w in warnings)
    assert any(f"want at least {MIN_DAYS_AHEAD}" in w for w in warnings)


def test_easy_fallback_is_flagged():
    opts = [Option("hard-a", "a", 5, "x", False), Option("hard-b", "b", 5, "y", False)]
    plan, warnings = plan_schedule(opts, MONDAY, 1, today=MONDAY - timedelta(days=1))
    assert plan[MONDAY]["primary"]["slug"] in {"hard-a", "hard-b"}
    assert any("difficulty <= 2" in w for w in warnings)


def test_existing_days_are_kept_and_respected(tmp_path):
    opts = make_options()
    first, _ = plan_schedule(opts, MONDAY, 10, today=MONDAY - timedelta(days=1))
    path = tmp_path / "schedule.json"
    write_schedule(first, [], path, now=datetime(2027, 1, 1, tzinfo=timezone.utc))
    existing = load_schedule(path)
    assert existing == first
    second, _ = plan_schedule(opts, MONDAY, 20, existing=existing, today=MONDAY - timedelta(days=1))
    for d in first:
        assert second[d] == first[d]
    used = [p["slug"] for _, p in primaries(second)]
    assert len(used) == len(set(used))
    replanned, _ = plan_schedule(opts, MONDAY + timedelta(days=5), 5, existing=existing, replan=True, today=MONDAY)
    assert max(replanned) == MONDAY + timedelta(days=9)
    doc = json.loads(path.read_text())
    assert doc["rules"]["repeatDays"] == 90 and doc["days"][0]["weekday"] == "Mon"


def test_load_options_uses_latest_snapshot(tmp_path):
    meta = CategoryMeta("live-one", "Live one", "gaming", "players", "compact", 2, ("https://example.com",))
    for day in ("2026-11-30", "2026-12-01"):
        snap, _ = build_snapshot(FakeAdapter(synthetic_entries(170), meta=meta))
        write_snapshot(snap, snapshot_path(snap, root=tmp_path, date=day))
    opts = load_options(tmp_path, refresh_slugs={"live-one"})
    assert len(opts) == 1
    assert opts[0].snapshot.endswith("live-one/2026-12-01.json")
    assert opts[0].refresh and opts[0].difficulty == 2


def test_current_puzzle_date_resets_at_2359_new_york():
    # 23:58 EST on Dec 1 is still Dec 1's puzzle; 23:59 starts Dec 2's.
    assert current_puzzle_date(datetime(2026, 12, 2, 4, 58, tzinfo=timezone.utc)) == date(2026, 12, 1)
    assert current_puzzle_date(datetime(2026, 12, 2, 4, 59, tzinfo=timezone.utc)) == date(2026, 12, 2)
    # Summer (EDT): 23:59 local is 03:59 UTC.
    assert current_puzzle_date(datetime(2026, 7, 2, 3, 59, tzinfo=timezone.utc)) == date(2026, 7, 2)
