#!/bin/bash
# run.sh LIBRARY.a IMAGE.wasm...: the images hold the library. Each has to give the native checker's verdict on small proofs that nest up to
# 100,000 deep, on proofs of something else than was asked, and on 60 files with one bit changed, or none (status 3). It may never pass what the native checker does not.
# A metered image (of 128 MiB: `MEMORY=128 general.sh`) has to use the same fuel each time, to end with that much, and to give no verdict with one less.
set -uo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd); root=$(cd "$here/../.." && pwd)
antt=$("$root/build.sh") || exit 1
core=${CORE:-$(dirname "$antt")/antt-core} library=$(realpath "$1"); shift
at=$(mktemp -d) || exit 1; trap 'rm -rf "$at"' EXIT
native=(--kernel new --allow-native-ext nat,char,string)
"$here/make.py" "$at/deep" || exit 1
for it in "$at"/deep/*; do
  (cd "$it" && ANTT_CACHE_DIR=$at/cache "$antt" check --step-limit 40000000000 src > "$it/log" 2>&1) || { tail -5 "$it/log"; exit 1; }
  file=$(find "$at/cache" -name Sub.oantt)
  "$here/forge.py" "$file" "$at/$(basename "$it").a" || exit 1
  [ "$(basename "$it")" = eq-300 ] && for k in $(seq 60); do "$here/forge.py" "$file" "$at/forged-$k.a" "$k" || exit 1; done
done
failed=0
for image in "$@"; do
  declare -A n=([0]=0 [1]=0 [3]=0)
  for it in "$at"/*.a; do
    name=$(basename "$it" .a) of=eq-300; [[ $name = forged-* ]] || of=$name
    asked=(--proves "@$at/deep/$of/asked")
    "$core" "${native[@]}" --offer std.,native. "${asked[@]}" "$library" "$it" > "$at/out" 2>&1; want=$?
    node "$root/image/check-over.mjs" "$image" "$it" "${asked[@]}" > "$at/out" 2>&1; got=$?
    [[ $name != wrong-* || $want = 1 ]] || { echo "$name: the native checker gives status $want for a proof of something else"; failed=1; }
    n[$got]=$((${n[$got]:-0} + 1))
    ! grep -qx passed "$at/out" || { echo "$name: the module says 'passed' itself, which is for its status to tell"; failed=1; }
    [ $got = $want ] || [ $got = 3 ] || { echo "$name: status $got, but $want of the native checker"; failed=1; }
    [ $got != 3 ] || echo "$name: no verdict: $(grep -v '^ \|^$' "$at/out" | tail -2 | head -1 | cut -c1-150)"
  done
  check() { FUEL=$1 node "$root/image/check-over.mjs" "$image" "$at/con-3000.a" --proves "@$at/deep/con-3000/asked" 2>&1 || :; }
  used=$(check $((2 ** 60)) | sed -n 's/.*; fuel \([0-9]*\)$/\1/p')
  if [ -n "$used" ]; then
    check "$used" | grep -q "^passed; .*; fuel $used$" || { echo "with its own fuel, $used, con-3000 does not pass"; failed=1; }
    for less in $((used - 1)) $((used / 2)); do
      check "$less" | grep -q '^refused; status 3;' || { echo "with fuel $less in place of $used con-3000 has a verdict"; failed=1; }
    done
    # A device with less memory than the image declares: whatever needs more than it has isn't judged there, and is judged elsewhere.
    poor() { node --wasm-max-mem-pages="$1" "$root/image/check-over.mjs" "$image" "$at/$2.a" --proves "@$at/deep/${3:-$2}/asked" 2>&1 || :; }
    first=$(node -e 'const m = new WebAssembly.Module(fs.readFileSync(process.argv[1])), c = new Proxy({}, {get: () => () => 0}); console.log(new WebAssembly.Instance(m, new Proxy({}, {get: () => c})).exports.memory.buffer.byteLength / 65536)' "$image")
    poor "$first" con-300 | grep -q '^passed; ' || { echo "con-300 needs more memory than it had"; failed=1; }
    poor "$first" con-100000 | grep -q '^not judged ' || { echo "con-100000 is judged with too little memory"; failed=1; }
    # What needs more than the image declares is refused, also there.
    head -c 20000000 /dev/zero > "$at/fits.a"; head -c 130000000 /dev/zero > "$at/large.a"
    for has in 65536 "$first"; do
      poor "$has" large con-300 | grep -q '^refused; status 3;' || { echo "more than the declared memory isn't refused, of $has pages"; failed=1; }
    done
    poor 65536 fits con-300 | grep -q '^refused; status 1;' || { echo "20 MB that are no archive aren't refused"; failed=1; }
    poor "$first" fits con-300 | grep -q '^not judged ' || { echo "20 MB are judged with too little memory"; failed=1; }
    poor $((first - 1)) con-300 | grep -q '^not judged ' || { echo "con-300 is judged where the image doesn't fit"; failed=1; }
  fi
  echo "$image: ${n[0]} passed, ${n[1]} refused, ${n[3]} without a verdict"
done
exit $failed
