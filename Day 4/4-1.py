#!/usr/bin/env python3

"""Day 4 - Part 1"""

from pathlib import Path

def read_input():
    return Path(__file__).with_name(f"4-input.txt").read_text().splitlines()

def solve(lines):
    count = 0
    for line in lines:
        for substring_len in range(1,len(line)+1):
            flag = True
            substring = line[:substring_len]
            for i in range(len(substring)):
                extract = set([line[pos] for pos in range(i, len(line), len(substring))])
                if '?' in extract and len(extract)>2:
                    flag = False
                elif '?' not in extract and len(extract)>1:
                    flag = False
            if flag:
                count+=substring_len
                break
    return count

if __name__ == '__main__':
    print(solve(read_input()))
