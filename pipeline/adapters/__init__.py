"""Category adapters. Register new ones in ADAPTERS."""
from __future__ import annotations

from typing import Callable, Dict

from .base import Adapter, AdapterError, Candidate, CategoryMeta
from .steam import HOST_INTERVALS as STEAM_HOSTS, SteamMostPlayed
from .twitch import HOST_INTERVALS as TWITCH_HOSTS, TwitchFollowers

ADAPTERS: Dict[str, type] = {
    SteamMostPlayed.meta.slug: SteamMostPlayed,
    TwitchFollowers.meta.slug: TwitchFollowers,
}

HOST_INTERVALS = {**STEAM_HOSTS, **TWITCH_HOSTS}

__all__ = ["ADAPTERS", "HOST_INTERVALS", "Adapter", "AdapterError", "Candidate", "CategoryMeta"]
