#!/bin/bash
# module.sh OUT.wasm: builds the checker as a module (antt/crates/antt-image). Small matters more than fast here, since a device compiles all
# of it: optimizing for size halves the code, and a check takes as long as before.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")/../.." && pwd) out=$(realpath "$1")
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$here/rattle/build/module}
export CARGO_PROFILE_RELEASE_OPT_LEVEL=s CARGO_PROFILE_RELEASE_LTO=fat CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1 CARGO_PROFILE_RELEASE_STRIP=true
# The stack has to be at least `antt_terms::STACK_BYTES` and 1 MiB. Paths leave the module, so that it is the same wherever it is built.
export RUSTFLAGS="-Cpanic=unwind -Clink-arg=-zstack-size=8388608 --remap-path-prefix=$here=/fork --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"
cd "$here/antt"
RUSTFLAGS="$RUSTFLAGS --remap-path-prefix=$(rustc --print sysroot)=/rust" \
  cargo build --locked --release -j "${JOBS:-4}" -p antt-image --target wasm32-wasip1 -Zbuild-std=std,panic_unwind
cp "$CARGO_TARGET_DIR/wasm32-wasip1/release/antt_image.wasm" "$out"
