#!/usr/bin/env bash
# Runs the three cases of tests/stack-probe under Node: a module built with the checker's flags
# that panics, then runs out of the engine's call stack, then of its own stack, each time inside
# `catch_unwind`. The panic must be caught, and the two overflows must end the run, each in its own
# way: the code after them, and the destructor of a value they cut through, print "WENT ON" if
# they are ever reached. Run scripts/build.sh first; verify.html runs the same module in a browser.
set -uo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BUILD=${BUILD:-$ROOT/build}
MODULE=$BUILD/target-probe/wasm32-wasip1/release/stack-probe.wasm

failed=0
for case in panic engine linear; do
  said=$(node --no-warnings "$ROOT/tools/run-node.mjs" "$MODULE" "$ROOT" "$case" 2>&1)
  echo "== $case"
  grep -E 'panic caught|WENT ON|Error' <<<"$said" | head -2
  case $case in
    panic) grep -q 'panic caught: true' <<<"$said" || failed=1 ;;
    engine) grep -q 'RangeError' <<<"$said" || failed=1 ;;
    linear) grep -q 'RuntimeError' <<<"$said" || failed=1 ;;
  esac
  case $case in
    panic) ;;
    *) if grep -q 'WENT ON' <<<"$said"; then failed=1; fi ;;
  esac
done
if [ "$failed" -ne 0 ]; then echo "FAILED: see above"; fi
exit "$failed"
