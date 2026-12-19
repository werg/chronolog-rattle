#!/usr/bin/env bash
# Publishes site/ as the single commit of the gh-pages branch, which GitHub Pages serves.
# The branch holds build output only and is rewritten each time, so the main branch stays small.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
SITE=${SITE:-$ROOT/site}
REMOTE=$(git -C "$ROOT" remote get-url origin)
SOURCE_COMMIT=$(git -C "$ROOT" rev-parse --short HEAD)

# Only a whole site goes out: the page, the module, the stack test and the native answers that
# verify.html compares against, and nothing that names a folder of this machine.
for part in index.html antt.wasm.gz files.json stack-probe.wasm reference.json reference-surface.json; do
  [ -f "$SITE/$part" ] || { echo "deploy.sh: $SITE/$part is missing. Run scripts/build.sh, then scripts/verify.sh." >&2; exit 1; }
done
if LC_ALL=C grep -rqa "$HOME" "$SITE"; then
  echo "deploy.sh: a file in $SITE names $HOME. Nothing was published." >&2
  exit 1
fi
if [ -n "$(git -C "$ROOT" status --porcelain)" ]; then SOURCE_COMMIT=$SOURCE_COMMIT-dirty; fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
cp -R "$SITE/." "$WORK/"
git -C "$WORK" init -q -b gh-pages
git -C "$WORK" add -A
git -C "$WORK" -c user.name="$(git -C "$ROOT" config user.name)" -c user.email="$(git -C "$ROOT" config user.email)" \
  commit -q -m "Site built from $SOURCE_COMMIT"
git -C "$WORK" push -q --force "$REMOTE" gh-pages
echo "Pushed gh-pages (site built from $SOURCE_COMMIT)."
