"""Most-played Steam games, by players online at snapshot time.

No credentials. Official Steam Web API endpoints only:

- candidates: the seed file (pipeline/seeds/steam-most-played.json) plus the
  two public Steam charts (top 100 by concurrent players, top 100 by daily
  peak), so new hits enter the pool without anyone editing the seed;
- numbers: ISteamUserStats/GetNumberOfCurrentPlayers, one call per app. A few
  apps (Deadlock, for one) have no public count there but do appear on the
  concurrent-players chart; for those the chart's ``concurrent_in_game`` is
  used, and the build log says so;
- names for app ids not in the seed: the store's appdetails endpoint. That one
  is rate limited (about 200 calls per 5 minutes), so it is spaced out, and
  ``python -m pipeline seed steam-most-played`` saves the names into the seed.

Software and tools (Wallpaper Engine, SteamVR, ...) are left out: anything the
store files under a software genre such as Utilities, and anything listed in
the seed's ``exclude``.
"""
from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

from .. import SEEDS_DIR
from ..http import HttpError
from .base import Adapter, AdapterError, Candidate, CategoryMeta, load_seed

log = logging.getLogger(__name__)

SEED_FILE = "steam-most-played.json"
CURRENT_PLAYERS_URL = "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/"
CHART_URLS = (
    "https://api.steampowered.com/ISteamChartsService/GetGamesByConcurrentPlayers/v1/",
    "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/",
)
APPDETAILS_URL = "https://store.steampowered.com/api/appdetails"

SOFTWARE_GENRES = {
    "Utilities",
    "Animation & Modeling",
    "Audio Production",
    "Video Production",
    "Game Development",
    "Software Training",
    "Web Publishing",
    "Accounting",
    "Education",
}

# Store appdetails allows roughly 200 calls per 5 minutes; the Web API is
# generous (100,000 calls a day) but we stay polite anyway.
HOST_INTERVALS = {"store.steampowered.com": 1.6, "api.steampowered.com": 0.25}

_MARKS = re.compile(r"[™®©℠]")


def clean_name(name: str) -> str:
    """Drop trademark signs: NFKD would turn ™ into 'TM' and break matching."""
    return re.sub(r"\s+", " ", _MARKS.sub("", name)).strip()


