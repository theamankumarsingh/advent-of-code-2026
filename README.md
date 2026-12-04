# Advent of Code 2026

## 🎄 Description
This repository contains my solutions to [**Advent of Code 2026**](https://adventofcode.com/2026), covering **12 Days** Total.

Each day's puzzles are solved in **Python** and organized as:

- `Day X/`
  - `X-1.py` — Part 1 solution  
  - `X-2.py` — Part 2 solution  
  - `X-input.txt` — Puzzle input for both parts  

The `utils/` folder includes helper utilities to auto-generate day folders and starter files.

> ⚠️ Utility scripts are designed for Linux/macOS.

## 📊 Progress Tracker

| Progress | Status |
|---------|--------|
| ███░░░░░░░░░ | 3/12 Days Completed |

## ⭐ Daily Completion Status

| Day | Part 1 | Part 2 |
|-----|--------|--------|
| Day 1 | ⭐ | ⭐ |
| Day 2 | ⭐ | ⭐ |
| Day 3 | ⭐ | ⭐ |
| Day 4 | ☐ | ☐ |
| Day 5 | ☐ | ☐ |
| Day 6 | ☐ | ☐ |
| Day 7 | ☐ | ☐ |
| Day 8 | ☐ | ☐ |
| Day 9 | ☐ | ☐ |
| Day 10 | ☐ | ☐ |
| Day 11 | ☐ | ☐ |
| Day 12 | ☐ | ☐ |

## 🚀 Usage

### Clone the repository
```bash
git clone https://github.com/theamankumarsingh/advent-of-code-2026.git
cd advent-of-code-2026
```

### Prerequisites
Make sure [**uv**](https://docs.astral.sh/uv/) is installed:

```bash
# macOS / Linux
curl -LsSf https://astral.sh/uv/install.sh | sh

# or via pip
pip install uv
```

### One-time setup
```bash
uv sync
```

This installs the project and makes the helper commands available via `uv run`.

### Running solutions (direct execution)
All solution files are executable and contain a shebang:
You can run them **directly**:

```bash
./"Day 1"/1-1.py
./"Day 1"/1-2.py
```

Or from inside a day folder:

```bash
cd "Day 1"
./1-1.py
```

If a file is not executable:

```bash
chmod +x "Day 1"/1-1.py
```

### Using helper utilities
All utilities are run via `uv run`:

```bash
uv run aoc 5 2              # run solution for Day 5, Part 2
uv run aoc time 5 2         # run solution for Day 5, Part 2 with execution time
uv run day 5                # create folder and starter files for Day 5
uv run day                  # uses today's date
uv run progress             # update README progress
```

For example, `uv run day 5` generates:

```
Day 5/
  ├── 5-1.py
  ├── 5-2.py
  └── 5-input.txt
```

Thanks for checking this out! 🎅🎁
