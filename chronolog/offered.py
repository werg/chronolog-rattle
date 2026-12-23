#!/usr/bin/env python3
"""offered.py ANTT CACHE MODULE...: what these modules export, as the list that `--offer` takes. CACHE has their checked files.

So a resource's source is the one place that says what a submission may use: what is marked `pub`, and of an `unfoldable pub`
definition what opens it. A MODULE with a dot behind it stands in the list as it is: all of it and below, as `std.`."""
import hashlib
import json
import pathlib
import subprocess
import sys


def interface(module):
    file = cache / f'{module}.oantt'
    if not file.exists():
        file = cache / 'long' / f'{hashlib.sha256(module.encode()).hexdigest()}.oantt'
    text = subprocess.run([antt, 'print', str(file)], check=True, capture_output=True, text=True).stdout
    line, = [it for it in text.splitlines() if it.startswith('--@ interface ')]
    return json.loads(line.split(' ', 2)[2])


def exports(module, block=''):
    """The names in the kernel of what `module` hands on, or its named block."""
    it = interface(module)
    here = lambda spelling: spelling.rpartition(' ')[0] == block
    shown = [(it['globals'][row['global']], row['unfoldable']) for row in it['exports'] if row['pub'] and here(row['spelling'])]
    types = {row['kernel']['data'] for row, _ in shown if row['kind'] == 'sort'}
    for row, unfoldable in shown:
        kernel = row['kernel']
        if 'data' in kernel:  # a data type or one of its constructors
            yield f'{module}.{row["name"]}'
            continue
        name, = kernel.values()
        yield name
        if unfoldable and 'sealed' in kernel:
            yield from (f'{module}.@{{{name.removeprefix(module + ".")}}}', f'{name}.@unfolding')
    for row in it['derived']:
        if row['data'] in types:
            yield from (value for value in row.values() if isinstance(value, str) and value.startswith(row['data'] + '.'))
            yield from (name for _, name in row['ap'])
    for row in it['uses']:
        if row['pub'] and here(row['spelling']):
            yield from row['of'].split(' ')
    for spelling, of, public in it['modules']:
        if public and here(spelling):
            yield from exports(*of.split(' ', 1))


antt, cache, *modules = sys.argv[1:]
cache = pathlib.Path(cache)
names = {name for module in modules for name in ([module] if module.endswith('.') else exports(module))}
print(','.join(sorted(names)))
