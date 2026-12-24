#!/usr/bin/env python3
"""own.py ANTT NAME FROM... OWN OTHERS: links into the folder OWN the checked files of the folders FROM that rest on the program NAME, and into OTHERS those that
don't: what a build has shown of the libraries' crates is the same for every program, so it belongs to the library that a checker keeps."""
import collections
import os
import pathlib
import re
import subprocess
import sys

antt, name, *folders, own, others = sys.argv[1:]
files, needs = {}, collections.defaultdict(set)
for path in (p for folder in folders for p in sorted(pathlib.Path(folder).rglob('*.oantt'))):
    # (a large item is cut short, with status 3, but what is asked for here stands before all items)
    text = subprocess.run([antt, 'print', str(path)], capture_output=True, text=True).stdout
    # (a file with a long name is called by its hash)
    module = re.search(r'(?m)^--@ module (\S+)', text)[1]
    files[module] = path
    needs[module].update(re.findall(r'(?m)^--@ (?:import|saw) (\S+)', text))
is_own = re.compile(rf'(Rattle-|Quoted-){re.escape(name)}([-.]|$)|Program([-.]|$)')
found = {it for it in files if is_own.match(it)}
while more := {it for it in files if it not in found and needs[it] & found}:
    found |= more
for module, path in files.items():
    to = pathlib.Path(own if module in found else others, *(['long'] if path.parent.name == 'long' else []))
    to.mkdir(parents=True, exist_ok=True)
    if not (to / path.name).exists():
        os.link(path, to / path.name)
print(f'{len(found)} modules rest on {name}, {len(files) - len(found)} on the libraries alone', file=sys.stderr)
