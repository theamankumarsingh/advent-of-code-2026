#!/usr/bin/env python3

"""Day 8 - Part 1"""

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f"8-input.txt").read_text().splitlines()

def solve(lines):
    seed = lines[0].split(": ")[1]
    start = int(lines[1].split(": ")[1]) - 1
    end = start + int(lines[2].split(": ")[1])
    i = 0
    while len(seed) < end:
        j = 2*i + 1
        seed += seed[i:j][::-1]
        i+=1
    return seed[start:end]

if __name__ == '__main__':
    print(solve(read_input()))
