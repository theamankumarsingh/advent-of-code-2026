#!/usr/bin/env python3

"""Day 5 - Part 1"""

from pathlib import Path
import itertools

def read_input():
    return Path(__file__).with_name(f"5-input.txt").read_text().splitlines()

def solve(lines):
    buttons = lines[0].split()
    numbers = set()
    for i in range(3):
        p = list(itertools.product(buttons, repeat=i+1))
        for sequence in p:
            n = 0
            for btn in sequence:
                if btn == '[bksp]':
                    n = n//10
                elif btn == '[oct]':
                    n = int(oct(n)[2:])
                elif '->' in btn:
                    n = int(str(n).replace(btn[1:-1].split('->')[0], btn[1:-1].split('->')[1]))
                elif '/' in btn:
                    n = n//int(btn[2:-1])
                elif '*' in btn:
                    n = n*int(btn[2:-1])
                else:
                    n = int(str(n) + btn[1:-1])
            numbers.add(n)
    return sum(numbers)

if __name__ == '__main__':
    print(solve(read_input()))
