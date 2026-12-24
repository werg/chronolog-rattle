#!/usr/bin/env python3
"""equation.py ANTT CACHE OPEN < FILE > OUT.core.antt: a core text in which some equations are proved by computing, with every definition opened that they
rest on by CACHE's checked files. FILE is a core text; where it has a line `equation NAME`, the next three are a TYPE of level 0, a LEFT and a RIGHT, and
OUT has the item NAME there: `LEFT ≡ RIGHT`. FILE's own definitions open by themselves.

In AnTT a definition is a constant that equals its body where the definition's symbol is assumed. The text language lets
a proof assume only what the libraries' authors mark `unfoldable`. The kernel has no such rule, and needs none: a symbol gives no
more than the equation of a definition with its own body. So this writes the items as the kernel reads them, with OPEN, a name, for the
symbol that stands for all of these. What each proves is the plain equation, with nothing assumed, as for every proof with an `unfolding` line.

It leaves out the symbols of the native operations, and those that entail one: an extension computes these on numerals, and
their clauses would take a step for each unit of a number."""
import functools
import hashlib
import pathlib
import re
import subprocess
import sys

QUOTED = re.compile(r'"((?:[^"\\]|\\.)*)"')
antt, cache, open_all = sys.argv[1:]
given = sys.stdin.read().splitlines()
symbol_of = lambda name: '"{0}.@{{{2}}}"'.format(*name.rpartition('.'))


@functools.cache
def items(module):
    """The module's items, each by all names that it declares; None if there is no such module."""
    path = pathlib.Path(cache, f'{module}.oantt')
    if len(path.name.encode()) > 255 or not path.exists():
        path = pathlib.Path(cache, 'long', hashlib.sha256(module.encode()).hexdigest() + '.oantt')
    if not path.exists():
        return None
    text = subprocess.run([antt, 'print', str(path)], check=True, capture_output=True, text=True).stdout
    found = {}
    for block in '\n'.join(line for line in text.splitlines() if not line.startswith('--@')).split('\n\n'):
        # (a constructor stands on a line of its own, below its type)
        for name in re.findall(r'(?m)^(?:\w+ |  )?"((?:[^"\\]|\\.)*)"', block):
            found.setdefault(name, []).append(block)
    return found


def blocks(name):
    module = name
    while module := module.rpartition('.')[0]:
        if (known := items(module)) is not None:
            return known.get(name, [])
    return []


asked, own = [], {}
for k, line in enumerate(given):
    if line.startswith('equation '):
        asked += given[k + 1:k + 4]
    elif m := re.match(r'"((?:[^"\\]|\\.)*)" =', line):
        own[m[1]] = [line]
bounds, met, todo = {}, set(), QUOTED.findall('\n'.join(asked))
while todo:
    name = todo.pop()
    if name in met or name.startswith('Prim.'):
        continue
    met.add(name)
    for block in own.get(name) or blocks(name):
        todo += QUOTED.findall(block)
        if m := re.match(r'symbol ("(?:[^"\\]|\\.)*") ≤ (.*)', block):
            bounds[m[1]] = re.findall(r'\(sym ("(?:[^"\\]|\\.)*")\)', m[2])

is_native = lambda it: it.startswith('"Prim.Native.')
shut = {it for it, below in bounds.items() if is_native(it) or any(map(is_native, below))}
while more := {it for it, below in bounds.items() if it not in shut and shut.intersection(below)}:
    shut |= more
opened = [it for it in bounds if it not in shut]
entailed = {below for it in opened for below in bounds[it]}
opened = [it for it in opened if it not in entailed]
print(f'{len(met)} definitions, {len(bounds)} symbols, {len(shut)} of native operations or above them, {len(opened)} assumed', file=sys.stderr)

print(f'symbol {symbol_of(open_all)} ≤ {" ∧ ".join(f"Υ {it}" for it in opened)}')
lines = iter(given)
for line in lines:
    if not line.startswith('equation '):
        print(line)
        continue
    name, ty, left, right = line.removeprefix('equation '), next(lines), next(lines), next(lines)
    is_ = f'"std.Path.◌≡◌" {{0}} ({ty}) ({left}) ({right})'
    print(f'''"{name}.@unfolding" : [Υ {symbol_of(open_all)}] → {is_}
"{name}.@unfolding" = λ [Υ {symbol_of(open_all)}]. "std.Path.refl" {{0}} ({ty}) ({left})
symbol {symbol_of(name)} ≤ Υ {symbol_of(open_all)}
sealed "{name}" : Sub ({is_}) [Υ {symbol_of(name)} ↦ "{name}.@unfolding" *]''')
