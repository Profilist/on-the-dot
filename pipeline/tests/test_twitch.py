import json

import pytest

from pipeline.adapters.base import AdapterError, Candidate
from pipeline.adapters.twitch import FOLLOWERS_URL, TOKEN_URL, USERS_URL, TwitchCredentials, TwitchFollowers
from pipeline.builder import build_snapshot
from pipeline.cassette import RecordingHttp, ReplayHttp, request_key
from pipeline.validate import validate_snapshot

ENV = {"TWITCH_CLIENT_ID": "fixture-client", "TWITCH_CLIENT_SECRET": "fixture-secret", "TWITCH_USER_REFRESH_TOKEN": "fixture-refresh"}
IDS = {"ninja": "19571641", "xqc": "71092938", "shroud": "37402112"}


def load(fixtures_dir, name):
    return json.loads((fixtures_dir / "twitch" / name).read_text())


@pytest.fixture
def tape(fixtures_dir):
    users_key = request_key("GET", USERS_URL, [("login", l) for l in ["ninja", "xqc", "shroud", "nobody_here"]])
    t = {
        request_key("POST", TOKEN_URL): {"status": 200, "json": load(fixtures_dir, "token.json")},
        users_key: {"status": 200, "json": load(fixtures_dir, "users.json")},
    }
    for login, uid in IDS.items():
        t[request_key("GET", FOLLOWERS_URL, {"broadcaster_id": uid, "first": 1})] = {
            "status": 200, "json": load(fixtures_dir, f"followers-{uid}.json")}
    return t


CANDS = [Candidate(key=l, name=l) for l in ["ninja", "xqc", "shroud", "nobody_here"]]


def test_missing_credentials_fail_clearly():
    with pytest.raises(AdapterError) as err:
        TwitchCredentials.from_env({})
    msg = str(err.value)
    for var in ("TWITCH_CLIENT_ID", "TWITCH_CLIENT_SECRET", "TWITCH_USER_REFRESH_TOKEN", "TWITCH_USER_ACCESS_TOKEN"):
        assert var in msg
    with pytest.raises(AdapterError, match="Missing: TWITCH_USER_REFRESH_TOKEN or TWITCH_USER_ACCESS_TOKEN"):
        TwitchCredentials.from_env({"TWITCH_CLIENT_ID": "a", "TWITCH_CLIENT_SECRET": "b"})


def test_missing_credentials_fail_at_fetch_not_at_candidates(tape):
    adapter = TwitchFollowers(ReplayHttp(tape), env={})
    assert len(adapter.candidates()) >= 150  # the seed needs no credentials
    with pytest.raises(AdapterError, match="TWITCH_CLIENT_ID"):
        adapter.fetch_metrics(CANDS)


def test_credentials_repr_hides_secrets():
    creds = TwitchCredentials.from_env(ENV)
    assert "fixture-secret" not in repr(creds) and "fixture-refresh" not in repr(creds)


def test_fetch_metrics_with_refresh_token(tape):
    http = ReplayHttp(tape)
    metrics = TwitchFollowers(http, env=ENV).fetch_metrics(CANDS)
    assert metrics == {"ninja": 19234567, "xqc": 12345678, "shroud": 11000000, "nobody_here": None}
    # Token exchanged once, then sent as a Bearer user token with the client id.
    assert [k for k, _ in http.calls].count(request_key("POST", TOKEN_URL)) == 1
    key, headers = http.calls[-1]
    assert key.startswith(f"GET {FOLLOWERS_URL}")
    assert headers == {"Client-Id": "fixture-client", "Authorization": "Bearer fixture-user-token"}


def test_fetch_metrics_with_access_token(tape):
    env = {"TWITCH_CLIENT_ID": "fixture-client", "TWITCH_CLIENT_SECRET": "s", "TWITCH_USER_ACCESS_TOKEN": "direct"}
    http = ReplayHttp(tape)
    TwitchFollowers(http, env=env).fetch_metrics(CANDS)
    assert request_key("POST", TOKEN_URL) not in [k for k, _ in http.calls]
    assert http.calls[0][1]["Authorization"] == "Bearer direct"


def test_users_are_looked_up_100_at_a_time():
    calls = []

    class Http:
        def get_json(self, url, params=None, headers=None):
            calls.append(params)
            return {"data": [{"login": login, "id": str(i)} for i, (_, login) in enumerate(params)]}

        def post_json(self, url, data=None, headers=None):
            return {"access_token": "t"}

    ids = TwitchFollowers(Http(), env=ENV).lookup_users([f"user{i}" for i in range(250)])
    assert [len(c) for c in calls] == [100, 100, 50]
    assert len(ids) == 250


def test_unauthorized_explains_the_token_type(tape):
    users_key = request_key("GET", USERS_URL, [("login", l) for l in ["ninja", "xqc", "shroud", "nobody_here"]])
    tape[users_key] = {"status": 401, "body": '{"error":"Unauthorized","status":401,"message":"Invalid OAuth token"}'}
    with pytest.raises(AdapterError, match="moderator:read:followers"):
        TwitchFollowers(ReplayHttp(tape), env=ENV).fetch_metrics(CANDS)


def test_cassette_never_stores_secrets(tape, tmp_path):
    rec = RecordingHttp(ReplayHttp(tape), tmp_path / "c.json")
    TwitchFollowers(rec, env=ENV).fetch_metrics(CANDS)
    rec.save()
    text = (tmp_path / "c.json").read_text()
    assert "fixture-secret" not in text and "fixture-refresh" not in text and "fixture-client" not in text


def test_builds_a_valid_snapshot_from_fixtures():
    """Whole pipeline on a fake Helix serving 170 channels."""

    class Helix:
        def post_json(self, url, data=None, headers=None):
            return {"access_token": "t"}

        def get_json(self, url, params=None, headers=None):
            if url == USERS_URL:
                return {"data": [{"login": login, "id": f"id-{login}"} for _, login in params]}
            idx = int(params["broadcaster_id"].split("-")[-1].replace("c", ""))
            return {"total": int(20_000_000 * 0.97 ** idx), "data": []}

    adapter = TwitchFollowers(Helix(), env=ENV)
    cands = [Candidate(key=f"c{i}", name=f"Channel {i:03d}") for i in range(170)]
    snap, _ = build_snapshot(adapter, candidates=cands)
    assert snap["category"]["slug"] == "twitch-followers"
    assert snap["items"][0]["title"] == "Channel 000"
    assert validate_snapshot(snap) == []
