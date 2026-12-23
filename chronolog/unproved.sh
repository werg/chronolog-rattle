#!/bin/bash
# unproved.sh PROGRAM [CRATE...]: compiles chronolog/programs/PROGRAM to a module with
# AnTT alone, over the library crates named (core by default). Nothing of the program is proved, so the file
# is named PROGRAM.unproved.wasm and must never be taken where a proof is asked for.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) name=$1
shift
export ANTT=$("$here/antt.sh") JOBS=${JOBS:-4} BACKEND=wasm WORK=$here/out/$name.work
mkdir -p "$WORK"
declare -A uses=([core]= [chronolog]= [os]= [access]=os [heap]=os [global]= [bump]= [alloc]=global [std]='os access heap global alloc')
{
  for crate in "${@:-core}"; do
    [ "$crate" = chronolog ] && root=$here/library || root=$here/../rattle/library/$crate
    echo "$crate $root/src/lib.rt ${uses[$crate]}"
  done
  echo "$name $here/programs/$name/src/main.rt $(printf '%s\n' "$@" | grep -vx core | xargs)"
} > "$WORK/crates"
time "$here/../rattle/reference/stage0/stage0.sh" --unproved "$WORK/crates" "$here/out/$name.unproved.wasm"
sha256sum "$here/out/$name.unproved.wasm"
