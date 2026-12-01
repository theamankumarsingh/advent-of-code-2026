#!/usr/bin/env python3

"""Day 1 - Part 2"""

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f"1-input.txt").read_text().splitlines()

def solve(lines):
    frequency = dict()
    for l in lines:
        if int(l) not in frequency:
            frequency[int(l)] = 1
        else:
            frequency[int(l)] += 1
    sorted_frequency = sorted(frequency.items(), reverse=True, key=lambda x: x[1])
    prod = sorted_frequency[-1][0] * sorted_frequency[-2][0] * sorted_frequency[-3][0]
    return prod

if __name__ == '__main__':
    print(solve(read_input()))
