import json

import pytest

from pipeline.adapters.base import AdapterError
from pipeline.builder import build_snapshot, competition_ranks, near_ties, snapshot_path, write_snapshot
from pipeline.validate import validate_file, validate_snapshot

from .helpers import FakeAdapter, synthetic_entries


def test_competition_ranking():
    assert competition_ranks([10, 9, 9, 7]) == [1, 2, 2, 4]
    assert competition_ranks([5, 5, 5]) == [1, 1, 1]
    assert competition_ranks([]) == []


def test_build_keeps_top_100_and_rest_as_candidates(tmp_path):
    snap, report = build_snapshot(FakeAdapter(synthetic_entries(170)))
    assert [i["rank"] for i in snap["items"]] == list(range(1, 101))
    assert len(snap["candidates"]) == 70
    assert snap["candidates"][0]["metricValue"] < snap["items"][-1]["metricValue"]
    assert snap["review"] == {"nearTies": [], "fuzzyCollisions": [], "approvedBy": None}
    assert validate_snapshot(snap) == []
    path = write_snapshot(snap, snapshot_path(snap, root=tmp_path))
    assert path.parent.name == "fake-list"
    assert validate_file(path) == []


def test_ties_share_a_rank_and_straddle_100():
    entries = synthetic_entries(170)
    # Make #100 and #101 tie: both stay on the list at rank 100.
    entries[100] = (entries[100][0], entries[99][1], [])
    snap, _ = build_snapshot(FakeAdapter(entries))
    assert len(snap["items"]) == 101
    assert [i["rank"] for i in snap["items"][-2:]] == [100, 100]
    assert {"ranks": [100, 100], "gapPercent": 0.0} in snap["review"]["nearTies"]
    assert validate_snapshot(snap) == []


def test_tie_at_99_skips_rank_100():
    entries = synthetic_entries(170)
    entries[99] = (entries[99][0], entries[98][1], [])
    snap, _ = build_snapshot(FakeAdapter(entries))
    assert [i["rank"] for i in snap["items"][-2:]] == [99, 99]
    assert len(snap["items"]) == 100
    assert validate_snapshot(snap) == []


def test_near_ties_only_in_85_to_100_under_one_percent():
    items = [{"rank": r, "metricValue": v} for r, v in [(84, 1000), (85, 999), (86, 990), (87, 900), (88, 899.5)]]
    assert near_ties(items) == [
        {"ranks": [85, 86], "gapPercent": 0.901},
        {"ranks": [87, 88], "gapPercent": 0.056},
    ]


def test_missing_numbers_are_dropped():
    entries = synthetic_entries(170)
    entries[0] = (entries[0][0], None, [])
    snap, report = build_snapshot(FakeAdapter(entries))
    assert snap["items"][0]["title"] == entries[1][0]
    assert any("no number" in n for n in report.notes)


def test_too_few_candidates_fails():
    with pytest.raises(AdapterError, match="off-list candidates"):
        build_snapshot(FakeAdapter(synthetic_entries(140)))
    with pytest.raises(AdapterError, match="need 100"):
        build_snapshot(FakeAdapter(synthetic_entries(90)))


def test_shared_and_conflicting_aliases_are_removed():
    entries = synthetic_entries(170)
    entries[0] = ("Grand Theft Auto V Enhanced", entries[0][1], ["GTA V", "Grand Theft Auto V Enhanced"])
    entries[1] = ("Grand Theft Auto V Legacy", entries[1][1], ["GTA V", "GTA V Legacy"])
    entries[2] = ("Counter-Strike 2", entries[2][1], ["CS2", "Counter-Strike"])
    entries[3] = ("Counter-Strike", entries[3][1], [])
    entries[150] = ("Off List Game", entries[150][1], [])
    entries[4] = ("Some Game", entries[4][1], ["Off List Game"])
    snap, report = build_snapshot(FakeAdapter(entries))
    by_title = {i["title"]: i["aliases"] for i in snap["items"]}
    assert by_title["Grand Theft Auto V Enhanced"] == []  # shared alias dropped, title repeat dropped
    assert by_title["Grand Theft Auto V Legacy"] == ["GTA V Legacy"]
    assert by_title["Counter-Strike 2"] == ["CS2"]  # alias equal to another title dropped
    assert by_title["Some Game"] == []  # alias equal to an off-list candidate dropped
    assert validate_snapshot(snap) == []
    assert len(report.notes) >= 3


def test_duplicate_normalized_names_keep_the_higher():
    entries = synthetic_entries(170)
    entries[5] = ("Spider-Man", entries[5][1], [])
    entries[6] = ("Spiderman", entries[6][1], [])
    snap, report = build_snapshot(FakeAdapter(entries))
    titles = [i["title"] for i in snap["items"]]
    assert "Spider-Man" in titles and "Spiderman" not in titles
    assert any("normalizes like" in n for n in report.notes)


def test_alias_drafter_hook_is_used_and_cleaned():
    class Drafter:
        def draft(self, display_name, titles):
            return {titles[0]: ["Nickname"], titles[1]: ["Nickname", "Other"]}

    snap, _ = build_snapshot(FakeAdapter(synthetic_entries(170)), drafter=Drafter())
    assert snap["items"][0]["aliases"] == []
    assert snap["items"][1]["aliases"] == ["Other"]


def test_written_json_is_stable(tmp_path):
    snap, _ = build_snapshot(FakeAdapter(synthetic_entries(170)))
    path = write_snapshot(snap, tmp_path / "x" / "2026-01-01.json")
    assert json.loads(path.read_text()) == snap
