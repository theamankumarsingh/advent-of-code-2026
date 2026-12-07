#!/usr/bin/env python3

"""Day 7 - Part 2"""

from pathlib import Path
from z3 import *

def read_input():
    return Path(__file__).with_name(f"7-input.txt").read_text().splitlines()

def solve(lines):
    s = Solver()
    for line in lines:
        l = line.split()
        if 'at' in l:
            c = tuple(map(int, l[3].split(',')))
            x1 = Real(l[0]+"_x")
            y1 = Real(l[0]+"_y")
            s.add(x1 == c[0])
            s.add(y1 == c[1])
        elif 'from' in l:
            c = tuple(map(int, l[2].split(',')))
            x1 = Real(l[0]+"_x")
            y1 = Real(l[0]+"_y")
            x2 = Real(l[4]+"_x")
            y2 = Real(l[4]+"_y")
            s.add(x1 == x2 + c[0])
            s.add(y1 == y2 + c[1])
        else:
            x1 = Real(l[0]+"_x")
            y1 = Real(l[0]+"_y")
            x2 = Real(l[3]+"_x")
            y2 = Real(l[3]+"_y")
            x3 = Real(l[5]+"_x")
            y3 = Real(l[5]+"_y")
            s.add(x1 == (x2 + x3)/2)
            s.add(y1 == (y2 + y3)/2)
    X = [None, None]
    if s.check() == sat:
        m = s.model()
        X = [m.eval(Real("X_x")).as_long(), m.eval(Real("X_y")).as_long()]
    return ",".join(map(str, X))

if __name__ == '__main__':
    print(solve(read_input()))
