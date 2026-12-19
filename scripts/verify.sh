#!/usr/bin/env bash
# Checks the WebAssembly build against a native build of the same sources, on upstream's own
# fixtures. Run scripts/build.sh first. It builds the native antt, compares the two under Node
# (exit status and both streams, byte for byte), and records the native answers in
# build/reference.json and build/reference-surface.json, which verify.html uses to make the
# same comparison inside a browser.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BUILD=${BUILD:-$ROOT/build}
SITE=${SITE:-$ROOT/site}
SOURCE=$BUILD/rattle

(
  cd "$SOURCE/antt"
  CARGO_TARGET_DIR="$BUILD/target" cargo build --locked --release --package antt \
    --config profile.release.lto=false --config profile.release.codegen-units=16
)

FILES=$BUILD/files
rm -rf "$FILES/fixtures" && cp -RL "$SOURCE/antt/fixtures" "$FILES/fixtures"

NATIVE=$BUILD/target/release/antt
MODULE=$BUILD/target/wasm32-wasip1/release/antt.wasm
node "$ROOT/tools/compare.mjs" "$NATIVE" "$MODULE" "$FILES" "$BUILD/compare-core.json" fixtures/accept fixtures/reject
node "$ROOT/tools/compare.mjs" "$NATIVE" "$MODULE" "$FILES" "$BUILD/compare-surface.json" fixtures/surface
node "$ROOT/tools/reference.mjs" "$NATIVE" "$FILES" "$BUILD/reference.json"
cp "$BUILD"/reference*.json "$SITE/"
echo "Wrote the native answers to $SITE. Open verify.html on the served site to compare in a browser."
