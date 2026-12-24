#!/usr/bin/env python3

"""Day 6 - Part 1"""

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f"6-input.txt").read_text().splitlines()

def solve(lines):
    connections = dict()
    for line in lines:
        p1, p2 = line.split("-")
        if p1 not in connections:
            connections[p1] = set(p2.split(','))
        else:
            connections[p1].update(set(p2.split(',')))
        for p2_element in p2.split(','):
            if p2_element not in connections:
                connections[p2_element] = {p1}
            else:
                connections[p2_element].add(p1)
    while(len(connections)>1):
        border_keys = list()
        for key, value in connections.items():
            if len(value)<4:
                border_keys.append(key)
        for key in border_keys:
            value = connections[key]
            for v in value:
                connections[v].discard(key)
            del connections[key]
    return int(list(connections.keys())[0])

if __name__ == '__main__':
    print(solve(read_input()))
