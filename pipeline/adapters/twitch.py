"""Most-followed Twitch channels, by follower count (Helix API).

Credentials come from the environment, never from files in the repo:

- ``TWITCH_CLIENT_ID`` and ``TWITCH_CLIENT_SECRET``: an app registered at
  https://dev.twitch.tv/console/apps.
- One of ``TWITCH_USER_ACCESS_TOKEN`` or ``TWITCH_USER_REFRESH_TOKEN``.
  Helix's Get Channel Followers does not accept an app access token: it needs a
  user access token with the ``moderator:read:followers`` scope. Any account
  works; for channels it does not moderate, Twitch returns only ``total``,
  which is all we need. A refresh token is better for unattended runs, since
  access tokens expire after a few hours; the client secret exchanges it.

Candidates come from the seed file (pipeline/seeds/twitch-followers.json):
logins plus the display name and aliases to use. Numbers come from
GET /helix/users (login -> id, 100 per call) and
GET /helix/channels/followers?broadcaster_id=<id>&first=1 (``total``).
"""
from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Dict, List, Mapping, Optional, Sequence

from .. import SEEDS_DIR
from ..http import HttpError
from .base import Adapter, AdapterError, Candidate, CategoryMeta, load_seed

log = logging.getLogger(__name__)

SEED_FILE = "twitch-followers.json"
TOKEN_URL = "https://id.twitch.tv/oauth2/token"
USERS_URL = "https://api.twitch.tv/helix/users"
FOLLOWERS_URL = "https://api.twitch.tv/helix/channels/followers"
HOST_INTERVALS = {"api.twitch.tv": 0.1, "id.twitch.tv": 0.5}
USERS_PER_CALL = 100

MISSING_CREDENTIALS = """\
twitch-followers needs Twitch API credentials in the environment:
  TWITCH_CLIENT_ID          app client id (https://dev.twitch.tv/console/apps)
  TWITCH_CLIENT_SECRET      app client secret
  and one of:
  TWITCH_USER_REFRESH_TOKEN a user refresh token with scope moderator:read:followers (best for scheduled runs)
  TWITCH_USER_ACCESS_TOKEN  a user access token with that scope (expires in a few hours)
Missing: {missing}
Helix's follower endpoint does not accept app-only tokens, hence the user token.
Never commit these values; export them in your shell or CI secrets."""


class TwitchCredentials:
    def __init__(self, client_id: str, client_secret: str, user_access_token: Optional[str], user_refresh_token: Optional[str]):
        self.client_id = client_id
        self.client_secret = client_secret
        self.user_access_token = user_access_token
        self.user_refresh_token = user_refresh_token

    @classmethod
    def from_env(cls, env: Optional[Mapping[str, str]] = None) -> "TwitchCredentials":
        env = os.environ if env is None else env
        client_id = (env.get("TWITCH_CLIENT_ID") or "").strip()
        client_secret = (env.get("TWITCH_CLIENT_SECRET") or "").strip()
        access = (env.get("TWITCH_USER_ACCESS_TOKEN") or "").strip() or None
        refresh = (env.get("TWITCH_USER_REFRESH_TOKEN") or "").strip() or None
        missing = []
        if not client_id:
            missing.append("TWITCH_CLIENT_ID")
        if not client_secret:
            missing.append("TWITCH_CLIENT_SECRET")
        if not access and not refresh:
            missing.append("TWITCH_USER_REFRESH_TOKEN or TWITCH_USER_ACCESS_TOKEN")
        if missing:
            raise AdapterError(MISSING_CREDENTIALS.format(missing=", ".join(missing)))
        return cls(client_id, client_secret, access, refresh)

    def __repr__(self) -> str:  # never print secrets
        return f"TwitchCredentials(client_id={self.client_id[:4]}…)"


class TwitchFollowers(Adapter):
    meta = CategoryMeta(
        slug="twitch-followers",
        display_name="Most-followed Twitch channels",
        family="creators",
        metric_label="followers",
        item_noun="streamer",
        metric_format="compact",
        difficulty=3,
        sources=(
            "https://dev.twitch.tv/docs/api/reference/#get-channel-followers",
            "https://dev.twitch.tv/docs/api/reference/#get-users",
        ),
        source_note="Follower counts from the Twitch Helix API at the snapshot time.",
        refresh_daily=True,
    )

    def __init__(self, http, seeds_dir: Optional[Path] = None, env: Optional[Mapping[str, str]] = None):
        self.http = http
        self.seeds_dir = seeds_dir or SEEDS_DIR
        self.env = env
        self.seed = load_seed(SEED_FILE, self.seeds_dir)
        self._token: Optional[str] = None
        self._creds: Optional[TwitchCredentials] = None

    def candidates(self) -> List[Candidate]:
        out = []
        for ch in self.seed.get("channels", []):
            login = ch["login"].strip().lower()
            out.append(Candidate(key=login, name=ch.get("name") or login, aliases=list(ch.get("aliases", []))))
        return out

    # -- auth -----------------------------------------------------------------

    def _credentials(self) -> TwitchCredentials:
        if self._creds is None:
            self._creds = TwitchCredentials.from_env(self.env)
        return self._creds

    def _user_token(self) -> str:
        if self._token:
            return self._token
        creds = self._credentials()
        if creds.user_refresh_token:
            try:
                data = self.http.post_json(
                    TOKEN_URL,
                    data={
                        "grant_type": "refresh_token",
                        "refresh_token": creds.user_refresh_token,
                        "client_id": creds.client_id,
                        "client_secret": creds.client_secret,
                    },
                )
            except HttpError as exc:
                raise AdapterError(
                    f"twitch: refreshing the user token failed (HTTP {exc.status}). "
                    "Check TWITCH_USER_REFRESH_TOKEN, TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET."
                )
            self._token = data["access_token"]
        else:
            self._token = creds.user_access_token
        return self._token  # type: ignore[return-value]

    def _headers(self) -> Dict[str, str]:
        return {"Client-Id": self._credentials().client_id, "Authorization": f"Bearer {self._user_token()}"}

    def _get(self, url: str, params) -> dict:
        try:
            return self.http.get_json(url, params=params, headers=self._headers())
        except HttpError as exc:
            if exc.status == 401:
                raise AdapterError(
                    "twitch: 401 Unauthorized. The user token is missing, expired, or lacks the "
                    "moderator:read:followers scope; an app access token is not accepted here."
                )
            raise

    # -- numbers ----------------------------------------------------------------

    def lookup_users(self, logins: Sequence[str]) -> Dict[str, str]:
        """login -> broadcaster id, for the logins Twitch knows."""
        ids: Dict[str, str] = {}
        for start in range(0, len(logins), USERS_PER_CALL):
            batch = list(logins[start : start + USERS_PER_CALL])
            data = self._get(USERS_URL, params=[("login", login) for login in batch])
            for user in data.get("data", []):
                ids[user["login"].lower()] = user["id"]
        return ids

    def fetch_metrics(self, candidates: Sequence[Candidate]) -> Dict[str, Optional[float]]:
        logins = [c.key for c in candidates]
        ids = self.lookup_users(logins)
        out: Dict[str, Optional[float]] = {}
        for login in logins:
            broadcaster_id = ids.get(login)
            if broadcaster_id is None:
                log.warning("twitch: no such login %r (renamed or banned?)", login)
                out[login] = None
                continue
            data = self._get(FOLLOWERS_URL, params={"broadcaster_id": broadcaster_id, "first": 1})
            total = data.get("total")
            out[login] = total if isinstance(total, int) else None
        return out
