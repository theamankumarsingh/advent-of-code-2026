#!/usr/bin/env python3

"""day utility.

Behavior:
- ALWAYS works relative to the repository root (even if run from another directory).
- Uses an internal default template for generated part files.
- Creates missing files only (does NOT overwrite).

Usage:
  uv run day       -> create today's Day <n>
  uv run day 5     -> create Day 5

Creates (if missing):
  Day N/
    N-input.txt
    N-1.py
    N-2.py

Uses America/New_York timezone.
"""

from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import sys

BASE = Path(__file__).resolve().parent.parent

DEFAULT_TEMPLATE = """#!/usr/bin/env python3

\"\"\"Day {day} - Part {part}\"\"\"

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f\"{day}-input.txt\").read_text().splitlines()

def solve(lines):
    # TODO: implement {day}-{part} solution
    return None

if __name__ == '__main__':
    print(solve(read_input()))
"""

def err(msg: str) -> None:
    sys.stderr.write(f"\033[93m{msg}\033[0m\n")

def make_day(n: int) -> int:
    if not (1 <= n <= 31):
        err("Day must be between 1 and 31 (inclusive).")
        sys.exit(2)

    d = BASE / f"Day {n}"
    d.mkdir(parents=True, exist_ok=True)
    created = []
    skipped = []

    p1 = d / f"{n}-1.py"
    p2 = d / f"{n}-2.py"
    p_input = d / f"{n}-input.txt"

    # Part 1 (create if missing)
    if not p1.exists():
        p1.write_text(DEFAULT_TEMPLATE.format(day=n, part=1))
        try:
            p1.chmod(0o755)
        except Exception:
            pass
        created.append(p1)
    else:
        skipped.append(p1)

    # Part 2 (create if missing)
    if not p2.exists():
        p2.write_text(DEFAULT_TEMPLATE.format(day=n, part=2))
        try:
            p2.chmod(0o755)
        except Exception:
            pass
        created.append(p2)
    else:
        skipped.append(p2)

    # Create empty input file (if missing)
    if not p_input.exists():
        p_input.touch()
        created.append(p_input)
    else:
        skipped.append(p_input)

    return created, skipped

def parse_arg():
    if len(sys.argv) <= 1:
        return None
    try:
        return int(sys.argv[1])
    except ValueError:
        err("Argument must be an between integer 1 and 31 (inclusive).")
        sys.exit(2)

def main():
    arg = parse_arg()
    today = datetime.now(tz=ZoneInfo("America/New_York"))
    day = arg if arg is not None else today.day
    created, skipped = make_day(day)

    for p in created:
        print(p.relative_to(BASE))

    for p in skipped:
        err(f"{p.relative_to(BASE)} already exists.")

if __name__ == '__main__':
    main()