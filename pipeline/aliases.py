"""Alias handling.

Aliases start from the candidate source (seed files carry hand-written ones).
An optional drafting step can propose more, for example an LLM asked for common
nicknames and spellings. It is a hook only: nothing here calls an LLM API.

Whatever drafts aliases, the builder then cleans them: an alias equal to the
title is dropped, and an alias that would point at two items (or at another
item's title) is removed from every item and reported, so validation's
"no shared alias" rule always holds on what is written.
"""
from __future__ import annotations

from typing import Dict, List, Optional, Protocol, Sequence

from .text import normalize_title


class AliasDrafter(Protocol):
    def draft(self, category_display_name: str, titles: Sequence[str]) -> Dict[str, List[str]]:
        """Return {title: [proposed aliases]} for some or all titles."""
        ...


class NoAliasDrafter:
    def draft(self, category_display_name: str, titles: Sequence[str]) -> Dict[str, List[str]]:
        return {}


def merge_aliases(
    titles: Sequence[str],
    source_aliases: Dict[str, List[str]],
    drafted: Optional[Dict[str, List[str]]] = None,
) -> "tuple[Dict[str, List[str]], List[str]]":
    """Combine source and drafted aliases, then drop anything ambiguous.

    Returns (aliases per title, human-readable notes about what was dropped).
    """
    drafted = drafted or {}
    notes: List[str] = []
    per_title: Dict[str, List[str]] = {}
    for title in titles:
        seen = {normalize_title(title)}
        kept: List[str] = []
        for alias in list(source_aliases.get(title, [])) + list(drafted.get(title, [])):
            alias = alias.strip()
            norm = normalize_title(alias)
            if not alias or not norm or norm in seen:
                continue
            seen.add(norm)
            kept.append(alias)
        per_title[title] = kept

    title_norms = {normalize_title(t): t for t in titles}
    owners: Dict[str, set] = {}
    for title, aliases in per_title.items():
        for alias in aliases:
            owners.setdefault(normalize_title(alias), set()).add(title)

    banned = set()
    for norm, who in owners.items():
        other_title = title_norms.get(norm)
        if len(who) > 1:
            banned.add(norm)
            notes.append(f"alias {norm!r} dropped: shared by {sorted(who)}")
        elif other_title is not None and other_title not in who:
            banned.add(norm)
            notes.append(f"alias {norm!r} dropped from {sorted(who)}: it is the title of {other_title!r}")

    cleaned = {
        title: [a for a in aliases if normalize_title(a) not in banned] for title, aliases in per_title.items()
    }
    return cleaned, notes
