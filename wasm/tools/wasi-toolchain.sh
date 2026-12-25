#!/usr/bin/env bash
# wasi-toolchain.sh: portable Rattle authoring & checking toolchain manager.
#
# Solves authoring toolchain availability across architectures (x86-64, ARM64, macOS, Linux, WASI):
#   --status               Report available native & WASI toolchain binaries
#   --antt                 Build native `antt` and `antt-core` for the current host architecture
#   --checker OUT.wasm     Build `antt-image.wasm` (wasm32-wasip1) for portable on-log proof checking
#   --bootstrap-wasm OUT   Compile Rattle's own compiler (`compiler/cli/bootstrap`) to portable `.wasm`
#                          using ONLY `antt` (`BACKEND=wasm stage0.sh`), runnable anywhere via `cli-host.mjs`
#                          UNTRIED: nobody has run this to its end yet, so there is no such module. Proofs of
#                          submissions are found with the native compiler, on Linux x86-64 alone
#   --native               On x86-64 Linux, bootstrap the fast native `rattle/build/rattle` compiler
set -euo pipefail

here=$(cd "$(dirname "$(realpath "$0")")/../.." && pwd)
arch=$(uname -m)
os=$(uname -s)

status() {
  echo "host: $os $arch"
  local antt_bin=""
  for cand in "${ANTT:-}" "$here/rattle/build/cargo/release/antt" "$here/antt/target/release/antt"; do
    [ -n "$cand" ] && [ -x "$cand" ] && { antt_bin=$cand; break; }
  done
  echo "  antt:             ${antt_bin:-missing (run --antt)}"
  local core_bin=""
  for cand in "$here/rattle/build/cargo/release/antt-core" "$here/antt/target/release/antt-core"; do
    [ -x "$cand" ] && { core_bin=$cand; break; }
  done
  echo "  antt-core:        ${core_bin:-missing (run --antt)}"
  local rattle_bin=""
  [ -x "$here/rattle/build/rattle" ] && rattle_bin="$here/rattle/build/rattle"
  echo "  rattle (native):  ${rattle_bin:-missing (x86-64: run --native)}"
  local boot_wasm=""
  [ -f "$here/wasm/out/rattle-bootstrap.wasm" ] && boot_wasm="$here/wasm/out/rattle-bootstrap.wasm"
  echo "  rattle (wasm):    ${boot_wasm:-missing (--bootstrap-wasm would build it, and is untried)}"
  local img_wasm=""
  for cand in "$here/wasm/out/antt-image.wasm" "$here/rattle/build/module/wasm32-wasip1/release/antt_image.wasm"; do
    [ -f "$cand" ] && { img_wasm=$cand; break; }
  done
  echo "  antt-image.wasm:  ${img_wasm:-missing (run --checker wasm/out/antt-image.wasm)}"
}

build_antt() {
  echo "Building native antt + antt-core for $os/$arch..." >&2
  "$here/antt/build.sh"
  env -C "$here/antt" cargo build --locked --release -p antt-core
}

build_checker() {
  local out=${1:-$here/wasm/out/antt-image.wasm}
  mkdir -p "$(dirname "$out")"
  echo "Building portable WASI proof checker ($out)..." >&2
  "$here/antt/image/module.sh" "$out"
  ls -lh "$out"
}

build_bootstrap_wasm() {
  local out=${1:-$here/wasm/out/rattle-bootstrap.wasm}
  mkdir -p "$(dirname "$out")"
  local work="${WORK:-$here/wasm/out/rattle-bootstrap.work}"
  mkdir -p "$work"
  export ANTT=${ANTT:-$("$here/antt/build.sh")}
  export BACKEND=wasm
  export WORK="$work"
  export SKIPPED="$here/rattle/bootstrap/skipped"
  export UNCOMPILED="$here/rattle/bootstrap/uncompiled"
  # Generate the crate dependency manifest for compiler/cli/bootstrap using bootstrap/steps.sh helpers
  (
    cd "$here/rattle"
    source bootstrap/steps.sh
    generate_sources
    bootstrap/mounts/generate.sh
    for crate in $(crates compiler/cli/bootstrap); do
      echo "$(name "$crate") $PWD/$(root "$crate")" $(for dep in $(dependencies "$crate"); do name "$dep"; done)
    done > "$work/bootstrap.crates"
  )
  echo "Compiling Rattle compiler (bootstrap) to portable WebAssembly via AnTT (BACKEND=wasm)..." >&2
  "$here/rattle/reference/stage0/stage0.sh" --unproved "$work/bootstrap.crates" "$out"
  ls -lh "$out"
}

build_native() {
  if [ "$arch" != "x86_64" ] || [ "$os" != "Linux" ]; then
    echo "error: native rattle/build/rattle requires Linux x86-64 (this host is $os/$arch)." >&2
    echo "hint: --checker builds the checker, which runs anywhere. To find proofs takes a Linux x86-64 machine." >&2
    exit 1
  fi
  "$here/rattle/bootstrap.sh"
}

case "${1:---status}" in
  --status) status ;;
  --antt) build_antt ;;
  --checker) build_checker "${2:-}" ;;
  --bootstrap-wasm) build_bootstrap_wasm "${2:-}" ;;
  --native) build_native ;;
  *)
    echo "usage: $0 [--status | --antt | --checker OUT.wasm | --bootstrap-wasm OUT.wasm | --native]" >&2
    exit 2
    ;;
esac
