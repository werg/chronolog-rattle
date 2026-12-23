#!/usr/bin/env python3
"""unfoldable.py LIBRARY SRC [MODULE...]: the full names of all definitions that a proof may unfold only by naming them.
For an `unfolding` line of a proof by computing. With modules, only of those."""
import pathlib
import re
import sys

library, src, *only = sys.argv[1:]
for path in sorted(pathlib.Path(src).rglob('*.antt')):
    module = '.'.join(path.relative_to(src).with_suffix('').parts)
    if only and module not in only:
        continue
    prefix = library if module == 'Lib' else f'{library}.{module}'
    inside = []  # the named modules around a line, each with its indentation
    block = None  # the indentation of an `unfoldable mutual` that is open
    for line in path.read_text('utf-8').splitlines():
        if not line.strip() or line.lstrip().startswith('--'):
            continue
        depth = len(line) - len(line.lstrip())
        while inside and depth <= inside[-1][0]:
            inside.pop()
        if block is not None and depth <= block:
            block = None
        if block is not None:
            if m := re.match(r'\s*(?:pub )?(\S+)(?: \{[^}]*\})? *:(?: |$)', line):
                if depth == block + 2:
                    print('.'.join([prefix, *(name for _, name in inside), m[1]]))
            continue
        if m := re.match(r'\s*(?:pub )?mod ([^\s_]\S*) .*where|\s*(?:pub )?mod ([^\s_]\S*) where', line):
            inside.append((depth, m[1] or m[2]))
        elif m := re.match(r'\s*unfoldable (?:pub )?(\S+)(?: \{[^}]*\})? *:?', line):
            if m[1] in ('from', 'use'):
                pass
            elif m[1] == 'mutual':
                block = depth
            else:
                print('.'.join([prefix, *(name for _, name in inside), m[1]]))
