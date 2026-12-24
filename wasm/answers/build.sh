#!/bin/bash
# build.sh FOLDER: from a program that answers to its module, with the proof that the module's bytes keep the program's promise. NAME is the folder's.
#   FOLDER/src/main.rt         the program: reads by `answers::input`, answers by `answers::answer` (src/lib.rt says how)
#   FOLDER/specs/Promise.antt  `Passes input answer`: what it promises
#   FOLDER/proofs              what the compiler's own tactic doesn't find
#   FOLDER/kept/Lib.antt       `stable`: the promise follows from its double negation
# It leaves the module and all that a checker needs in wasm/out/NAME.kept (tools/kept.sh lists it).
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "$(realpath "$0")")/.." && pwd) folder=$(realpath "$1")
name=$(basename "$folder")
export ANTT=${ANTT:-$("$here/../antt/build.sh")} JOBS=${JOBS:-8}
step() { echo "$name: $* ($SECONDS s)" >&2; }
quiet() { mkdir -p "$here/out"; "$@" > "$here/out/$name.log" 2>&1 || { tail -60 "$here/out/$name.log" >&2; exit 1; }; }
step "is each function what it says?"
THREADS=${THREADS:-$JOBS} "$here/tools/proved.sh" "$folder"
step "does the promise go over to the module?"
quiet "$here/answers/told/check.sh" "$folder"
step "the module"
MIR=$here/out/$name.proved/$name.mir quiet "$here/tools/wasm.sh" "$name" "$folder/src/main.rt"
step "the proof about the module, by the checker alone"
"$here/tools/kept.sh" "$folder"
step "done: $here/out/$name.kept"
