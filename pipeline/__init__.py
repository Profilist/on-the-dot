"""On The Dot content pipeline.

Gathers candidates, fetches their numbers from official APIs, ranks them and
writes frozen snapshots to content/snapshots/<slug>/<YYYY-MM-DD>.json.
See pipeline/README.md.
"""
from __future__ import annotations

from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent
REPO_ROOT = PIPELINE_DIR.parent
CONTENT_DIR = REPO_ROOT / "content"
SNAPSHOTS_DIR = CONTENT_DIR / "snapshots"
SCHEMA_PATH = CONTENT_DIR / "snapshot.schema.json"
SCHEDULE_PATH = CONTENT_DIR / "schedule.json"
SEEDS_DIR = PIPELINE_DIR / "seeds"

LIST_SIZE = 100
MIN_CANDIDATES = 50
NEAR_TIE_RANKS = (85, 100)
NEAR_TIE_PERCENT = 1.0
