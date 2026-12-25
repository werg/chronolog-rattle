#!/bin/bash
# check.sh [LAW-FOLDER WORK [SHELL.wasm [EXIT.wasm]]]: whether what is in this folder works. By itself: the linker, the claims and the plain words, in some seconds and
# anywhere. With a law's folder, such as chronolog/strategy, all the way from its source: its library, its checker, the submissions in LAW-FOLDER/tests and what members
# ask of each. That takes the built compiler (rattle/bootstrap.sh), CHRONOLOG for antt/image/general.sh, and some 25 minutes on 8 cores. WORK is a folder for what it makes; what is
# finished there stays, so a run that was broken off goes on. It ends with `all of it works`, or fails.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd)
node --test "$here"/*.test.mjs "$here/../tools/parts.test.mjs"
[ $# -ge 2 ] || { echo "the small ones pass; the law and its proofs weren't tried"; exit 0; }
folder=$1 work=$2; shift 2; mkdir -p "$work"; work=$(realpath "$work")
[ -f "$work/law/promise" ] || { rm -rf "$work/law"; "$here/law.sh" "$folder" "$work/law"; }
[ -f "$here/../out/checker.wasm" ] || "$here/../../antt/image/general.sh"
[ -f "$work/law.file" ] || "$here/cli.mjs" pin "$work/law" "$work/law.file" ${1:+--shell "$1"} ${2:+--exit "$2"}
[ -f "$work/admitted/done" ] || { rm -rf "$work/admitted"; KEEP=$work/admitted "$here/admit.test.sh" "$folder" "$work/law"; touch "$work/admitted/done"; }
"$here/law.test.sh" "$work/law" "$work/law.file" "$work"/admitted/*/
echo "all of it works"
