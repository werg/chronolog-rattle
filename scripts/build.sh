#!/usr/bin/env bash
# Builds the site from scratch: Rattle's sources at the pinned commit, the patch, antt compiled to
# WebAssembly, the proof sources packed for the page, and the licenses. Output: site/.
set -euo pipefail

UPSTREAM=https://github.com/anthropics/rattle
COMMIT=3237c1496bb7566637d2bacf51c67d8c984d4e56

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BUILD=${BUILD:-$ROOT/build}
SITE=${SITE:-$ROOT/site}
SOURCE=$BUILD/rattle

# 1. Rattle at the pinned commit, checked out without the folders that antt's build does not read.
if [ ! -d "$SOURCE/.git" ]; then
  git init -q "$SOURCE"
  git -C "$SOURCE" remote add origin "$UPSTREAM"
  git -C "$SOURCE" sparse-checkout set --no-cone '/*' '!/rattle/' '!/x86-model/' '!/antt/mathlib/'
fi
git -C "$SOURCE" fetch -q --depth 1 origin "$COMMIT"
git -C "$SOURCE" checkout -q --force FETCH_HEAD
git -C "$SOURCE" clean -fdq
git -C "$SOURCE" apply "$ROOT/patches/antt-wasm32.patch"

# 2. The toolchain that upstream pins, with what a WebAssembly build of std needs.
TOOLCHAIN=$(sed -n 's/^channel = "\(.*\)"/\1/p' "$SOURCE/antt/rust-toolchain.toml")
rustup toolchain install "$TOOLCHAIN" --profile minimal --component rust-src --target wasm32-wasip1

# 3. antt for wasm32-wasip1. The kernels need unwinding panics, so std is rebuilt with them.
#    The linker gives the module a 64 MiB stack, which STACK_BYTES in antt-terms counts on, and
#    places it first, so that running off its end runs off the memory and is a trap, not a write
#    over the module's data. It also caps the memory at 2 GiB: the addresses just below 4 GiB,
#    where a pointer that ran off the start of the memory would land, then never exist.
#    The remapped prefixes keep this machine's paths out of the module's panic messages.
SYSROOT=$(rustc "+$TOOLCHAIN" --print sysroot)
for path in "$SYSROOT" "${CARGO_HOME:-$HOME/.cargo}" "$SOURCE"; do
  case $path in
    *[[:space:]]*) echo "build.sh: \"$path\" has a space in it, which the compiler flags below cannot carry. Build from a path without one." >&2; exit 1 ;;
  esac
done
REMAP="--remap-path-prefix=$SYSROOT=/rust --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$SOURCE=/rattle"
FLAGS="-C panic=unwind -C link-arg=-zstack-size=67108864 -C link-arg=--stack-first -C link-arg=--max-memory=2147483648 $REMAP"
(
  cd "$SOURCE/antt"
  CARGO_TARGET_DIR="$BUILD/target" RUSTFLAGS="$FLAGS" \
    cargo build --locked --release -p antt-web --target wasm32-wasip1 -Z build-std=std,panic_unwind \
    --config profile.release.lto=false --config profile.release.codegen-units=16 \
    --config profile.release.strip=true
)

#    The stack test's module (tests/stack-probe), with the same toolchain and flags.
(
  cd "$ROOT/tests/stack-probe"
  CARGO_TARGET_DIR="$BUILD/target-probe" RUSTFLAGS="$FLAGS" \
    cargo "+$TOOLCHAIN" build --locked --release --target wasm32-wasip1 -Z build-std=std,panic_unwind
)

# 4. The proof sources that the page offers. Upstream's library is full of symbolic links,
#    which the page's file system does not have, so the copies follow them.
FILES=$BUILD/files
rm -rf "$FILES" && mkdir -p "$FILES/docs"
cp -RL "$SOURCE/antt/lib" "$FILES/lib"
cp -RL "$SOURCE/antt/docs/primer" "$FILES/docs/primer"
cp -R "$ROOT/examples/play" "$FILES/play"

# 5. The site.
rm -rf "$SITE" && mkdir -p "$SITE"
cp "$ROOT"/web/* "$SITE/"
touch "$SITE/.nojekyll"
gzip -9 -n -c "$BUILD/target/wasm32-wasip1/release/antt.wasm" > "$SITE/antt.wasm.gz"
cp "$BUILD/target-probe/wasm32-wasip1/release/stack-probe.wasm" "$SITE/stack-probe.wasm"
node "$ROOT/tools/bundle.mjs" "$FILES" "$SITE/files.json" lib docs/primer play
node "$ROOT/tools/licenses.mjs" "$SOURCE" "$SITE/licenses"
(cd "$BUILD/target/wasm32-wasip1/release" && shasum -a 256 antt.wasm) > "$SITE/antt.wasm.sha256"
if [ -f "$BUILD/reference.json" ]; then cp "$BUILD"/reference*.json "$SITE/"; fi

echo "Built $SITE. Serve it with: python3 -m http.server 8377 --bind 127.0.0.1 --directory $SITE"
