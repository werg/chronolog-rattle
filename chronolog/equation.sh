#!/bin/bash
# equation.sh PROGRAM: measures what it takes to check that the backend gives PROGRAM's module, after unproved.sh
# has built it: the equation `bytes_of Whole Laid ≡ the module's bytes`, proved by `refl` and checked by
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
# The equation as the kernel reads it, with every definition opened (equation_core.py says why not in the text language).
timed 'to write the equation' python3 -I "$here/equation_core.py" "$ANTT" "$ANTT_CACHE_DIR" Build.Equation.same \
  '("std.List.Defs.List" {0} "Prim.Native.Nat.ℕ")' '"WasmBackend.Program.bytes_of" "Build.Whole.value" "Build.Laid.value"' \
  '"Build.Given.value"' > equation.core.antt
du -sh "$ANTT_CACHE_DIR"
ls -l equation.core.antt "$ANTT_CACHE_DIR"/Build.{Whole,Laid,Given}*.oantt
timed 'what it rests on, by the checker alone' "$core" --kernel new -j "$JOBS" "${limits[@]}" --arena-nodes 4000000000 \
  --allow-native-ext nat,char,string "$ANTT_CACHE_DIR" 2>&1 | tail -n 3 | cut -c1-300
for kernel in new both; do
  timed "all of it from empty, by the checker alone ($kernel)" "$core" --kernel $kernel -j "$JOBS" "${limits[@]}" \
    --arena-nodes 4000000000 --allow-native-ext nat,char,string --show Build.Equation.same "$ANTT_CACHE_DIR" \
    equation.core.antt > core.$kernel.log 2>&1 || echo "exit $?"
  tail -n 5 core.$kernel.log | cut -c1-400
done
