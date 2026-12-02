from __future__ import annotations

from typing import Dict, List, Optional, Sequence

from pipeline.adapters.base import Adapter, Candidate, CategoryMeta


class FakeAdapter(Adapter):
    meta = CategoryMeta(
        slug="fake-list",
        display_name="Fake list",
        family="test",
        metric_label="points",
        metric_format="count",
        difficulty=2,
        sources=("https://example.com/source",),
    )

    def __init__(self, entries: Sequence[tuple], meta: Optional[CategoryMeta] = None):
        # entries: (name, value, aliases)
        self.entries = list(entries)
        if meta is not None:
            self.meta = meta

    def candidates(self) -> List[Candidate]:
        return [Candidate(key=f"k{i}", name=e[0], aliases=list(e[2]) if len(e) > 2 else []) for i, e in enumerate(self.entries)]

    def fetch_metrics(self, candidates) -> Dict[str, Optional[float]]:
        values = {f"k{i}": e[1] for i, e in enumerate(self.entries)}
        return {c.key: values.get(c.key) for c in candidates}


WORDS = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet",
         "kilo", "lima", "mike", "november", "oscar", "papa", "quebec", "romeo", "sierra", "tango"]


def synthetic_entries(n: int = 170, start: int = 10_000_000) -> List[tuple]:
    """n distinct names; each value is 3% below the last, so no near ties."""
    out = []
    value = float(start)
    for i in range(n):
        name = f"{WORDS[i % 20].title()} {WORDS[(i // 20) % 20].title()} {i}"
        out.append((name, int(value), []))
        value *= 0.97
    return out
