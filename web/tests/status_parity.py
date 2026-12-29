#!/usr/bin/env python3
"""Status parity test: generated manifest must match utils/progress.py exactly."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
ROOT = WEB.parent
MANIFEST = WEB / "src" / "data" / "solutions.json"
PROGRESS = ROOT / "utils" / "progress.py"


def load_progress():
    spec = importlib.util.spec_from_file_location("aoc_progress", PROGRESS)
    if spec is None or spec.loader is None:
        raise SystemExit(f"Could not load {PROGRESS}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def expected_status(p1: bool, p2: bool) -> str:
    if p1 and p2:
        return "open"
    if p1 or p2:
        return "cracked"
    return "sealed"


EXPECTED_LABELS = {
    "open": "Door open",
    "cracked": "Partially open",
    "sealed": "Still sealed",
}


def main() -> int:
    if not MANIFEST.exists():
        raise SystemExit(f"Missing manifest: {MANIFEST}. Run web/scripts/build-data.py first.")

    progress = load_progress()
    total = progress.extract_total_days()
    scanned = progress.scan_days(total)
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))

    errors: list[str] = []

    repo = manifest.get("repo", {})
    if manifest.get("schemaVersion") != 1:
        errors.append(f"Unexpected schemaVersion: {manifest.get('schemaVersion')!r}")
    if repo.get("totalDays") != total:
        errors.append(f"repo.totalDays={repo.get('totalDays')} != progress.py total {total}")

    days = manifest.get("days", [])
    if len(days) != total:
        errors.append(f"Manifest has {len(days)} days; progress.py expects {total}")

    done = 0
    stars = 0
    scripts = 0
    for expected, entry in zip(scanned, days):
        day = expected["day"]
        if entry.get("day") != day:
            errors.append(f"Day order mismatch: manifest has {entry.get('day')}, expected {day}")
            continue
        p1, p2 = bool(expected["p1"]), bool(expected["p2"])
        exp_complete = p1 and p2
        exp_stars = int(p1) + int(p2)
        exp_state = expected_status(p1, p2)
        if entry.get("p1") is not p1:
            errors.append(f"Day {day}: p1={entry.get('p1')} but progress.py says {p1}")
        if entry.get("p2") is not p2:
            errors.append(f"Day {day}: p2={entry.get('p2')} but progress.py says {p2}")
        if entry.get("complete") is not exp_complete:
            errors.append(f"Day {day}: complete={entry.get('complete')} expected {exp_complete}")
        if entry.get("status") != exp_state:
            errors.append(f"Day {day}: status={entry.get('status')!r} expected {exp_state!r}")
        if entry.get("statusLabel") != EXPECTED_LABELS[exp_state]:
            errors.append(
                f"Day {day}: statusLabel={entry.get('statusLabel')!r} "
                f"expected {EXPECTED_LABELS[exp_state]!r}"
            )
        if not isinstance(entry.get("title"), str) or not entry.get("title"):
            errors.append(f"Day {day}: missing official puzzle title")
        if entry.get("stars") != exp_stars:
            errors.append(f"Day {day}: stars={entry.get('stars')} expected {exp_stars}")

        expected_script_parts = [p for p, ok in ((1, p1), (2, p2)) if ok]
        actual_parts = sorted(s.get("part") for s in entry.get("scripts", []))
        if actual_parts != expected_script_parts:
            errors.append(
                f"Day {day}: script parts {actual_parts} != solved parts {expected_script_parts}"
            )

        # Input metadata must never carry raw puzzle input.
        input_info = entry.get("input", {})
        for forbidden in ("raw", "content", "text", "lines_text"):
            if forbidden in input_info:
                errors.append(f"Day {day}: input metadata exposes forbidden field {forbidden!r}")

        done += int(exp_complete)
        stars += exp_stars
        scripts += len(expected_script_parts)

    if repo.get("daysComplete") != done:
        errors.append(f"repo.daysComplete={repo.get('daysComplete')} expected {done}")
    if repo.get("starsEarned") != stars:
        errors.append(f"repo.starsEarned={repo.get('starsEarned')} expected {stars}")
    if repo.get("starsPossible") != total * 2:
        errors.append(f"repo.starsPossible={repo.get('starsPossible')} expected {total * 2}")
    if repo.get("scriptsCount") != scripts:
        errors.append(f"repo.scriptsCount={repo.get('scriptsCount')} expected {scripts}")

    if errors:
        print("FAIL status parity:", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1

    print(
        f"PASS status parity: {done}/{total} days, {stars}/{total * 2} stars, "
        f"{scripts} scripts match utils/progress.py"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
