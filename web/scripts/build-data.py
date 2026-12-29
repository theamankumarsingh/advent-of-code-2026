#!/usr/bin/env python3
"""Build the website's authoritative data manifest from the repository files.

This script is the bridge between the Python Advent of Code repo and the
static Astro site. It:

1. Applies the exact solved/not-solved rules from ``utils/progress.py``.
2. Collects input statistics, git metadata and code; raw inputs are written
   separately for the local browser runner only.
3. Runs solved scripts with the repo's ``.venv`` Python, caching results by a
   content hash of script + input + command.
4. Emits ``src/data/solutions.json``, ``questions.json`` and ``runner.json``.

Usage:
    python3 web/scripts/build-data.py
    python3 web/scripts/build-data.py --force
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import json
import re
import subprocess
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web"
DATA_DIR = WEB / "src" / "data"
CACHE_PATH = WEB / "verification-cache.json"
SOLUTIONS_PATH = DATA_DIR / "solutions.json"
QUESTIONS_TXT = ROOT / "questions.txt"
QUESTIONS_PATH = DATA_DIR / "questions.json"
RUNNER_PATH = DATA_DIR / "runner.json"
AST_SKIP_FIELDS = {
    "annotation",
    "ctx",
    "defaults",
    "is_async",
    "kw_defaults",
    "kwarg",
    "kwonlyargs",
    "posonlyargs",
    "returns",
    "type_comment",
    "type_params",
    "vararg",
}

REPO_URL = "https://github.com/theamankumarsingh/advent-of-code-2026"
FAST_TIMEOUT_SECONDS = 10
BROWSER_SLOW_PARTS = {(3, 2)}
SCHEMA_VERSION = 1


def run_git(*args: str) -> str:
    proc = subprocess.run(
        ["git", "-C", str(ROOT), *args],
        capture_output=True,
        text=True,
        check=False,
    )
    return proc.stdout.strip() if proc.returncode == 0 else ""


def utc_now() -> str:
    return (
        datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def extract_total_days() -> int:
    """Mirror utils/progress.py: read total days from ``**<N> Days**``."""
    readme = ROOT / "README.md"
    text = readme.read_text(encoding="utf-8")
    match = re.search(r"\*\*\s*(\d+)\s+Days\s*\*\*", text)
    if not match:
        raise SystemExit("Could not find pattern '**<N> Days**' in README.md")
    return int(match.group(1))


def part_solved(day: int, part: int) -> bool:
    """Exact same rule as utils/progress.py."""
    path = ROOT / f"Day {day}" / f"{day}-{part}.py"
    if not path.exists():
        return False
    todo_re = re.compile(
        rf"^\s*#\s*TODO:\s*implement\s*{day}-{part}\s*solution\s*$", re.IGNORECASE
    )
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            if todo_re.match(line):
                return False
    except Exception:
        return False
    return True


def pick_python() -> tuple[str, str]:
    candidates = [
        ROOT / ".venv" / "bin" / "python",
        ROOT / ".venv" / "Scripts" / "python.exe",
    ]
    for candidate in candidates:
        if candidate.exists():
            python = str(candidate)
            break
    else:
        python = sys.executable
    version = subprocess.check_output(
        [python, "--version"], text=True
    ).strip().split()[-1]
    return python, version


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def cache_key(
    script_bytes: bytes,
    input_bytes: bytes,
    command: str,
) -> str:
    digest = hashlib.sha256()
    for chunk in (
        script_bytes,
        b"\x00",
        input_bytes,
        b"\x00",
        command.encode("utf-8"),
    ):
        digest.update(chunk)
    return digest.hexdigest()


def load_cache() -> dict:
    if CACHE_PATH.exists():
        try:
            data = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
            if isinstance(data.get("entries"), dict):
                return data
        except Exception:
            pass
    return {"schemaVersion": SCHEMA_VERSION, "entries": {}}


def save_cache(cache: dict) -> None:
    CACHE_PATH.write_text(
        json.dumps(cache, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def verify_part(
    *,
    day: int,
    part: int,
    python: str,
    python_version: str,
    cache: dict,
    force: bool,
) -> dict:
    script_rel = f"Day {day}/{day}-{part}.py"
    script_path = ROOT / script_rel
    input_path = ROOT / f"Day {day}" / f"{day}-input.txt"
    script_bytes = script_path.read_bytes()
    input_bytes = input_path.read_bytes() if input_path.exists() else b""
    command = f"uv run aoc {day} {part}"
    key = cache_key(script_bytes, input_bytes, command)

    cached = cache["entries"].get(key)

    if force or cached is None:
        started = time.perf_counter()
        try:
            proc = subprocess.run(
                [python, str(script_path)],
                cwd=ROOT,
                capture_output=True,
                text=True,
                timeout=FAST_TIMEOUT_SECONDS,
            )
            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            if proc.returncode == 0:
                entry = {
                    "cacheKey": key,
                    "command": command,
                    "output": proc.stdout.strip(),
                    "elapsedMs": elapsed_ms,
                    "exitCode": proc.returncode,
                    "verifiedAt": utc_now(),
                    "verifiedAtCommit": run_git("rev-parse", "HEAD"),
                    "pythonVersion": python_version,
                }
                if proc.stderr.strip():
                    entry["stderr"] = proc.stderr.strip()[:2000]
                cache["entries"][key] = entry
                cached = entry
            else:
                return {
                    "status": "error",
                    "output": proc.stdout.strip(),
                    "elapsedMs": elapsed_ms,
                    "exitCode": proc.returncode,
                    "command": command,
                    "pythonVersion": python_version,
                    "error": (proc.stderr.strip() or f"exit code {proc.returncode}")[:500],
                }
        except subprocess.TimeoutExpired:
            return {
                "status": "timeout",
                "output": None,
                "elapsedMs": round((time.perf_counter() - started) * 1000, 2),
                "exitCode": None,
                "command": command,
                "pythonVersion": python_version,
                "error": f"Timed out after {FAST_TIMEOUT_SECONDS}s",
            }

    return {
        "status": "verified",
        "output": cached.get("output", ""),
        "elapsedMs": cached.get("elapsedMs"),
        "exitCode": cached.get("exitCode", 0),
        "command": cached.get("command", command),
        "verifiedAt": cached.get("verifiedAt"),
        "verifiedAtCommit": cached.get("verifiedAtCommit", ""),
        "pythonVersion": cached.get("pythonVersion", python_version),
        "cacheKey": key,
    }


def input_stats(day: int) -> dict:
    path = ROOT / f"Day {day}" / f"{day}-input.txt"
    if not path.exists():
        return {"exists": False, "path": None, "metrics": []}

    raw = path.read_bytes()
    text = raw.decode("utf-8", errors="replace")
    lines = text.splitlines()
    widths = [len(line) for line in lines]
    chars = sorted(set(ch for ch in text if ch not in "\r\n"))
    digits_only = bool(chars) and all(ch.isdigit() for ch in chars)
    if digits_only:
        charset_desc = f"digits ({chars[0]}–{chars[-1]})"
    elif set(chars) <= {"#", "."}:
        labels = []
        if "#" in chars:
            labels.append("trees (#)")
        if "." in chars:
            labels.append("open ground (.)")
        charset_desc = " and ".join(labels) or "empty"
    elif set(chars) <= {"?", "b", "g", "o", "r", "v", "y"}:
        letters = ", ".join(c for c in chars if c != "?")
        charset_desc = "? + " + letters if letters else "?"
    elif set(chars) <= set("0123456789,-"):
        parts = []
        if any(c.isdigit() for c in chars):
            parts.append("digits (0–9)")
        if "," in chars:
            parts.append("comma")
        if "-" in chars:
            parts.append("hyphen")
        charset_desc = ", ".join(parts) or "punctuation"
    elif len(chars) <= 12:
        if all(c.isalnum() for c in chars):
            charset_desc = "letters " + ", ".join(chars)
        else:
            charset_desc = " ".join(chars)
    else:
        charset_desc = f"{len(chars)} distinct characters"

    metrics: list[dict[str, str]] = []

    def add(label: str, value: object) -> None:
        metrics.append({"label": label, "value": str(value)})

    if day == 1:
        numbers = [int(line) for line in lines if line.strip()]
        add("Distinct values", len(set(numbers)))
        add("Value range", f"{min(numbers)}–{max(numbers)}")
        shape = f"{len(lines):,} lines of integers"
    elif day == 2:
        program = lines[0].strip() if lines else ""
        counts = Counter(program)
        add("Program length", f"{len(program):,} moves")
        add("Colours", ", ".join(sorted(counts)))
        add(
            "Colour counts",
            " · ".join(f"{c} {counts[c]}" for c in sorted(counts)),
        )
        shape = f"1 line of {len(program):,} rotor moves"
    elif day == 3:
        rows = len(lines)
        cols = len(lines[0]) if lines else 0
        trees = sum(line.count("#") for line in lines)
        add("Grid", f"{rows} × {cols}")
        add("Trees (#)", f"{trees:,}")
        add("Open ground (.)", f"{rows * cols - trees:,}")
        shape = f"{rows} × {cols} grid of trees and open ground"
    elif day == 4:
        total = sum(widths)
        add("Rows", f"{len(lines):,}")
        add("Cells", f"{total:,}")
        add("Row width", f"{min(widths)}–{max(widths)}")
        add("Alphabet", "? + " + ", ".join(c for c in chars if c != "?"))
        shape = f"{len(lines):,} short rows, {total:,} cells total"
    elif day == 5:
        tokens = lines[0].split() if lines else []
        add("Button tokens", len(tokens))
        add("Sequences tried", "9 + 81 + 729 = 819")
        add("Operations", "append, bksp, oct, replace, /, *")
        shape = f"1 line of {len(tokens)} button tokens"
    elif day == 6:
        pairs = 0
        unique_names: set[str] = set()
        max_fanout = 0
        for line in lines:
            if "-" not in line:
                continue
            pairs += 1
            left, right = line.split("-", 1)
            ends = right.split(",")
            unique_names.add(left)
            unique_names.update(ends)
            left_fan = 1
            right_fan = len(ends)
            max_fanout = max(max_fanout, left_fan + right_fan)
        add("Connections", f"{pairs:,}")
        add("Unique node names", f"{len(unique_names):,}")
        add("Largest listed group", max_fanout)
        shape = f"{len(lines):,} lines of node connections"
    elif day == 7:
        parsed = parse_day7()
        add("Statements", f"{parsed['statements']:,}")
        add("Unique names", f"{parsed['unique_names']:,}")
        add(
            "Relations",
            f"at ×{parsed['kinds']['at']} · from ×{parsed['kinds']['from']} · between ×{parsed['kinds']['between']}",
        )
        add("Dependency network", f"{parsed['closure_count']} nodes · {parsed['max_level'] + 1} levels")
        shape = f"{len(lines):,} coordinate relation statements"
    elif day == 8:
        info = parse_day8()
        add("Seed length", len(info["seed"]))
        add("Requested slice", f"chars {info['startLabel']:,}–{info['startLabel'] + info['length'] - 1:,}")
        add("Expansion steps", info["steps"])
        add("Expanded length", f"{info['finalLength']:,} chars")
        shape = "3 lines of seed and slice instructions"
    else:
        shape = f"{len(lines):,} lines"

    if lines:
        if len(set(widths)) == 1 and len(lines) > 1:
            dimensions = f"{len(lines)} × {widths[0]} (uniform)"
        else:
            dimensions = f"{len(lines)} line(s), widths {min(widths)}–{max(widths)}"
    else:
        dimensions = "empty"

    return {
        "exists": True,
        "path": f"Day {day}/{day}-input.txt",
        "bytes": len(raw),
        "lines": len(lines),
        "charset": {
            "size": len(chars),
            "description": charset_desc,
            "symbols": chars if len(chars) <= 12 else None,
        },
        "dimensions": dimensions,
        "shape": shape,
        "metrics": metrics,
        "note": "Shape and statistics only — raw puzzle input stays out of the site.",
    }


QUESTION_DROP_PATTERNS = [
    re.compile(r"^Your puzzle answer was\b"),
    re.compile(r"^Both parts of this puzzle are complete!"),
    re.compile(r"^The first half of this puzzle is complete!"),
    re.compile(r"^Answer:\s*$"),
    re.compile(r"^Although it hasn't changed, you can still get your puzzle input\.?$"),
    re.compile(r"^If you still want to see it, you can get your puzzle input\.?$"),
    re.compile(r"^At this point, you should return to your Advent calendar"),
    re.compile(r"^You can also \[Shareon .*\] this puzzle\.?$"),
    re.compile(r"^(?:To begin, )?[Gg]et your puzzle input\.?$"),
]


def _question_blocks(raw: str) -> list[dict]:
    """Split a raw AoC puzzle part into paragraph and preformatted blocks."""
    lines = raw.replace("\r\n", "\n").split("\n")
    blocks: list[dict] = []
    current: list[str] = []

    def flush() -> None:
        nonlocal current
        if not current:
            return
        while current and not current[0].strip():
            current.pop(0)
        while current and not current[-1].strip():
            current.pop()
        if not current:
            current = []
            return
        nonempty = [line for line in current if line.strip()]
        indented = all(line.startswith("    ") for line in nonempty)
        looks_prose = all(
            len(line.split()) >= 8
            and re.search(r"[a-z]{3,}", line) is not None
            and line.rstrip().endswith((".", ":", "?", "!", '"', "”"))
            for line in nonempty
        )
        is_pre = indented or (len(nonempty) > 1 and not looks_prose)
        if is_pre:
            if indented:
                text = "\n".join(
                    line[4:] if line.startswith("    ") else line for line in current
                )
            else:
                text = "\n".join(current)
            blocks.append({"type": "pre", "text": text.rstrip()})
        else:
            blocks.append({"type": "p", "text": " ".join(line.strip() for line in current)})
        current = []

    for line in lines:
        if not line.strip():
            flush()
        else:
            current.append(line.rstrip())
    flush()
    return blocks


def compact_ast(node: object) -> object:
    """Serialize a Python AST into compact JSON for the browser interpreter."""
    if isinstance(node, ast.AST):
        kind = type(node).__name__
        if kind in {"Load", "Store", "Del"}:
            return None
        out: dict = {"t": kind}
        for field, value in ast.iter_fields(node):
            if field in AST_SKIP_FIELDS:
                continue
            if value is None and not (kind == "Constant" and field == "value"):
                continue
            serialized = compact_ast(value)
            if serialized is None or serialized == []:
                continue
            out[field] = serialized
        return out
    if isinstance(node, list):
        return [item for item in (compact_ast(x) for x in node) if item is not None]
    return node


def parse_questions() -> dict:
    """Parse official puzzle titles and statements from questions.txt.

    Falls back to the previously generated JSON if questions.txt is absent in a
    build environment. Website-only answer/meta lines are stripped so answers
    stay in the verified-output panels.
    """
    if not QUESTIONS_TXT.exists():
        if QUESTIONS_PATH.exists():
            return json.loads(QUESTIONS_PATH.read_text(encoding="utf-8"))
        raise SystemExit(f"Missing {QUESTIONS_TXT} and {QUESTIONS_PATH}")

    text = QUESTIONS_TXT.read_text(encoding="utf-8")
    chunks = re.split(r"^--- Day (\d+): (.+?) ---\s*$", text, flags=re.M)
    days: list[dict] = []
    for index in range(1, len(chunks), 3):
        day = int(chunks[index])
        title = chunks[index + 1].strip()
        body = chunks[index + 2]
        part_chunks = re.split(r"^--- Part Two ---\s*$", body, flags=re.M)
        parts: list[dict] = []
        for part_number, part_raw in enumerate(part_chunks, 1):
            cleaned = "\n".join(
                line
                for line in part_raw.split("\n")
                if not any(pattern.search(line.strip()) for pattern in QUESTION_DROP_PATTERNS)
            )
            parts.append({"part": part_number, "blocks": _question_blocks(cleaned)})
        days.append({"day": day, "title": title, "parts": parts})
    return {"schemaVersion": SCHEMA_VERSION, "days": days}


def parse_day7() -> dict:
    """Parse Day 7 using the exact last-definition-wins semantics of the scripts."""
    path = ROOT / "Day 7" / "7-input.txt"
    lines = path.read_text(encoding="utf-8").splitlines()
    nodes: dict[str, dict] = {}
    kinds: Counter[str] = Counter()
    for line in lines:
        parts = line.split()
        if "at" in parts:
            x, y = map(int, parts[3].split(","))
            nodes[parts[0]] = {"k": "at", "v": [x, y]}
            kinds["at"] += 1
        elif "from" in parts:
            dx, dy = map(int, parts[2].split(","))
            nodes[parts[0]] = {
                "k": "from",
                "d": [parts[4]],
                "o": [dx, dy],
            }
            kinds["from"] += 1
        else:
            nodes[parts[0]] = {"k": "between", "d": [parts[3], parts[5]]}
            kinds["between"] += 1

    if "SHOVEL" not in nodes:
        raise SystemExit("Day 7 input has no SHOVEL node")

    # Resolve exactly like Day 7/7-1.py.
    values: dict[str, tuple[int, int]] = {}
    order: list[str] = []

    def rec(name: str) -> tuple[int, int]:
        if name in values:
            return values[name]
        node = nodes[name]
        if node["k"] == "at":
            val = (node["v"][0], node["v"][1])
            values[name] = val
            return val
        if node["k"] == "from":
            dep = rec(node["d"][0])
            val = (dep[0] + node["o"][0], dep[1] + node["o"][1])
        else:
            a = rec(node["d"][0])
            b = rec(node["d"][1])
            val = ((a[0] + b[0]) // 2, (a[1] + b[1]) // 2)
        values[name] = val
        order.append(name)
        return val

    if "SHOVEL" not in nodes:
        raise SystemExit("Day 7 SHOVEL missing")
    rec("SHOVEL")

    closure: set[str] = set()

    def collect(name: str) -> None:
        if name in closure:
            return
        closure.add(name)
        node = nodes[name]
        for dep in node.get("d", []):
            if dep not in nodes:
                raise SystemExit(f"Day 7 SHOVEL references undefined node {dep}")
            collect(dep)

    collect("SHOVEL")

    levels: dict[str, int] = {}

    def level(name: str) -> int:
        if name in levels:
            return levels[name]
        node = nodes[name]
        if node["k"] == "at":
            value = 0
        elif node["k"] == "from":
            value = 1 + level(node["d"][0])
        else:
            value = 1 + max(level(node["d"][0]), level(node["d"][1]))
        levels[name] = value
        return value

    for name in closure:
        level(name)

    max_level = max(levels[n] for n in closure)

    # Layered left-to-right layout: anchors on the left, SHOVEL on the right.
    width, height = 900.0, 560.0
    pad_x, pad_y = 48.0, 26.0
    layout: dict[str, tuple[float, float]] = {}
    by_level: dict[int, list[str]] = {}
    for lvl in range(max_level + 1):
        names = [n for n in closure if levels[n] == lvl]
        if lvl == 0:
            names.sort()
        else:
            def barycenter(n: str) -> float:
                ds = nodes[n].get("d", [])
                return sum(layout[d][1] for d in ds if d in layout) / max(len(ds), 1)

            names.sort(key=lambda n: (barycenter(n), n))
        by_level[lvl] = names
        count = len(names)
        for idx, name in enumerate(names):
            x = pad_x + (lvl / max_level) * (width - 2 * pad_x)
            y = height / 2 if count == 1 else pad_y + (idx / (count - 1)) * (height - 2 * pad_y)
            layout[name] = (round(x, 1), round(y, 1))

    node_list = []
    for name in sorted(closure, key=lambda n: (levels[n], layout[n][1], n)):
        node = nodes[name]
        item = {
            "name": name,
            "k": node["k"],
            "v": list(values[name]),
            "p": list(layout[name]),
            "lvl": levels[name],
        }
        if node.get("d"):
            item["d"] = node["d"]
        if node.get("o"):
            item["o"] = node["o"]
        node_list.append(item)

    return {
        "nodes_raw": nodes,
        "values": values,
        "order": order,
        "closure": closure,
        "levels": levels,
        "statements": len(lines),
        "unique_names": len(nodes),
        "kinds": dict(kinds),
        "closure_count": len(closure),
        "max_level": max_level,
        "node_list": node_list,
        "result": values["SHOVEL"],
    }


def parse_day8() -> dict:
    path = ROOT / "Day 8" / "8-input.txt"
    lines = path.read_text(encoding="utf-8").splitlines()
    seed = lines[0].split(": ")[1]
    start_label = int(lines[1].split(": ")[1])
    start = start_label - 1
    length = int(lines[2].split(": ")[1])
    end = start + length
    expanded = seed
    i = 0
    steps = 0
    while len(expanded) < end:
        j = 2 * i + 1
        expanded += expanded[i:j][::-1]
        i += 1
        steps += 1
    return {
        "seed": seed,
        "start": start,
        "startLabel": start_label,
        "length": length,
        "end": end,
        "steps": steps,
        "finalLength": len(expanded),
        "result": expanded[start:end],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--force",
        action="store_true",
        help="Ignore cached results and re-run solved scripts.",
    )
    parser.add_argument("--quiet", action="store_true", help="Only print the final summary.")
    args = parser.parse_args()

    total_days = extract_total_days()
    questions = parse_questions()
    question_titles = {item["day"]: item["title"] for item in questions["days"]}
    python, python_version = pick_python()

    cache = load_cache()
    cache_before = set(cache["entries"].keys())
    keep_keys: set[str] = set()

    days: list[dict] = []
    runner_days: dict[str, dict] = {}

    for day in range(1, total_days + 1):
        p1 = part_solved(day, 1)
        p2 = part_solved(day, 2)
        complete = p1 and p2
        if complete:
            status = "open"
            status_label = "Door open"
        elif p1 or p2:
            status = "cracked"
            status_label = "Partially open"
        else:
            status = "sealed"
            status_label = "Still sealed"

        folder = ROOT / f"Day {day}"
        folder_exists = folder.is_dir()
        scripts: list[dict] = []
        for part, solved in ((1, p1), (2, p2)):
            if not solved:
                continue
            script_rel = f"Day {day}/{day}-{part}.py"
            script_path = ROOT / script_rel
            code_text = script_path.read_text(encoding="utf-8")
            script_bytes = script_path.read_bytes()
            input_path = ROOT / f"Day {day}" / f"{day}-input.txt"
            input_bytes = input_path.read_bytes() if input_path.exists() else b""
            command = f"uv run aoc {day} {part}"
            key = cache_key(script_bytes, input_bytes, command)
            keep_keys.add(key)
            verification = verify_part(
                day=day,
                part=part,
                python=python,
                python_version=python_version,
                cache=cache,
                force=args.force,
            )
            if not args.quiet:
                status_text = verification["status"]
                if status_text == "verified":
                    ms = verification.get("elapsedMs")
                    speed = f"{ms / 1000:.2f}s" if ms is not None and ms >= 100 else f"{ms:.0f}ms" if ms is not None else "?"
                    from_cache = key not in set(cache["entries"]) - cache_before or not args.force
                    origin = "cached" if from_cache else "ran"
                    print(
                        f"Day {day} Part {part}: {verification['output']} ({speed}, {origin})"
                    )
                else:
                    print(f"Day {day} Part {part}: {status_text}")
            script_entry = {
                "part": part,
                "path": script_rel,
                "filename": script_path.name,
                "githubUrl": f"{REPO_URL}/blob/main/{quote(script_rel)}",
                "lines": len(code_text.splitlines()),
                "sha256": sha256_bytes(script_bytes),
                "code": code_text,
                "verification": verification,
            }
            scripts.append(script_entry)
            day_runner = runner_days.setdefault(
                str(day),
                {
                    "input": (
                        input_path.read_text(encoding="utf-8")
                        if input_path.exists()
                        else ""
                    ),
                    "scripts": {},
                },
            )
            day_runner["scripts"][script_path.name] = {
                "ast": compact_ast(ast.parse(code_text)),
                "slow": (day, part) in BROWSER_SLOW_PARTS,
            }

        days.append(
            {
                "day": day,
                "title": question_titles.get(day, f"Day {day}"),
                "p1": p1,
                "p2": p2,
                "complete": complete,
                "status": status,
                "statusLabel": status_label,
                "stars": int(p1) + int(p2),
                "folderExists": folder_exists,
                "folderUrl": (
                    f"{REPO_URL}/tree/main/{quote(f'Day {day}')}"
                    if folder_exists
                    else REPO_URL
                ),
                "input": input_stats(day),
                "scripts": scripts,
            }
        )

    # Drop stale cache entries so the committed cache stays small.
    cache["entries"] = {
        key: value for key, value in cache["entries"].items() if key in keep_keys
    }
    cache["schemaVersion"] = SCHEMA_VERSION
    save_cache(cache)

    done_days = sum(1 for d in days if d["complete"])
    stars = sum(d["stars"] for d in days)
    scripts_count = sum(len(d["scripts"]) for d in days)

    manifest = {
        "schemaVersion": SCHEMA_VERSION,
        "repo": {
            "name": "advent-of-code-2026",
            "url": REPO_URL,
            "totalDays": total_days,
            "daysComplete": done_days,
            "starsEarned": stars,
            "starsPossible": total_days * 2,
            "scriptsCount": scripts_count,
            "pythonVersion": python_version,
        },
        "days": days,
    }

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    QUESTIONS_PATH.write_text(
        json.dumps(questions, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    RUNNER_PATH.write_text(
        json.dumps(
            {"schemaVersion": SCHEMA_VERSION, "days": runner_days},
            separators=(",", ":"),
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )
    SOLUTIONS_PATH.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    compact = " ".join(
        f"{d['day']}:{'*' if d['p1'] else '-'}{'*' if d['p2'] else '-'}" for d in days
    )
    print(f"{done_days}/{total_days} days · {stars}/{total_days * 2} stars · {compact}")
    print(f"Wrote {QUESTIONS_PATH.relative_to(ROOT)}")
    print(f"Wrote {RUNNER_PATH.relative_to(ROOT)}")
    print(f"Wrote {SOLUTIONS_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
