#!/usr/bin/env python3

"""Day 3 - Part 2"""

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f"3-input.txt").read_text().splitlines()

def solve(lines):
    lines = [list(x) for x in lines]
    trees_location = list()
    for i in range(len(lines)):
        for j in range(len(lines[0])):
            if lines[i][j] == '#':
                trees_location.append((i,j))
    count = 0
    for location in trees_location:
        increment = 1
        while True:
            if location[0] + increment < len(lines) and location[1] + increment < len(lines[0]):
                if (location[0] + increment, location[1]) in trees_location and (location[0], location[1] + increment) in trees_location and (location[0] + increment, location[1] + increment) in trees_location:
                    count += 1
                spin = 1
                while spin < len(lines[0]):
                    if (location[0] + increment, location[1] + spin) in trees_location and (location[0] - spin, location[1] + increment) in trees_location and (location[0] + increment - spin, location[1] + increment + spin) in trees_location:
                        count += 1
                    spin += 1
                increment += 1
            else:
                break
    return count

if __name__ == '__main__':
    print(solve(read_input()))
