#!/bin/bash
# check.sh [LIBRARY...]: checks wasm/LIBRARY (all of them by default) with AnTT from an empty cache, and says
# what each took. A library passes if AnTT accepts every declaration, with no hole and no axiom.
set -uo pipefail
here=$(cd "$(dirname "$(realpath "$0")")/.." && pwd)
antt=$("$here/chronolog/antt.sh") || exit 1
"$here/rattle/bootstrap/mounts/generate.sh" || exit 1
export ANTT_CACHE_DIR=${ANTT_CACHE_DIR:-$here/chronolog/out/check.cache}
[ -n "${WARM:-}" ] || rm -rf "$ANTT_CACHE_DIR"
mkdir -p "$ANTT_CACHE_DIR"
failed=0
for library in "${@:-model}"; do
  log=$here/chronolog/out/check.$library.log
  (cd "$here/wasm/$library" && /usr/bin/time -f "%e s, %M KB at most in a process" \
    "$antt" check -j "${JOBS:-4}" --memory-limit "${MEMORY:-6GiB}" --step-limit 400000000000 src) > "$log" 2>&1
  status=$?
  [ $status = 0 ] || failed=1
  echo "== $library: exit $status, $(tail -1 "$log")"
  grep -v -e ' 0 rejected, 0 with holes' -e 'admitted (unchanged' "$log" | tail -"${LINES_SHOWN:-40}"
done
exit $failed
