#!/usr/bin/env python3
"""equation_core.py ANTT CACHE NAME TYPE LEFT RIGHT > NAME.core.antt: `LEFT ≡ RIGHT`, proved by computing, with every
definition in CACHE's checked files opened. TYPE, LEFT and RIGHT are core terms; TYPE is of level 0.

In AnTT a definition is a constant that equals its body where the definition's symbol is assumed. The text language lets
a proof assume only what the libraries' authors mark `unfoldable`. The kernel has no such rule, and needs none: a symbol gives no
more than the equation of a definition with its own body. So this writes the item as the kernel reads it. What it proves
is the plain equation, with nothing assumed, as for every proof with an `unfolding` line.

It leaves out the symbols of the native operations, and those that entail one: an extension computes these on numerals, and
their clauses would take a step for each unit of a number."""
import pathlib
import re
import subprocess
import sys

antt, cache, name, ty, left, right = sys.argv[1:]
bounds = {}
for path in sorted(pathlib.Path(cache).rglob('*.oantt')):
    text = subprocess.run([antt, 'print', str(path)], check=True, capture_output=True, text=True).stdout
    for line in text.splitlines():
        if m := re.match(r'symbol ("(?:[^"\\]|\\.)*") ≤ (.*)', line):
            bounds[m[1]] = re.findall(r'\(sym ("(?:[^"\\]|\\.)*")\)', m[2])

is_native = lambda it: it.startswith('"Prim.Native.')
shut = {it for it, below in bounds.items() if is_native(it) or any(map(is_native, below))}
while more := {it for it, below in bounds.items() if it not in shut and shut.intersection(below)}:
    shut |= more
open_ = [it for it in bounds if it not in shut]
entailed = {below for it in open_ for below in bounds[it]}
open_ = [it for it in open_ if it not in entailed]
print(f'{len(bounds)} symbols, {len(shut)} of native operations or above them, {len(open_)} assumed', file=sys.stderr)

face = ' ∧ '.join(f'Υ {it}' for it in open_)
is_ = f'"std.Path.◌≡◌" {{0}} {ty} ({left}) ({right})'
print(f'''"{name}.@unfolding" : [{face}] → {is_}
"{name}.@unfolding" = λ [{face}]. "std.Path.refl" {{0}} {ty} ({left})
symbol "{name.rpartition('.')[0]}.@{{{name.rpartition('.')[2]}}}" ≤ {face}
sealed "{name}" : Sub ({is_}) [Υ "{name.rpartition('.')[0]}.@{{{name.rpartition('.')[2]}}}" ↦ "{name}.@unfolding" *]''')
