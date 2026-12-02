import json
from datetime import datetime

import pytest

from pipeline.adapters.base import AdapterError, Candidate
from pipeline.adapters.steam import CURRENT_PLAYERS_URL, SteamMostPlayed
from pipeline.builder import build_snapshot
from pipeline.cassette import ReplayHttp, request_key
from pipeline.validate import validate_snapshot


@pytest.fixture
def recorded(fixtures_dir):
    """Real Steam responses recorded on 2026-12-02 with --record."""
    return ReplayHttp.load(fixtures_dir / "steam" / "cassette.json")


@pytest.fixture
def adapter(recorded, fixtures_dir):
    return SteamMostPlayed(recorded, seeds_dir=fixtures_dir / "steam" / "seeds")


def test_replay_reproduces_committed_snapshot(adapter, fixtures_dir):
    expected = json.loads((fixtures_dir / "steam" / "expected-snapshot.json").read_text())
    as_of = datetime.fromisoformat(expected["asOf"].replace("Z", "+00:00"))
    snap, report = build_snapshot(adapter, as_of=as_of)
    assert snap == expected
    assert validate_snapshot(snap) == []
    assert snap["items"][0]["title"] == "Counter-Strike 2"


def test_software_is_excluded(adapter):
    names = {c.name for c in adapter.candidates()}
    assert "Wallpaper Engine" not in names
    assert "OBS Studio" not in names
    assert "Counter-Strike 2" in names


def test_classify():
    assert SteamMostPlayed.classify({"type": "game", "genres": [{"description": "Action"}]}) is None
    assert "Utilities" in SteamMostPlayed.classify({"type": "game", "genres": [{"description": "Utilities"}]})
    assert "mod" in SteamMostPlayed.classify({"type": "mod", "genres": []})


def test_chart_fallback_for_apps_without_a_count(adapter):
    adapter.candidates()  # loads the chart numbers
    metrics = adapter.fetch_metrics([Candidate(key="1422450", name="Deadlock")])
    assert metrics["1422450"] == adapter.chart_counts["1422450"] > 0


def test_unknown_app_has_no_number(adapter):
    assert adapter.fetch_metrics([Candidate(key="1", name="Nothing")]) == {"1": None}


def test_new_chart_apps_are_discovered(fixtures_dir, tmp_path):
    seeds = tmp_path / "seeds"
    seeds.mkdir()
    (seeds / "steam-most-played.json").write_text(json.dumps({"apps": [], "exclude": []}))
    tape = {
        "GET https://api.steampowered.com/ISteamChartsService/GetGamesByConcurrentPlayers/v1/": {
            "status": 200, "json": {"response": {"ranks": [{"rank": 1, "appid": 730, "concurrent_in_game": 5}, {"rank": 2, "appid": 431960, "concurrent_in_game": 4}]}}},
        "GET https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/": {"status": 500, "body": "down"},
        request_key("GET", "https://store.steampowered.com/api/appdetails", {"appids": 730, "filters": "basic,genres"}): {
            "status": 200, "json": {"730": {"success": True, "data": {"type": "game", "name": "Counter-Strike™ 2", "genres": [{"description": "Action"}]}}}},
        request_key("GET", "https://store.steampowered.com/api/appdetails", {"appids": 431960, "filters": "basic,genres"}): {
            "status": 200, "json": {"431960": {"success": True, "data": {"type": "game", "name": "Wallpaper Engine", "genres": [{"description": "Utilities"}]}}}},
    }
    adapter = SteamMostPlayed(ReplayHttp(tape), seeds_dir=seeds)
    assert [(c.key, c.name) for c in adapter.candidates()] == [("730", "Counter-Strike 2")]
    assert adapter.refresh_seed() == {"added": 1, "excluded": 1}
    saved = json.loads((seeds / "steam-most-played.json").read_text())
    assert saved["exclude"][0]["name"] == "Wallpaper Engine"


def test_api_outage_is_an_error(tmp_path):
    seeds = tmp_path / "seeds"
    seeds.mkdir()
    apps = [{"appid": i, "name": f"Game {i}", "aliases": []} for i in range(1, 9)]
    (seeds / "steam-most-played.json").write_text(json.dumps({"apps": apps, "exclude": []}))
    tape = {request_key("GET", CURRENT_PLAYERS_URL, {"appid": str(i)}): {"status": 503, "body": "busy"} for i in range(1, 9)}
    adapter = SteamMostPlayed(ReplayHttp(tape), seeds_dir=seeds, use_charts=False)
    with pytest.raises(AdapterError, match="may be down"):
        adapter.fetch_metrics(adapter.candidates())
