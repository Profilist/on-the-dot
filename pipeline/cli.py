"""Command line: python -m pipeline <command> ...

  list                         categories with an adapter, and snapshot counts
  build <slug> [options]       gather -> fetch -> rank -> validate -> write
  validate [files...]          validate snapshots (default: all of content/snapshots)
  schedule [options]           write content/schedule.json
  seed <slug>                  add new chart entries to an adapter's seed file
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import List, Optional

from . import SCHEDULE_PATH, SNAPSHOTS_DIR
from .adapters import ADAPTERS, HOST_INTERVALS, AdapterError
from .builder import build_snapshot, snapshot_path, write_snapshot
from .cassette import RecordingHttp, ReplayHttp
from .http import PoliteHttp
from .scheduler import current_puzzle_date, load_options, load_schedule, plan_schedule, write_schedule
from .validate import load_schema, validate_file, validate_snapshot

log = logging.getLogger("pipeline")


def _http(args):
    if getattr(args, "replay", None):
        return ReplayHttp.load(Path(args.replay))
    http = PoliteHttp(per_host_interval=HOST_INTERVALS)
    if getattr(args, "record", None):
        return RecordingHttp(http, Path(args.record))
    return http


def cmd_list(args) -> int:
    for slug, cls in sorted(ADAPTERS.items()):
        meta = cls.meta
        files = sorted((SNAPSHOTS_DIR / slug).glob("*.json")) if (SNAPSHOTS_DIR / slug).exists() else []
        latest = files[-1].name if files else "-"
        print(f"{slug:24} family={meta.family:10} difficulty={meta.difficulty} snapshots={len(files)} latest={latest}")
    return 0


def cmd_build(args) -> int:
    cls = ADAPTERS.get(args.slug)
    if cls is None:
        print(f"unknown category {args.slug!r}; known: {', '.join(sorted(ADAPTERS))}", file=sys.stderr)
        return 2
    http = _http(args)
    try:
        adapter = cls(http)
        as_of = datetime.fromisoformat(args.as_of.replace("Z", "+00:00")) if args.as_of else None
        snapshot, report = build_snapshot(adapter, as_of=as_of)
    except AdapterError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    finally:
        if isinstance(http, RecordingHttp):
            http.save()
            print(f"recorded {len(http.tape)} responses to {http.path}", file=sys.stderr)

    for note in report.notes:
        log.info(note)
    root = Path(args.out) if args.out else SNAPSHOTS_DIR
    path = snapshot_path(snapshot, root=root, date=args.date)
    errors = validate_snapshot(snapshot, path=path)
    items = snapshot["items"]
    print(
        f"{args.slug}: pool {report.pool_size}, with numbers {report.with_metric}, "
        f"list {len(items)}, candidates {len(snapshot['candidates'])}"
    )
    print(f"  #1   {items[0]['title']} ({items[0]['metricValue']})")
    print(f"  #{items[-1]['rank']:<3} {items[-1]['title']} ({items[-1]['metricValue']})")
    print(f"  near ties: {snapshot['review']['nearTies'] or 'none'}")
    print(f"  fuzzy collisions: {snapshot['review']['fuzzyCollisions'] or 'none'}")
    if errors:
        print("validation failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        if not args.force:
            return 1
    if args.dry_run:
        print("dry run: not written")
        return 0 if not errors else 1
    write_snapshot(snapshot, path)
    print(f"wrote {path}")
    return 0 if not errors else 1


def cmd_validate(args) -> int:
    paths: List[Path] = [Path(p) for p in args.files] or sorted(SNAPSHOTS_DIR.glob("*/*.json"))
    if not paths:
        print("no snapshots to validate")
        return 0
    schema = load_schema()
    bad = 0
    for path in paths:
        errors = validate_file(path, schema=schema)
        if errors:
            bad += 1
            print(f"FAIL {path}")
            for err in errors:
                print(f"  - {err}")
        else:
            print(f"ok   {path}")
    return 1 if bad else 0


def cmd_schedule(args) -> int:
    refresh = {slug for slug, cls in ADAPTERS.items() if cls.meta.refresh_daily}
    options = load_options(refresh_slugs=refresh)
    if not options:
        print("no snapshots in content/snapshots; nothing to schedule", file=sys.stderr)
        return 1
    today = current_puzzle_date()
    start = date.fromisoformat(args.start) if args.start else date.fromordinal(today.toordinal() + 1)
    out = Path(args.out) if args.out else SCHEDULE_PATH
    existing = load_schedule(out)
    plan, warnings = plan_schedule(options, start, args.days, existing=existing, replan=args.replan, today=today)
    write_schedule(plan, warnings, out)
    print(f"wrote {out}: {len(plan)} day(s), {len(options)} categor{'y' if len(options) == 1 else 'ies'}")
    for w in warnings:
        print(f"warning: {w}", file=sys.stderr)
    return 0


def cmd_seed(args) -> int:
    cls = ADAPTERS.get(args.slug)
    if cls is None or not hasattr(cls, "refresh_seed"):
        print(f"{args.slug!r} has no seed refresh", file=sys.stderr)
        return 2
    result = cls(_http(args)).refresh_seed()
    print(json.dumps(result))
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m pipeline", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-v", "--verbose", action="store_true")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("list").set_defaults(func=cmd_list)

    b = sub.add_parser("build", help="build one snapshot")
    b.add_argument("slug")
    b.add_argument("--date", help="file date YYYY-MM-DD (default: asOf's UTC date)")
    b.add_argument("--as-of", help="override asOf (ISO 8601), e.g. when replaying a cassette")
    b.add_argument("--out", help="snapshots root (default content/snapshots)")
    b.add_argument("--dry-run", action="store_true", help="build and validate, write nothing")
    b.add_argument("--force", action="store_true", help="write even if validation fails")
    b.add_argument("--record", metavar="CASSETTE", help="save every HTTP response to this JSON file")
    b.add_argument("--replay", metavar="CASSETTE", help="use recorded responses instead of the network")
    b.set_defaults(func=cmd_build)

    v = sub.add_parser("validate", help="validate snapshot files")
    v.add_argument("files", nargs="*")
    v.set_defaults(func=cmd_validate)

    s = sub.add_parser("schedule", help="plan dates -> snapshots")
    s.add_argument("--start", help="first date to plan (default: tomorrow's puzzle date)")
    s.add_argument("--days", type=int, default=60)
    s.add_argument("--replan", action="store_true", help="discard planned days from --start on")
    s.add_argument("--out", help="plan file (default content/schedule.json)")
    s.set_defaults(func=cmd_schedule)

    sd = sub.add_parser("seed", help="refresh an adapter's seed file from its charts")
    sd.add_argument("slug")
    sd.set_defaults(func=cmd_seed)

    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO if args.verbose else logging.WARNING, format="%(levelname)s %(message)s")
    return args.func(args)
