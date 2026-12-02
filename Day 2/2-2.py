#!/usr/bin/env python3

"""Day 2 - Part 2"""

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f"2-input.txt").read_text().splitlines()

def solve(lines):
    waypoint_map = list("roygbv")
    program = list(lines[0])
    frequency = dict()
    for p in program:
        if p not in frequency:
            frequency[p] = 1
        else:
            frequency[p] += 1
    optimized_program = list()
    for c in list("rvbgyo"):
        if c in frequency:
            optimized_program += [c]*frequency[c]
    
    distance = 0
    location = 0
    for p in optimized_program:
        if p == waypoint_map[location]:
            distance += 6
        else:
            distance += (waypoint_map.index(p) - location) % 6
        location = waypoint_map.index(p)
    return distance

if __name__ == '__main__':
    print(solve(read_input()))
