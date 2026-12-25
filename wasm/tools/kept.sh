#!/bin/bash
# kept.sh FOLDER: the theorem that the module of the program in FOLDER, as a file, keeps the promise of its specs, `Wasm.Promise.FileKeeps Passes FILE`,
# checked by antt-core alone. ../answers/build.sh runs it, after proved.sh, told/check.sh and wasm.sh, which built the module from proved.sh's MIR.
# The file is NAME.wasm of out/wasm/NAME. In out/NAME.kept it leaves
#   NAME.wasm      the module
#   library.a      what the proof asks of the libraries and of the promise, theorems without their proofs (antt-cut); all of it was checked just before
#   submission.a   the rest: the program's own proof
#   vouched        the names of those theorems, for whoever loads the library
#   statement      what is asked: that `Kept.program` proves the promise of this file (../answers/statement.mjs)
# The library serves this submission and those that ALSO_FOR names (archives, with a space between), and whatever else cites only what these cite and the logic of
# ../answers/offer. With LAW, a folder that ../answers/law.sh made, its library is taken instead, so what passes here passes there.
# The program needs: `Passes` in specs/Promise.antt, `main` with `always io { Own (Answers Passes) io.log }`, and `stable` in kept/Lib.antt.
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "$(realpath "$0")")/.." && pwd) name=$(basename "$(realpath "$1")")
fork=$(cd "$here/.." && pwd) jobs=${JOBS:-8}
antt=${ANTT:-$("$fork/antt/build.sh")}
core=${CORE:-$(dirname "$antt")/antt-core} cut=${CUT:-$(dirname "$antt")/antt-cut}
build=$here/out/wasm/$name proved=$here/out/$name.proved
libraries=${LIBRARIES:-$(ls -td "$here"/out/proved/*/ | head -1)}
out=$here/out/$name.kept; rm -rf "$out"; mkdir -p "$out/own"
export ANTT=$antt JOBS=$jobs LC_ALL=C
limits=(--step-limit 400000000000 --memory-limit 50GiB)
say() { echo "$name: $*" >&2; }
timed() { local what=$1; shift; /usr/bin/time -f "$name: $what: %e s, %U s of processors, %M KB" "$@"; }
cp "$build/$name.wasm" "$out/"
# (nobody should find a module here that has no proof)
trap '[ $? = 0 ] || rm -f "$out/$name.wasm"' EXIT

# What the module's build has shown last is on no file yet, since a run keeps what the module in hand imports, and not that itself.
cd "$build"
export ANTT_CACHE_DIR=$PWD/cache
printf 'use Build.%s\n' Checked Laid Whole > src/Ready.antt
grep -qx 'pub mod Ready' src/Lib.antt || echo 'pub mod Ready' >> src/Lib.antt
timed "the build's modules" "$antt" check -j "$jobs" "${limits[@]}" src/Ready.antt > "$out/ready.log" 2>&1 || { tail -30 "$out/ready.log" >&2; exit 1; }
tail -1 "$out/ready.log" >&2

# What the kernel computes: the backend gives this file, of a valid module.
mkdir "$out/all"
cp -lfr "$here/out/told/cache/." "$out/all/" && cp -lfr "$build/cache/." "$out/all/"
cd "$out"
# (functions of up to 1,000 bytes in all are computed together: more takes more memory, less more time)
{
  printf '"Kept.file" : "Wasm.File.File"\n"Kept.file" = '; node "$here/answers/statement.mjs" "$name.wasm" --file; echo
  node "$here/tools/parts.mjs" "$name.wasm" '"WasmBackend.Program.module_of" "Build.Whole.value" "Build.Laid.value"' "${GROUP:-1000}"
  if [ "${OPTIMIZE:-0}" = 1 ]; then
    echo "$name: OPTIMIZE=1 transforms crates via listing optimize and requires an ArePassed witness between written and optimized crates; use BACKEND_OPT=1 for zero-added-trust Sinking+Checks." >&2
    exit 1
  elif [ "${BACKEND_OPT:-0}" = 1 ]; then
    cat << END
"Kept.program" : "Wasm.Promise.FileKeeps" "Rattle-$name-specs.Promise.Passes" "Kept.file"
"Kept.program" = "Told.Kept.kept_checked" "Rattle-$name-specs.Promise.Passes" "Kept-$name.stable" "Build.Whole.limits" "Build.Crates.value" "Build.Crates.value"
  ("WasmBackend.Loading.with_inputs" "Build.Indices.value") "Build.Whole.main"
  ("Rattle-$name-contracts.main-guarantee" {0} ("RattleSpecs.ThisTarget.targeting" "RattleLanguage.Target.x86_64")) (λ events it. it) ("Program.theorem" {0})
  ("WasmBackend.Proof.PlatformOptimized.ArePassed.as_written" ("RattleGuarantees.Crates.link" "RattleLanguage.Target.x86_64" "Build.Whole.limits" "RattleLinux.SystemCalls.linux_calls" "Build.Crates.value"))
  "Build.Laid.value" "Kept.file" "Build.Checked.are_indices" "Kept.groups" "Kept.codes" "Kept.front" "Kept.back"
  "Kept.parted" "Kept.coded" "Kept.begins" "Kept.ends" "Kept.whole" "Kept.room"
END
  else
    cat << END
"Kept.program" : "Wasm.Promise.FileKeeps" "Rattle-$name-specs.Promise.Passes" "Kept.file"
"Kept.program" = "Told.Kept.kept" "Rattle-$name-specs.Promise.Passes" "Kept-$name.stable" "Build.Whole.limits" "Build.Crates.value"
  ("WasmBackend.Loading.with_inputs" "Build.Indices.value") "Build.Whole.main"
  ("Rattle-$name-contracts.main-guarantee" {0} ("RattleSpecs.ThisTarget.targeting" "RattleLanguage.Target.x86_64")) (λ events it. it) ("Program.theorem" {0})
  "Build.Laid.value" "Kept.file" "Build.Checked.are_indices" "Kept.groups" "Kept.codes" "Kept.front" "Kept.back"
  "Kept.parted" "Kept.coded" "Kept.begins" "Kept.ends" "Kept.whole" "Kept.room"
END
  fi
} > equations
timed 'to write the equations' python3 -I "$fork/antt/tools/equation.py" "$antt" "$out/all" Kept.open < equations > kept.core.antt
folders=("$libraries/linux")
for crate in core os access global bump heap alloc std answers; do
  for step in contracts theorem typing; do [ ! -d "$libraries/$crate.$step.cache" ] || folders+=("$libraries/$crate.$step.cache"); done
done
mv all/{Build.*,Kept-$name}.oantt own/ && rm -f all/Kept-*
# (what proving this program has shown goes with it, also where it is about a library's crates: which of those it is depends on the program)
for cache in "$proved/$name.theorem.cache" "$proved/$name.mir.cache"; do
  while read -r file; do
    [ -e "all/$file" ] || { mkdir -p "own/$(dirname "$file")"; ln -f "$cache/$file" "own/$file"; }
  done < <(find "$cache" -name '*.oantt' -printf '%P\n')
done
# All of it at once, from nothing. (Excluded middle and choice are declared in antt's own library; the theorem has to rest on neither.)
timed 'all of it, by the checker alone' "$core" --kernel new -j "$jobs" "${limits[@]}" --arena-nodes 4000000000 --allow-native-ext nat,char,string \
  --allow-axioms Prim.Axiom.lem,Prim.Axiom.ac --show Kept.program --hashes --write kept.items "${folders[@]}" all own kept.core.antt > whole.log 2>&1 ||
  { tail -5 whole.log | cut -c1-2000 >&2; exit 1; }
tail -4 whole.log | cut -c1-300 >&2
node "$here/answers/statement.mjs" "$name.wasm" "Rattle-$name-specs.Promise.Passes" > statement
# The same again as others get it: the libraries' part, checked just now, and the program's.
"$cut" kept.a --pack Kept=kept.items
"$cut" submission.a --from own kept.a --over "${folders[@]}" all --whole Kept.program > submission.log
if [ -n "${LAW:-}" ]; then
  cp "$LAW"/{library.a,vouched} .
else
  "$cut" library.a --from "${folders[@]}" all --for submission.a ${ALSO_FOR:-} --all "$(sed 's/$/./' "$here/answers/offer" | paste -sd,)" > library.log
  { printf '%s,' "$(cat library.a.statements)"; echo Prim.Axiom.lem,Prim.Axiom.ac; } > vouched && rm library.a.statements
fi
rm -rf all own kept.a kept.items
xz -9e --keep submission.a
wc -c library.a submission.a submission.a.xz >&2
timed 'both parts, one thread' "$core" --kernel new -j 1 "${limits[@]}" --arena-nodes 40000000 --allow-native-ext nat,char,string \
  --allow-axioms @vouched --proves @statement library.a submission.a 2>&1 | tail -4 | cut -c1-300 >&2
timed "the libraries' part alone" "$core" --kernel new -j 1 "${limits[@]}" --arena-nodes 40000000 --allow-native-ext nat,char,string \
  --allow-axioms @vouched library.a 2>&1 | tail -2 | cut -c1-300 >&2
