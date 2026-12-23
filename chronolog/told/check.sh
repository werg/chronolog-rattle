#!/bin/bash
# check.sh: checks src/Lib.antt, which leads from what a program says of its calls (../library/specs) to what the promise about its module asks.
# It lays out the projects in ../out/told, since the compiler, which gives a crate's specs their module names, isn't needed for this.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd); fork=$(cd "$here/../.." && pwd) at=$here/../out/told
antt=$("$here/../antt.sh")
mkdir -p "$at"
python3 -I - "$fork" "$at" "$here" << 'END'
import json, os, sys
fork, at, here = map(os.path.realpath, sys.argv[1:])
backend = f'{fork}/wasm/backend'
mounts = {k: os.path.normpath(os.path.join(backend, v)) for k, v in json.load(open(f'{backend}/antt-project.json'))['mounts'].items()}
for folder, _, files in os.walk(f'{fork}/rattle/logic'):
    if 'antt-project.json' in files and 'tests' not in folder:
        name = json.load(open(f'{folder}/antt-project.json'))['name']
        if name in ('RattleDescriptions', 'RattleGenerated', 'RattleStatements'):
            mounts.setdefault(name, folder)
text = f'{fork}/antt/lib/native-text'
mounts[json.load(open(f'{text}/antt-project.json'))['name']] = text


def project(name, src, mounts):
    os.makedirs(f'{at}/{name}', exist_ok=True)
    json.dump({'name': name, 'src': 'src', 'mounts': mounts, 'native-extensions': ['nat', 'char', 'string']}, open(f'{at}/{name}/antt-project.json', 'w'), indent=1)
    if not os.path.lexists(f'{at}/{name}/src'):
        os.symlink(src, f'{at}/{name}/src')
    return f'{at}/{name}'


std = project('Rattle-std-specs', f'{fork}/rattle/library/std/specs', mounts)
mounts = {**mounts, 'Rattle.std.specs': std}
ours = project('Rattle-chronolog-specs', f'{fork}/chronolog/library/specs', mounts)
project('Told', f'{here}/src', {**mounts, 'Rattle.chronolog.specs': ours, 'WasmBackend': backend})
END
cd "$at/Told"
ANTT_CACHE_DIR=$at/cache nice "$antt" check -j "${JOBS:-4}" --memory-limit 4GiB src
