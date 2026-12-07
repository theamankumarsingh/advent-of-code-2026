#!/usr/bin/env python3

"""Day 7 - Part 1"""

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f"7-input.txt").read_text().splitlines()

def recurse(point, coordinates) -> tuple:
    if coordinates[point][1] != None:
        return coordinates[point][1]
    if not coordinates[point][0][0]:
        p = recurse(coordinates[point][0][1], coordinates)
        coordinates[point][1] = (p[0] + coordinates[point][0][2][0], p[1] + coordinates[point][0][2][1])
        return coordinates[point][1]
    else:
        p1 = recurse(coordinates[point][0][1], coordinates)
        p2 = recurse(coordinates[point][0][2], coordinates)
        coordinates[point][1] = ((p1[0] + p2[0])//2, (p1[1] + p2[1])//2)
        return coordinates[point][1]

def solve(lines):
    coordinates = dict()
    for line in lines:
        l = line.split()
        if 'at' in l:
            c = tuple(map(int, l[3].split(',')))
            coordinates[l[0]] = [None, c]
        elif 'from' in l:
            c = tuple(map(int, l[2].split(',')))
            coordinates[l[0]] = [(0, l[4], c), None]
        else:
            coordinates[l[0]] = [(1, l[3], l[5]), None]
    return ",".join(map(str,recurse('SHOVEL', coordinates)))

if __name__ == '__main__':
    print(solve(read_input()))
