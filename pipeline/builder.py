"""Shared builder: candidates + numbers -> ranked, validated snapshot JSON."""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from . import LIST_SIZE, MIN_CANDIDATES, NEAR_TIE_PERCENT, NEAR_TIE_RANKS, SNAPSHOTS_DIR
from .adapters.base import Adapter, AdapterError, Candidate
from .aliases import AliasDrafter, NoAliasDrafter, merge_aliases
from .text import find_fuzzy_collisions, normalize_title, spelling_key

log = logging.getLogger(__name__)


@dataclass
class BuildReport:
    pool_size: int = 0
    with_metric: int = 0
    notes: List[str] = field(default_factory=list)


def competition_ranks(values: Sequence[float]) -> List[int]:
    """Ranks for values already sorted high to low: ties share a rank (1, 2, 2, 4)."""
    ranks: List[int] = []
    for i, value in enumerate(values):
        if i > 0 and value == values[i - 1]:
            ranks.append(ranks[-1])
        else:
            ranks.append(i + 1)
    return ranks


def near_ties(items: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Adjacent ranked items in 85-100 whose numbers differ by under 1%."""
    lo, hi = NEAR_TIE_RANKS
    out: List[Dict[str, Any]] = []
    for a, b in zip(items, items[1:]):
        if not (lo <= a["rank"] <= hi and lo <= b["rank"] <= hi):
            continue
        va, vb = a["metricValue"], b["metricValue"]
        if va is None or vb is None:
            continue
        if va == 0:
            gap = 0.0
        else:
            gap = (va - vb) / va * 100.0
        if gap < NEAR_TIE_PERCENT:
            out.append({"ranks": [a["rank"], b["rank"]], "gapPercent": round(gap, 3)})
    return out


def _clean_number(value: float) -> float:
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def iso_utc(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def build_snapshot(
    adapter: Adapter,
    as_of: Optional[datetime] = None,
    drafter: Optional[AliasDrafter] = None,
    candidates: Optional[Sequence[Candidate]] = None,
) -> Tuple[Dict[str, Any], BuildReport]:
    report = BuildReport()
    meta = adapter.meta
    pool = list(candidates) if candidates is not None else adapter.candidates()

    # Dedupe by key, then by normalized name (two entries that normalize the
    # same could never be told apart by a guess).
    by_key: Dict[str, Candidate] = {}
    for cand in pool:
        if cand.key in by_key:
            continue
        by_key[cand.key] = cand
    pool = list(by_key.values())
    report.pool_size = len(pool)

    as_of = as_of or datetime.now(timezone.utc)
    metrics = adapter.fetch_metrics(pool)

    measured: List[Tuple[Candidate, float]] = []
    for cand in pool:
        value = metrics.get(cand.key)
        if value is None:
            report.notes.append(f"no number for {cand.name!r} ({cand.key}); dropped")
            continue
        measured.append((cand, _clean_number(value)))

    measured.sort(key=lambda cv: (-cv[1], normalize_title(cv[0].name), cv[0].key))
    seen_names: Dict[str, Candidate] = {}
    unique: List[Tuple[Candidate, float]] = []
    for cand, value in measured:
        norm = spelling_key(cand.name)
        if not norm:
            report.notes.append(f"{cand.key}: name {cand.name!r} normalizes to nothing; dropped")
            continue
        if norm in seen_names:
            report.notes.append(
                f"{cand.name!r} ({cand.key}) normalizes like {seen_names[norm].name!r}; kept the higher one"
            )
            continue
        seen_names[norm] = cand
        unique.append((cand, value))
    report.with_metric = len(unique)

    ranks = competition_ranks([v for _, v in unique])
    ranked = [(c, v, r) for (c, v), r in zip(unique, ranks) if r <= LIST_SIZE]
    off_list = [(c, v) for (c, v), r in zip(unique, ranks) if r > LIST_SIZE]

    if len(ranked) < LIST_SIZE:
        raise AdapterError(
            f"{meta.slug}: only {len(ranked)} entries have numbers; need {LIST_SIZE} for the list"
        )
    if len(off_list) < MIN_CANDIDATES:
        raise AdapterError(
            f"{meta.slug}: only {len(off_list)} off-list candidates; need at least {MIN_CANDIDATES}. "
            "Add more names to the seed file."
        )

    titles = [c.name for c, _, _ in ranked]
    drafter = drafter or NoAliasDrafter()
    drafted = drafter.draft(meta.display_name, titles)
    aliases, alias_notes = merge_aliases(titles, {c.name: c.aliases for c, _, _ in ranked}, drafted)
    report.notes.extend(alias_notes)

    # An alias that is exactly an off-list candidate's name would make that
    # guess ambiguous (hit or clean miss?). The candidate wins; drop the alias.
    off_norms = {spelling_key(c.name) for c, _ in off_list}
    for title in titles:
        keep = []
        for alias in aliases[title]:
            if spelling_key(alias) in off_norms:
                report.notes.append(f"alias {alias!r} of {title!r} dropped: it is an off-list candidate")
            else:
                keep.append(alias)
        aliases[title] = keep

    items = [
        {"rank": r, "title": c.name, "metricValue": v, "aliases": aliases[c.name]} for c, v, r in ranked
    ]
    snapshot: Dict[str, Any] = {
        "category": meta.to_json(),
        "asOf": iso_utc(as_of),
        "sources": list(meta.sources),
        "items": items,
        "candidates": [{"name": c.name, "metricValue": v} for c, v in off_list],
    }
    clue = adapter.anchor_clue()
    if clue:
        snapshot["anchorClue"] = clue
    snapshot["review"] = {
        "nearTies": near_ties(items),
        "fuzzyCollisions": find_fuzzy_collisions([(i["title"], i["aliases"]) for i in items]),
        "approvedBy": None,
    }
    return snapshot, report


def snapshot_path(snapshot: Dict[str, Any], root: Path = SNAPSHOTS_DIR, date: Optional[str] = None) -> Path:
    """content/snapshots/<slug>/<YYYY-MM-DD>.json, dated by asOf in UTC.

    Fetching about an hour before the 11:59 PM New York reset lands on the
    next UTC day, which is the puzzle date the snapshot is for.
    """
    day = date or snapshot["asOf"][:10]
    return root / snapshot["category"]["slug"] / f"{day}.json"


def write_snapshot(snapshot: Dict[str, Any], path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        json.dump(snapshot, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    return path
