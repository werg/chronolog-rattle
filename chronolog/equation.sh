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
# A calculation unfolds only what the proof names, so this names all that the backend may use.
named() {
  local library=$1 src=$2 name
  python3 -I "$here/unfoldable.py" "$library" "$src" | grep -v '\.Proof\.' | while read -r name; do
    # Only of modules that are imported.
    if compgen -G "$ANTT_CACHE_DIR/${name%.*}.oantt" > /dev/null; then printf ' %s' "$name"; fi
  done
}
unfolding=$(named WasmBackend "$here/../wasm/backend/src"; named WasmCompiler "$here/../wasm/compiler/src"
  named Wasm "$here/../wasm/model/src"; named RattleMini "$here/../rattle/bootstrap/backend/src"
  named native "$here/../antt/lib/native/src")
echo "$(wc -w <<< "$unfolding") names to unfold"
{ cat "$imports"
  printf 'from Build.%s use value as %s\n' Whole Whole Laid Laid Given Given
  printf 'pub same : bytes_of Whole Laid ≡ Given\nunfolding%s\nsame = refl\n' "$unfolding"
} > src/Equation.antt
grep -qx 'pub mod Equation' src/Lib.antt || echo 'pub mod Equation' >> src/Lib.antt
timed 'the equation, by antt' "$ANTT" check -j "$JOBS" "${limits[@]}" src/Equation.antt > equation.log 2>&1 || { grep -v warning: equation.log | cut -c1-1500 | tail -n 30; exit 1; }
tail -n 4 equation.log
du -sh "$ANTT_CACHE_DIR"
ls -l "$ANTT_CACHE_DIR"/Build.{Whole,Laid,Given,Equation}*.oantt
for kernel in new both; do
  timed "all of it from empty, by the checker alone ($kernel)" "$core" --kernel $kernel -j "$JOBS" "${limits[@]}" \
    --arena-nodes 4000000000 --allow-native-ext nat,char,string "$ANTT_CACHE_DIR" > core.$kernel.log 2>&1 || echo "exit $?"
  tail -n 4 core.$kernel.log | cut -c1-400
done
