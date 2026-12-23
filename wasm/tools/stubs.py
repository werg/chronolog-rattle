#!/usr/bin/env python3
"""stubs.py MODULE CALLEES: prints the lines of CALLEES whose function only calls the host's `overflow`.

Function 9 is the module's first own one, after the host's six and the three helpers, and CALLEES has a
line for each in order."""
import sys

data = open(sys.argv[1], 'rb').read()
callees = open(sys.argv[2], encoding='utf-8').read().splitlines()


def number(at):
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value, at


at = 8
while at < len(data):
    section = data[at]
    size, at = number(at + 1)
    if section == 10:
        count, here = number(at)
        for index in range(count):
            length, here = number(here)
            body = data[here:here + length]
            here += length
            groups, start = body[0], 1
            if index >= 3 and index - 3 < len(callees) and groups < 128 and body[1 + 2 * groups:] == b'\x10\x00\x00\x0b':
                print(callees[index - 3])
    at += size
