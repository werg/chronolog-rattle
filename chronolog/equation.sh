#!/bin/bash
# equation.sh PROGRAM: measures what it takes to check that the backend gives PROGRAM's module, after unproved.sh
# has built it: the equation `bytes_of Whole Laid ≡ the module's bytes`, proved by `refl`. First by antt, then by
# the checker alone, which takes only core terms. It says nothing of what the program does.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) name=$1
export ANTT=$("$here/antt.sh") JOBS=${JOBS:-4}
core=$(dirname "$ANTT")/antt-core
cd "$here/out/$name.work"
export ANTT_CACHE_DIR=$PWD/equation.cache imports=$PWD/equation.imports
{ cat "$here/../rattle/bootstrap/imports"; echo 'from WasmBackend.Program use bytes_of'; echo 'from std.Path use refl, ◌≡◌'; } > "$imports"
source "$here/../rattle/bootstrap/modules.sh"
limits=(--step-limit 400000000000 --memory-limit 256GiB)
timed() { /usr/bin/time -f "$1: %e s, %M KB" "${@:2}"; }

rm -rf "$ANTT_CACHE_DIR" src/{Given,Equation}.antt
{ echo '['; od -An -v -tu1 -w64 "$here/out/$name.unproved.wasm" | sed -E 's/^ +//; s/ +/, /g; $!s/$/,/'; echo ']'; } |
  tr '\n' ' ' | define Given 'List ℕ'
# Its imports: the backend, the program's MIR and the bytes.
echo 'bytes_of Whole Laid' | define Ready 'List ℕ' Whole Laid Given
timed 'what it imports' "$ANTT" check -j "$JOBS" "${limits[@]}" src/Ready.antt > ready.log 2>&1 || { cat ready.log; exit 1; }
tail -n 1 ready.log
{ cat "$imports"
  printf 'from Build.%s use value as %s\n' Whole Whole Laid Laid Given Given
  printf 'pub same : bytes_of Whole Laid ≡ Given\nsame = refl\n'
} > src/Equation.antt
timed 'the equation, by antt' "$ANTT" check -j "$JOBS" "${limits[@]}" src/Equation.antt > equation.log 2>&1 || { tail -c 3000 equation.log; exit 1; }
tail -n 4 equation.log
du -sh "$ANTT_CACHE_DIR"
ls -l "$ANTT_CACHE_DIR"/Build.{Whole,Laid,Given,Equation}*.oantt
for kernel in new both; do
  timed "all of it from empty, by the checker alone ($kernel)" "$core" --kernel $kernel -j "$JOBS" "${limits[@]}" \
    --arena-nodes 4000000000 --allow-native-ext nat,char,string "$ANTT_CACHE_DIR" > core.$kernel.log 2>&1 || echo "exit $?"
  tail -n 4 core.$kernel.log | cut -c1-400
done
