#!/usr/bin/env bash
# Runs upstream's own unit tests of the three crates that hold the checker's memory code
# (antt-appendvec, antt-judge and antt-values), built for WebAssembly. Each test runs alone in a
# fresh instance under Node, as each check does on the page. Run scripts/build.sh first.
# Tests that start threads cannot pass here: tools/unit-tests.mjs sorts what does not pass by reason,
# and fails if the tests that do not pass are not the ones it knows.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BUILD=${BUILD:-$ROOT/build}

BINARIES=$(
  cd "$BUILD/rattle/antt"
  CARGO_TARGET_DIR="$BUILD/target-tests" \
  RUSTFLAGS="-C panic=unwind -C link-arg=-zstack-size=67108864 -C link-arg=--stack-first -C link-arg=--max-memory=2147483648" \
    cargo test --locked --no-run --target wasm32-wasip1 -Z build-std=std,panic_unwind,test \
    --package antt-appendvec --package antt-judge --package antt-values --message-format=json |
    node -e '
      const lines = require("fs").readFileSync(0, "utf8").split("\n").filter(Boolean);
      for (const it of lines.map((line) => JSON.parse(line))) if (it.profile?.test && it.executable) console.log(it.executable);
    '
)
# shellcheck disable=SC2086
node "$ROOT/tools/unit-tests.mjs" "$BUILD/rattle/antt" "$BUILD/unit-tests.json" $BINARIES
