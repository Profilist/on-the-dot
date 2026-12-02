"""Plan which snapshot runs on which date: content/schedule.json.

Rules:
- no two days in a row from the same family;
- a category does not repeat within 90 days;
- Monday to Wednesday get easier lists (difficulty <= 2 when any qualify);
  later in the week leans harder;
- every day gets a backup that satisfies the same rules against the plan as it
  stood when the day was planned (so its family may match the next day's). If
  a backup is ever used, re-plan the following days:
  ``python -m pipeline schedule --start <next day> --replan``;
- a warning when fewer than 30 days ahead are scheduled.

The database import of the plan is track A's job (its schedule command).
Categories that refresh daily (live numbers) are marked ``refresh: true``:
build a fresh snapshot about an hour before the puzzle goes live; ``snapshot``
is the latest existing file, the fallback if the refresh fails.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from . import REPO_ROOT, SNAPSHOTS_DIR

REPEAT_DAYS = 90
EASY_WEEKDAYS = (0, 1, 2)  # Monday..Wednesday
MAX_EASY_DIFFICULTY = 2
MIN_DAYS_AHEAD = 30
# Preferred difficulty per weekday (Mon=0): easy early, hardest at the weekend.
TARGET_DIFFICULTY = {0: 1, 1: 2, 2: 2, 3: 3, 4: 3, 5: 4, 6: 4}
WEEKDAY_NAMES = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
RESET_TZ = "America/New_York"


@dataclass(frozen=True)
class Option:
    slug: str
    family: str
    difficulty: int
    snapshot: str  # repo-relative path
    refresh: bool

    def to_json(self) -> Dict[str, Any]:
        return {
            "slug": self.slug,
            "family": self.family,
            "difficulty": self.difficulty,
            "snapshot": self.snapshot,
            "refresh": self.refresh,
        }


def current_puzzle_date(now: Optional[datetime] = None) -> date:
    """The New York date the live puzzle ends on (reset at 11:59 PM, DST-aware)."""
    from zoneinfo import ZoneInfo

    local = (now or datetime.now(timezone.utc)).astimezone(ZoneInfo(RESET_TZ))
    if (local.hour, local.minute) >= (23, 59):
        return local.date() + timedelta(days=1)
    return local.date()


def load_options(snapshots_dir: Path = SNAPSHOTS_DIR, refresh_slugs: Optional[set] = None) -> List[Option]:
    """One option per category: its latest snapshot file."""
    refresh_slugs = refresh_slugs or set()
    options = []
    if not snapshots_dir.exists():
        return options
    for slug_dir in sorted(p for p in snapshots_dir.iterdir() if p.is_dir()):
        files = sorted(slug_dir.glob("[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].json"))
        if not files:
            continue
        latest = files[-1]
        with latest.open(encoding="utf-8") as fh:
            cat = json.load(fh)["category"]
        try:
            rel = str(latest.resolve().relative_to(REPO_ROOT))
        except ValueError:
            rel = str(latest)
        options.append(
            Option(
                slug=cat["slug"],
                family=cat["family"],
                difficulty=int(cat["difficulty"]),
                snapshot=rel,
                refresh=cat["slug"] in refresh_slugs,
            )
        )
    return options


def _eligible(
    options: List[Option], day: date, plan: Dict[date, Dict[str, Any]], exclude_slug: Optional[str] = None
) -> List[Option]:
    neighbours = set()
    for nd in (day - timedelta(days=1), day + timedelta(days=1)):
        entry = plan.get(nd)
        if entry and entry.get("primary"):
            neighbours.add(entry["primary"]["family"])
    out = []
    for opt in options:
        if opt.slug == exclude_slug or opt.family in neighbours:
            continue
        clash = False
        for other_day, entry in plan.items():
            if other_day == day or not entry.get("primary"):
                continue
            if entry["primary"]["slug"] == opt.slug and abs((other_day - day).days) < REPEAT_DAYS:
                clash = True
                break
        if not clash:
            out.append(opt)
    return out


def _last_used(slug: str, plan: Dict[date, Dict[str, Any]], before: date) -> date:
    used = [d for d, e in plan.items() if d < before and e.get("primary") and e["primary"]["slug"] == slug]
    return max(used) if used else date.min


def _pick(candidates: List[Option], day: date, plan: Dict[date, Dict[str, Any]]) -> Tuple[Optional[Option], Optional[str]]:
    if not candidates:
        return None, None
    note = None
    weekday = day.weekday()
    if weekday in EASY_WEEKDAYS:
        easy = [o for o in candidates if o.difficulty <= MAX_EASY_DIFFICULTY]
        if easy:
            candidates = easy
        else:
            note = f"{day}: no list with difficulty <= {MAX_EASY_DIFFICULTY} available on a {WEEKDAY_NAMES[weekday]}"
    target = TARGET_DIFFICULTY[weekday]
    best = min(candidates, key=lambda o: (abs(o.difficulty - target), _last_used(o.slug, plan, day), o.slug))
    return best, note


def load_schedule(path: Path) -> Dict[date, Dict[str, Any]]:
    if not path.exists():
        return {}
    with path.open(encoding="utf-8") as fh:
        data = json.load(fh)
    return {date.fromisoformat(d["date"]): d for d in data.get("days", [])}


def plan_schedule(
    options: List[Option],
    start: date,
    days: int,
    existing: Optional[Dict[date, Dict[str, Any]]] = None,
    replan: bool = False,
    today: Optional[date] = None,
) -> Tuple[Dict[date, Dict[str, Any]], List[str]]:
    plan: Dict[date, Dict[str, Any]] = dict(existing or {})
    warnings: List[str] = []
    if replan:
        plan = {d: e for d, e in plan.items() if d < start}

    for offset in range(days):
        day = start + timedelta(days=offset)
        if day in plan and plan[day].get("primary"):
            continue
        primary, note = _pick(_eligible(options, day, plan), day, plan)
        if note:
            warnings.append(note)
        if primary is None:
            warnings.append(
                f"{day}: no category fits (family spacing, {REPEAT_DAYS}-day repeat rule); "
                f"stopped planning. Add more snapshots to content/snapshots/."
            )
            break
        entry: Dict[str, Any] = {
            "date": day.isoformat(),
            "weekday": WEEKDAY_NAMES[day.weekday()],
            "primary": primary.to_json(),
            "backup": None,
        }
        plan[day] = entry
        backup, _ = _pick(_eligible(options, day, plan, exclude_slug=primary.slug), day, plan)
        if backup is None:
            warnings.append(f"{day}: no backup category fits the rules")
        else:
            entry["backup"] = backup.to_json()

    today = today or current_puzzle_date()
    ahead = 0
    cursor = today + timedelta(days=1)
    while cursor in plan and plan[cursor].get("primary"):
        ahead += 1
        cursor += timedelta(days=1)
    if ahead < MIN_DAYS_AHEAD:
        warnings.append(
            f"only {ahead} day(s) scheduled ahead of {today} (want at least {MIN_DAYS_AHEAD}); "
            "add categories or snapshots"
        )
    return plan, warnings


def write_schedule(plan: Dict[date, Dict[str, Any]], warnings: List[str], path: Path, now: Optional[datetime] = None) -> None:
    now = now or datetime.now(timezone.utc)
    doc = {
        "generatedAt": now.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "rules": {
            "repeatDays": REPEAT_DAYS,
            "noSameFamilyOnConsecutiveDays": True,
            "easyWeekdays": [WEEKDAY_NAMES[d] for d in EASY_WEEKDAYS],
            "maxEasyDifficulty": MAX_EASY_DIFFICULTY,
            "minDaysAhead": MIN_DAYS_AHEAD,
        },
        "days": [plan[d] for d in sorted(plan)],
        "warnings": warnings,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
