#!/bin/bash
# run.sh LIBRARY.a IMAGE.wasm...: the images hold the library. Each has to give the native checker's verdict on small proofs that nest up to
# 100,000 deep, and on 60 files with one bit changed, or none (status 3). It may never pass what the native checker does not.
# A metered image has to use the same fuel each time, to end with that much, and to give no verdict with one less.
set -uo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd); fork=$(cd "$here/../.." && pwd)
antt=$("$fork/chronolog/antt.sh") || exit 1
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
stated() { "$core" "${native[@]}" --show Sub.deep --hashes "$library" "$1" | sed -n 's/.*statement of "Sub.deep": \([0-9a-f]*\);.*/\1/p'; }
declare -A hash; failed=0
for it in "$at"/*-*00.a; do hash[$(basename "$it" .a)]=$(stated "$it"); done
for image in "$@"; do
  declare -A n=([0]=0 [1]=0 [3]=0)
  for it in "$at"/*.a; do
    name=$(basename "$it" .a) of=eq-300; [[ $name = forged-* ]] || of=$name
    asked=(--proves "Sub.deep=${hash[$of]}")
    "$core" "${native[@]}" --offer std. "${asked[@]}" "$library" "$it" > "$at/out" 2>&1; want=$?
    node "$fork/chronolog/check-over.mjs" "$image" "$it" "${asked[@]}" > "$at/out" 2>&1; got=$?
    n[$got]=$((${n[$got]:-0} + 1))
    [ $got = $want ] || [ $got = 3 ] || { echo "$name: status $got, but $want of the native checker"; failed=1; }
    [ $got != 3 ] || echo "$name: no verdict: $(grep -v '^ \|^$' "$at/out" | tail -2 | head -1 | cut -c1-150)"
  done
  check() { FUEL=$1 node "$fork/chronolog/check-over.mjs" "$image" "$at/con-3000.a" --proves "Sub.deep=${hash[con-3000]}" 2>&1 || :; }
  used=$(check $((2 ** 60)) | sed -n 's/.*; fuel \([0-9]*\)$/\1/p')
  if [ -n "$used" ]; then
    check "$used" | grep -q "^status 0;.*; fuel $used$" || { echo "with its own fuel, $used, con-3000 does not pass"; failed=1; }
    for less in $((used - 1)) $((used / 2)); do
      check "$less" | grep -q '^status 3;' || { echo "with fuel $less in place of $used con-3000 has a verdict"; failed=1; }
    done
  fi
  echo "$image: ${n[0]} passed, ${n[1]} refused, ${n[3]} without a verdict"
done
exit $failed
