#!/usr/bin/env python3
"""mounts.py BACKEND PROJECT: gives an AnTT project the mounts that WasmBackend.Program needs.

A mount that the project has already stays as it is. One that holds only a part of a library that the
project mounts by its parts, as the reference front end does with `Rattle.base.specs`, is left out."""
import json
import os
import sys

backend, project = os.path.realpath(sys.argv[1]), sys.argv[2]
with open(project, encoding='utf-8') as file:
    settings = json.load(file)
with open(os.path.join(backend, 'antt-project.json'), encoding='utf-8') as file:
    wanted = json.load(file)['mounts']
mounts = settings['mounts']
for name, folder in wanted.items():
    if not any(own == name or own.startswith(name + '.') for own in mounts):
        mounts[name] = os.path.normpath(os.path.join(backend, folder))
mounts['WasmBackend'] = backend
settings['mounts'] = dict(sorted(mounts.items()))
with open(project, 'w', encoding='utf-8') as file:
    json.dump(settings, file, indent=2)
