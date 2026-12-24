#!/bin/bash
# build.sh: builds AnTT, if it isn't yet, and prints where it is. It runs on x86-64 and on ARM.
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")/.." && pwd)
antt=$here/rattle/build/cargo/release/antt
if [ ! -x "$antt" ]; then
  export PATH=$PATH:$HOME/.cargo/bin CARGO_TARGET_DIR=$here/rattle/build/cargo RUSTUP_HOME=${ANTT_RUSTUP:-$here/rattle/build/rustup}
  export CARGO_PROFILE_RELEASE_LTO=${LTO:-off} CARGO_PROFILE_RELEASE_CODEGEN_UNITS=${UNITS:-16}
  channel=$(sed -n 's/^channel = "\(.*\)"/\1/p' "$here/antt/rust-toolchain.toml")
  chain=$RUSTUP_HOME/toolchains/$channel-$(uname -m)-unknown-linux-gnu
  [ -x "$chain/bin/cargo" ] || (cd "$here/antt" && rustup toolchain install --profile minimal) >&2
  # The toolchain itself, and not whichever cargo the machine has.
  export PATH=$chain/bin:$PATH
  [[ $(rustc --version) == *nightly* ]] || { echo "error: $(rustc --version) isn't $channel" >&2; exit 1; }
  (cd "$here/antt" && cargo build --locked --release -j "${JOBS:-4}" -p antt -p antt-core) >&2
fi
echo "$antt"
