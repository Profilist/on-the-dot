import json

from pipeline.cli import main


def test_validate_command_on_committed_snapshots(capsys):
    assert main(["validate"]) == 0
    assert "ok" in capsys.readouterr().out


def test_validate_command_reports_failures(tmp_path, capsys):
    bad = tmp_path / "x" / "2026-01-01.json"
    bad.parent.mkdir()
    bad.write_text(json.dumps({"category": {}}))
    assert main(["validate", str(bad)]) == 1
    assert "FAIL" in capsys.readouterr().out


def test_build_replay_writes_a_valid_snapshot(tmp_path, fixtures_dir, monkeypatch, capsys):
    from pipeline.adapters import steam

    monkeypatch.setattr(steam, "SEEDS_DIR", fixtures_dir / "steam" / "seeds")
    code = main([
        "build", "steam-most-played",
        "--replay", str(fixtures_dir / "steam" / "cassette.json"),
        "--as-of", "2026-12-02T06:33:24Z",
        "--out", str(tmp_path),
    ])
    out = capsys.readouterr().out
    assert code == 0, out
    written = tmp_path / "steam-most-played" / "2026-12-02.json"
    expected = json.loads((fixtures_dir / "steam" / "expected-snapshot.json").read_text())
    assert json.loads(written.read_text()) == expected
    assert "#1   Counter-Strike 2" in out


def test_build_twitch_without_credentials_fails_clearly(monkeypatch, capsys):
    for var in ("TWITCH_CLIENT_ID", "TWITCH_CLIENT_SECRET", "TWITCH_USER_ACCESS_TOKEN", "TWITCH_USER_REFRESH_TOKEN"):
        monkeypatch.delenv(var, raising=False)
    assert main(["build", "twitch-followers", "--dry-run"]) == 1
    assert "TWITCH_CLIENT_ID" in capsys.readouterr().err


def test_schedule_command(tmp_path, capsys):
    out = tmp_path / "schedule.json"
    assert main(["schedule", "--start", "2027-01-04", "--days", "5", "--out", str(out)]) == 0
    doc = json.loads(out.read_text())
    assert doc["days"][0]["primary"]["slug"] == "steam-most-played"
    assert any("want at least 30" in w for w in doc["warnings"])
