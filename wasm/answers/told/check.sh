#!/bin/bash
# check.sh [FOLDER...]: checks src/, which leads from what a program says of its calls (../specs) to the promise about its module, and of the program
# in each FOLDER what it adds, in its folder `kept`.
# It lays out the projects in wasm/out/told, since the compiler, which gives a crate's specs their module names, isn't needed for this.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd); fork=$(cd "$here/../../.." && pwd) at=$here/../../out/told
antt=${ANTT:-$("$fork/antt/build.sh")}
mkdir -p "$at"
python3 -I - "$fork" "$at" "$here" "$@" << 'END'
import json, os, sys
fork, at, here = map(os.path.realpath, sys.argv[1:4])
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
    if os.path.lexists(f'{at}/{name}/src'):
        os.unlink(f'{at}/{name}/src')
    os.symlink(src, f'{at}/{name}/src')
    return f'{at}/{name}'


# (a crate's specs name their own modules as other crates do)
def specs_of(crate, src, mounts): return project(f'Rattle-{crate}-specs', src, {**mounts, f'Rattle.{crate}.specs': '.'})


std = specs_of('std', f'{fork}/rattle/library/std/specs', mounts)
mounts = {**mounts, 'Rattle.std.specs': std}
ours = specs_of('answers', f'{fork}/wasm/answers/specs', mounts)
mounts = {**mounts, 'Rattle.answers.specs': ours, 'WasmBackend': backend}
told = project('Told', f'{here}/src', mounts)
for of in map(os.path.realpath, sys.argv[4:]):
    program = os.path.basename(of)
    specs = specs_of(program, f'{of}/specs', mounts)
    project(f'Kept-{program}', f'{of}/kept', {**mounts, 'Told': told, f'Rattle.{program}.specs': specs})
END
for it in Told "$@"; do
  [ "$it" = Told ] || it=Kept-$(basename "$it")
  (cd "$at/$it" && ANTT_CACHE_DIR=$at/cache nice "$antt" check -j "${JOBS:-4}" --memory-limit 4GiB src)
done
