import copy
import json
from pathlib import Path

import pytest

from pipeline import SNAPSHOTS_DIR
from pipeline.builder import build_snapshot
from pipeline.validate import validate_file, validate_snapshot

from .helpers import FakeAdapter, synthetic_entries


@pytest.fixture(scope="module")
def good():
    snap, _ = build_snapshot(FakeAdapter(synthetic_entries(170)))
    return snap


def broken(snap, change):
    s = copy.deepcopy(snap)
    change(s)
    return validate_snapshot(s)


def test_good_snapshot_passes(good):
    assert validate_snapshot(good) == []


def test_committed_snapshots_pass():
    files = sorted(SNAPSHOTS_DIR.glob("*/*.json"))
    assert files, "expected at least one committed snapshot"
    for path in files:
        assert validate_file(path) == [], path


def test_schema_errors(good):
    assert any("schema" in e for e in broken(good, lambda s: s.update(extra=1)))
    assert any("asOf" in e for e in broken(good, lambda s: s.update(asOf="yesterday")))
    assert any("sources" in e for e in broken(good, lambda s: s.update(sources=["not a uri"])))
    assert any("slug" in e for e in broken(good, lambda s: s["category"].update(slug="Bad Slug")))


def test_none_format_needs_anchor_clue(good):
    def change(s):
        s["category"]["metricFormat"] = "none"
    assert any("anchorClue" in e for e in broken(good, change))


def test_rank_errors(good):
    def swap(s):
        s["items"][3]["rank"] = 5
    assert any(e.startswith("ranks") for e in broken(good, swap))

    def wrong_order(s):
        s["items"][3]["metricValue"], s["items"][4]["metricValue"] = s["items"][4]["metricValue"], s["items"][3]["metricValue"]
    assert any("numbers do not decrease" in e for e in broken(good, wrong_order))

    def short(s):
        del s["items"][-1]
    assert broken(good, short)  # schema minItems


def test_candidate_must_be_below_list(good):
    def change(s):
        s["candidates"][0]["metricValue"] = s["items"][-1]["metricValue"] + 1
    assert any("is not below" in e for e in broken(good, change))


def test_too_few_candidates(good):
    assert broken(good, lambda s: s.update(candidates=s["candidates"][:49]))


def test_shared_alias(good):
    def change(s):
        s["items"][0]["aliases"] = ["Shared"]
        s["items"][1]["aliases"] = ["shared!"]
    assert any("shared by" in e for e in broken(good, change))


def test_alias_equal_to_other_title(good):
    def change(s):
        s["items"][0]["aliases"] = [s["items"][1]["title"]]
    assert any("is the title of" in e for e in broken(good, change))


def test_candidate_equal_to_item(good):
    def change(s):
        s["candidates"][0]["name"] = s["items"][0]["title"].upper()
    assert any("matches an item" in e for e in broken(good, change))


def test_near_ties_must_be_filled(good):
    def change(s):
        s["items"][90]["metricValue"] = s["items"][89]["metricValue"]
        s["items"][90]["rank"] = s["items"][89]["rank"]
    errs = broken(good, change)
    assert any("review.nearTies" in e for e in errs)


def test_fuzzy_collisions_must_be_filled(good):
    def change(s):
        s["items"][0]["title"] = "Valorant Battle"
        s["items"][1]["title"] = "Valorent Battle"
    assert any("fuzzyCollisions: missing" in e for e in broken(good, change))

    def filled(s):
        change(s)
        s["review"]["fuzzyCollisions"] = [["Valorent Battle", "Valorant Battle"]]
    assert broken(good, filled) == []


def test_path_checks(good, tmp_path):
    path = tmp_path / "wrong-slug" / "2026-12-01.json"
    path.parent.mkdir()
    path.write_text(json.dumps(good))
    assert any("does not match slug" in e for e in validate_file(path))
    bad_name = tmp_path / "fake-list" / "latest.json"
    bad_name.parent.mkdir()
    bad_name.write_text(json.dumps(good))
    assert any("is not <YYYY-MM-DD>.json" in e for e in validate_file(bad_name))
    unreadable = tmp_path / "nope.json"
    unreadable.write_text("{")
    assert validate_file(unreadable)[0].startswith("could not read")
