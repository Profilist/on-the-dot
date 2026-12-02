"""The adapter interface every category implements.

An adapter knows three things about one category:

- ``meta``: slug, display name, family, metric label and format, difficulty,
  sources (``CategoryMeta``).
- ``candidates()``: a loose pool of about 200 entries, from a seed file in the
  repo, a scraped or API list, or both. Candidates carry a stable ``key`` (an
  app id, a login, ...) because official APIs look things up by id, not name.
- ``fetch_metrics(candidates)``: the number behind each candidate, keyed by
  ``Candidate.key``. Missing or unknown entries map to ``None`` and are dropped.

AI may suggest candidates (for example by drafting a seed file), but it never
decides the order: the builder ranks only on the fetched numbers.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

from .. import SEEDS_DIR

METRIC_FORMATS = ("compact", "currency_usd", "count", "year", "none")


class AdapterError(RuntimeError):
    """A clear, user-facing failure (missing credentials, API down, bad seed)."""


@dataclass(frozen=True)
class CategoryMeta:
    slug: str
    display_name: str
    family: str
    metric_label: Optional[str]
    metric_format: str
    difficulty: int
    sources: Sequence[str]
    source_note: Optional[str] = None
    # One entry, singular and lowercase ("game"): the guess field says "Name a game…".
    item_noun: Optional[str] = None
    # True when the numbers move daily, so the snapshot should be re-fetched
    # about an hour before the puzzle goes live rather than reused.
    refresh_daily: bool = True

    def __post_init__(self) -> None:
        if self.metric_format not in METRIC_FORMATS:
            raise ValueError(f"metric_format must be one of {METRIC_FORMATS}")
        if not 1 <= self.difficulty <= 5:
            raise ValueError("difficulty must be 1..5")

    def to_json(self) -> Dict[str, Any]:
        out: Dict[str, Any] = {
            "slug": self.slug,
            "displayName": self.display_name,
            "family": self.family,
            "metricLabel": self.metric_label,
            "metricFormat": self.metric_format,
            "difficulty": self.difficulty,
        }
        if self.item_noun:
            out["itemNoun"] = self.item_noun
        if self.source_note:
            out["sourceNote"] = self.source_note
        return out


@dataclass
class Candidate:
    key: str
    name: str
    aliases: List[str] = field(default_factory=list)


class Adapter:
    meta: CategoryMeta

    def candidates(self) -> List[Candidate]:
        raise NotImplementedError

    def fetch_metrics(self, candidates: Sequence[Candidate]) -> Dict[str, Optional[float]]:
        raise NotImplementedError

    def anchor_clue(self) -> Optional[str]:
        """A handwritten clue; only needed when metric_format is 'none'."""
        return None


def load_seed(name: str, seeds_dir: Optional[Path] = None) -> Dict[str, Any]:
    path = (seeds_dir or SEEDS_DIR) / name
    try:
        with path.open(encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        raise AdapterError(f"seed file not found: {path}")
    except json.JSONDecodeError as exc:
        raise AdapterError(f"seed file {path} is not valid JSON: {exc}")
