#!/usr/bin/env python3

"""aoc - tiny launcher to run AoC solution files.

Usage:
  uv run aoc DAY PART            (e.g. uv run aoc 5 2)
  uv run aoc DAY-PART            (e.g. uv run aoc 5-2)
  uv run aoc DAY PART [ARGS...]  (e.g. uv run aoc 5 2 arg1 arg2)
  uv run aoc time DAY PART       (e.g. uv run aoc time 5 2) — show execution time

Runs: Day <DAY>/<DAY>-<PART>.py using the project's Python.
"""

import re
import subprocess
import sys
from pathlib import Path


def main() -> None:
    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parent

    if len(sys.argv) < 2:
        print("aoc - tiny launcher to run AoC solution files", file=sys.stderr)
        print(file=sys.stderr)
        print(__doc__, file=sys.stderr)
        sys.exit(1)

    timed = sys.argv[1] == "time"
    if timed:
        sys.argv.pop(1)

    # Parse: "5-2" or "5 2"
    m = re.match(r"^(\d{1,2})-(\d{1,2})$", sys.argv[1])
    if m:
        day, part = m.groups()
        args = sys.argv[2:]
    elif len(sys.argv) >= 3:
        day, part = sys.argv[1], sys.argv[2]
        args = sys.argv[3:]
    else:
        print("ERROR: Invalid argument format.", file=sys.stderr)
        print(file=sys.stderr)
        print(__doc__, file=sys.stderr)
        sys.exit(1)

    if not (day.isdigit() and part.isdigit()):
        print("ERROR: DAY and PART must be numbers.", file=sys.stderr)
        sys.exit(2)

    day_n, part_n = int(day), int(part)

    if not (1 <= day_n <= 31 and 1 <= part_n <= 2):
        print("ERROR: DAY must be 1..31 and PART must be 1 or 2.", file=sys.stderr)
        sys.exit(2)

    script_path = repo_root / f"Day {day_n}" / f"{day_n}-{part_n}.py"

    if not script_path.exists():
        print(f"ERROR: Script {day_n}-{part_n}.py not found.", file=sys.stderr)
        sys.exit(3)

    cmd = [sys.executable, str(script_path)] + args

    if timed:
        cmd = ["/usr/bin/time", "-p"] + cmd
        result = subprocess.run(cmd, capture_output=True, text=True)
        sys.stdout.write(result.stdout)
        sys.stderr.write(f"\033[93m{result.stderr}\033[0m")
    else:
        result = subprocess.run(cmd)
    sys.exit(result.returncode)


if __name__ == "__main__":
    main()