class SteamMostPlayed(Adapter):
    meta = CategoryMeta(
        slug="steam-most-played",
        display_name="Most-played Steam games",
        family="gaming",
        metric_label="players online",
        item_noun="game",
        metric_format="compact",
        difficulty=3,
        sources=(
            CURRENT_PLAYERS_URL,
            CHART_URLS[0],
            "https://store.steampowered.com/charts/mostplayed",
        ),
        source_note=(
            "Players in game on Steam at the snapshot time, from the Steam Web API. "
            "Software and tools are left out. Data from Steam; not endorsed by Valve."
        ),
        refresh_daily=True,
    )

    def __init__(self, http, seeds_dir: Optional[Path] = None, use_charts: bool = True):
        self.http = http
        self.seeds_dir = seeds_dir or SEEDS_DIR
        self.use_charts = use_charts
        self.seed = load_seed(SEED_FILE, self.seeds_dir)
        # appid -> players in game, from the concurrent-players chart (fallback numbers)
        self.chart_counts: Dict[str, int] = {}

    # -- candidates ---------------------------------------------------------

    def chart_appids(self) -> List[int]:
        appids: List[int] = []
        for url in CHART_URLS:
            try:
                data = self.http.get_json(url)
            except HttpError as exc:
                log.warning("steam chart unavailable (%s); continuing with the seed", exc)
                continue
            for row in data.get("response", {}).get("ranks", []):
                if "concurrent_in_game" in row:
                    self.chart_counts[str(row["appid"])] = int(row["concurrent_in_game"])
                if row.get("appid") not in appids:
                    appids.append(int(row["appid"]))
        return appids

    def app_details(self, appid: int) -> Optional[Dict[str, Any]]:
        try:
            data = self.http.get_json(APPDETAILS_URL, params={"appids": appid, "filters": "basic,genres"})
        except HttpError as exc:
            log.warning("appdetails failed for %s: %s", appid, exc)
            return None
        entry = (data or {}).get(str(appid)) or {}
        if not entry.get("success"):
            return None
        return entry.get("data")

    @staticmethod
    def classify(details: Dict[str, Any]) -> Optional[str]:
        """Return a reason to exclude this app, or None if it is a game."""
        if details.get("type") != "game":
            return f"store type is {details.get('type')!r}"
        genres = {g.get("description") for g in details.get("genres") or []}
        software = sorted(genres & SOFTWARE_GENRES)
        if software:
            return "software genre: " + ", ".join(software)
        return None

    def discover(self, appids: Sequence[int]) -> "tuple[List[Dict[str, Any]], List[Dict[str, Any]]]":
        """Look up app ids the seed does not know. Returns (new apps, new excludes)."""
        known = {a["appid"] for a in self.seed.get("apps", [])} | {
            e["appid"] for e in self.seed.get("exclude", [])
        }
        apps: List[Dict[str, Any]] = []
        excludes: List[Dict[str, Any]] = []
        for appid in appids:
            if appid in known:
                continue
            details = self.app_details(appid)
            if details is None:
                log.warning("no store details for app %s; skipped", appid)
                continue
            name = clean_name(details.get("name") or "")
            reason = self.classify(details)
            if reason:
                excludes.append({"appid": appid, "name": name, "reason": reason})
            elif name:
                apps.append({"appid": appid, "name": name, "aliases": []})
        return apps, excludes

    def candidates(self) -> List[Candidate]:
        apps = list(self.seed.get("apps", []))
        if self.use_charts:
            new_apps, new_excludes = self.discover(self.chart_appids())
            for app in new_apps:
                log.info("new on the Steam charts: %s (%s)", app["name"], app["appid"])
            for ex in new_excludes:
                log.info("left out %s (%s): %s", ex["name"], ex["appid"], ex["reason"])
            apps.extend(new_apps)
        excluded = {e["appid"] for e in self.seed.get("exclude", [])}
        out: List[Candidate] = []
        for app in apps:
            if app["appid"] in excluded:
                continue
            out.append(Candidate(key=str(app["appid"]), name=clean_name(app["name"]), aliases=list(app.get("aliases", []))))
        return out

    # -- numbers ------------------------------------------------------------

    def fetch_metrics(self, candidates: Sequence[Candidate]) -> Dict[str, Optional[float]]:
        out: Dict[str, Optional[float]] = {}
        failures = 0
        for cand in candidates:
            try:
                data = self.http.get_json(CURRENT_PLAYERS_URL, params={"appid": cand.key})
            except HttpError as exc:
                # 404 means Steam has no count for this app (delisted, unreleased, or not a game).
                if exc.status != 404:
                    failures += 1
                out[cand.key] = None
                continue
            resp = (data or {}).get("response", {})
            out[cand.key] = resp.get("player_count") if resp.get("result") == 1 else None
        for key, value in out.items():
            if value is None and key in self.chart_counts:
                log.info("steam: app %s has no per-app count; using the concurrent chart (%s)", key, self.chart_counts[key])
                out[key] = self.chart_counts[key]
        if candidates and failures > len(candidates) // 4:
            raise AdapterError(
                f"steam: {failures} of {len(candidates)} player-count calls failed; the API may be down"
            )
        return out

    # -- seed maintenance ---------------------------------------------------

    def refresh_seed(self) -> Dict[str, int]:
        """Add chart apps the seed does not know yet, then rewrite the seed file."""
        new_apps, new_excludes = self.discover(self.chart_appids())
        self.seed.setdefault("apps", []).extend(new_apps)
        self.seed.setdefault("exclude", []).extend(new_excludes)
        path = self.seeds_dir / SEED_FILE
        with path.open("w", encoding="utf-8") as fh:
            json.dump(self.seed, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        return {"added": len(new_apps), "excluded": len(new_excludes)}
