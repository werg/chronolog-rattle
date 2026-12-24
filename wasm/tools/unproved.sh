#!/bin/bash
# unproved.sh FOLDER [CRATE...]: compiles the program in FOLDER to a module with AnTT
# alone, over the library crates named (core by default), each after those that it uses. Nothing of the program is proved, so the file
# is named NAME.unproved.wasm and must never be taken where a proof is asked for.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")/.." && pwd) folder=$(realpath "$1")
name=$(basename "$folder")
shift
export ANTT=$("$here/../antt/build.sh") JOBS=${JOBS:-4} BACKEND=wasm WORK=$here/out/$name.work
mkdir -p "$WORK"
declare -A uses=([core]= [answers]='os access bump heap global alloc std' [os]= [access]=os [bump]= [heap]=os [global]= [alloc]=global [std]='os access heap global alloc')
{
  for crate in "${@:-core}"; do
    [ "$crate" = answers ] && root=$here/answers || root=$here/../rattle/library/$crate
    echo "$crate $root/src/lib.rt ${uses[$crate]}"
  done
  echo "$name $folder/src/main.rt $(printf '%s\n' "$@" | grep -vx core | xargs)"
} > "$WORK/crates"
time "$here/../rattle/reference/stage0/stage0.sh" --unproved "$WORK/crates" "$here/out/$name.unproved.wasm"
sha256sum "$here/out/$name.unproved.wasm"
