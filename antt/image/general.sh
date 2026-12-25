#!/bin/bash
# general.sh [OUT.wasm]: the checker that serves every law (default wasm/out/checker.wasm): module.sh's, as a device runs it, metered and with its deep calls in memory
# (metered.mts). `law.mjs` in wasm/answers puts a law into it. MODULE: module.sh's module, if there is one already. CHRONOLOG: the folder of Chronolog.
# MEMORY: how many MiB a check may take, 2048 if it isn't said. The package has that one, so a law for others to check keeps to it.
# **Another one of these makes another checker of each law,** so a law has to be pinned again for it.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) out=${1:-$here/../../wasm/out/checker.wasm}
: "${CHRONOLOG:?the folder of Chronolog}"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
mkdir -p "$(dirname "$out")"
[ -n "${MODULE:-}" ] || { MODULE=$work/module.wasm; "$here/module.sh" "$MODULE"; }
"$CHRONOLOG/node_modules/.bin/tsx" "$here/metered.mts" "$CHRONOLOG" "$MODULE" "$out" "${MEMORY:-2048}"
