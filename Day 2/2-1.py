#!/usr/bin/env python3

"""Day 2 - Part 1"""

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f"2-input.txt").read_text().splitlines()

def solve(lines):
    waypoint_map = list("roygbv")
    program = list(lines[0])
    distance = 0
    location = 0
    for p in program:
        if p == waypoint_map[location]:
            distance += 6
        else:
            distance += (waypoint_map.index(p) - location) % 6
        location = waypoint_map.index(p)
    return distance

if __name__ == '__main__':
    print(solve(read_input()))
