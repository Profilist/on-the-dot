"""Snapshot validation. Runs after every build and as `python -m pipeline validate`.

Checks:
- the JSON Schema (content/snapshot.schema.json), including date-time and uri formats;
- ranks start at 1, stay within 1-100, follow the numbers with competition
  ranking (1, 2, 2, 4), and every rank-<=100 entry is on the list;
- off-list candidates all sit below the list and number at least 50;
- titles are distinct, no alias is shared by two items or equals another
  item's title, and no item spelling equals an off-list candidate;
- review.nearTies equals what the numbers say;
- review.fuzzyCollisions contains every pair the Python approximation finds
  (the importer re-checks with the authoritative TypeScript findFuzzyCollisions);
- when validating a file: its path is <slug>/<YYYY-MM-DD>.json.
"""
from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from jsonschema import Draft202012Validator, FormatChecker

from . import LIST_SIZE, MIN_CANDIDATES, SCHEMA_PATH
from .builder import competition_ranks, near_ties
from .text import find_fuzzy_collisions, normalize_title

_DATE_TIME = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$")


def _format_checker() -> FormatChecker:
    # jsonschema only checks date-time/uri when optional packages are present;
    # register small built-in checks so the formats are always enforced.
    checker = FormatChecker()

    @checker.checks("date-time")
    def _is_datetime(value: object) -> bool:
        if not isinstance(value, str) or not _DATE_TIME.match(value):
            return False
        try:
            datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return False
        return True

    @checker.checks("uri")
    def _is_uri(value: object) -> bool:
        if not isinstance(value, str):
            return False
        parsed = urlparse(value)
        return bool(parsed.scheme) and bool(parsed.netloc or parsed.path)

    return checker


def load_schema(path: Path = SCHEMA_PATH) -> Dict[str, Any]:
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def validate_snapshot(
    snapshot: Dict[str, Any], path: Optional[Path] = None, schema: Optional[Dict[str, Any]] = None
) -> List[str]:
    """Return a list of problems; empty means the snapshot is valid."""
    errors: List[str] = []
    validator = Draft202012Validator(schema or load_schema(), format_checker=_format_checker())
    for err in sorted(validator.iter_errors(snapshot), key=lambda e: list(e.absolute_path)):
        where = "/".join(str(p) for p in err.absolute_path) or "(root)"
        errors.append(f"schema: {where}: {err.message}")
    if errors:
        return errors  # the remaining checks assume the shape is right

    items = snapshot["items"]
    candidates = snapshot["candidates"]
    has_numbers = snapshot["category"]["metricFormat"] != "none"

    # Ranks
    ranks = [i["rank"] for i in items]
    if ranks and ranks[0] != 1:
        errors.append(f"ranks: first rank is {ranks[0]}, expected 1")
    if ranks != sorted(ranks):
        errors.append("ranks: items are not in rank order")
    if len(items) < LIST_SIZE:
        errors.append(f"ranks: {len(items)} items, expected at least {LIST_SIZE}")
    if has_numbers:
        values = [i["metricValue"] for i in items]
        if any(v is None for v in values):
            errors.append("ranks: an item has no metricValue but the list is ranked by numbers")
        else:
            if values != sorted(values, reverse=True):
                errors.append("ranks: numbers do not decrease down the list")
            expected = competition_ranks(values)
            for item, want in zip(items, expected):
                if item["rank"] != want:
                    errors.append(
                        f"ranks: {item['title']!r} has rank {item['rank']}, numbers give {want}"
                    )
                    break
            floor = values[-1] if values else None
            for cand in candidates:
                v = cand["metricValue"]
                if v is not None and floor is not None and v >= floor:
                    errors.append(
                        f"candidates: {cand['name']!r} ({v}) is not below #{items[-1]['rank']} ({floor})"
                    )
    else:
        expected_plain = list(range(1, len(items) + 1))
        if ranks != expected_plain:
            errors.append("ranks: a list with no numbers must run 1, 2, 3, ... with no ties")

    if len(candidates) < MIN_CANDIDATES:
        errors.append(f"candidates: {len(candidates)}, need at least {MIN_CANDIDATES}")

    # Names and aliases
    title_owner: Dict[str, str] = {}
    for item in items:
        norm = normalize_title(item["title"])
        if not norm:
            errors.append(f"titles: {item['title']!r} normalizes to an empty string")
        elif norm in title_owner:
            errors.append(f"titles: {item['title']!r} and {title_owner[norm]!r} normalize the same")
        else:
            title_owner[norm] = item["title"]
    alias_owner: Dict[str, str] = {}
    for item in items:
        for alias in item["aliases"]:
            norm = normalize_title(alias)
            if norm in alias_owner and alias_owner[norm] != item["title"]:
                errors.append(
                    f"aliases: {alias!r} is shared by {alias_owner[norm]!r} and {item['title']!r}"
                )
            alias_owner.setdefault(norm, item["title"])
            other = title_owner.get(norm)
            if other is not None and other != item["title"]:
                errors.append(f"aliases: {alias!r} of {item['title']!r} is the title of {other!r}")
    item_spellings = set(title_owner) | set(alias_owner)
    cand_seen = set()
    for cand in candidates:
        norm = normalize_title(cand["name"])
        if norm in item_spellings:
            errors.append(f"candidates: {cand['name']!r} matches an item's title or alias")
        if norm in cand_seen:
            errors.append(f"candidates: {cand['name']!r} appears twice")
        cand_seen.add(norm)

    # Review
    review = snapshot["review"]
    if has_numbers:
        want_ties = near_ties(items)
        if review["nearTies"] != want_ties:
            errors.append(f"review.nearTies: expected {want_ties}, found {review['nearTies']}")
    have_pairs = {frozenset(p) for p in review["fuzzyCollisions"]}
    for pair in find_fuzzy_collisions([(i["title"], i["aliases"]) for i in items]):
        if frozenset(pair) not in have_pairs:
            errors.append(f"review.fuzzyCollisions: missing {pair}")

    # Path
    if path is not None:
        slug = snapshot["category"]["slug"]
        if path.parent.name != slug:
            errors.append(f"path: directory {path.parent.name!r} does not match slug {slug!r}")
        if not re.match(r"^\d{4}-\d{2}-\d{2}\.json$", path.name):
            errors.append(f"path: file name {path.name!r} is not <YYYY-MM-DD>.json")
    return errors


def validate_file(path: Path, schema: Optional[Dict[str, Any]] = None) -> List[str]:
    try:
        with path.open(encoding="utf-8") as fh:
            snapshot = json.load(fh)
    except (OSError, json.JSONDecodeError) as exc:
        return [f"could not read: {exc}"]
    return validate_snapshot(snapshot, path=path, schema=schema)
