#!/bin/bash
# admit.sh LAW SUBMISSION: may somebody's code run under this law? LAW is the folder of a program that answers (build.sh says what is in it), with a file
# `theirs` that lists which of its files others may hand in, one path a line. SUBMISSION is a folder with those files, by their names alone;
# where one isn't there, LAW's own stands. Everything else, and so the promise, is LAW's.
# It ends with ADMITTED or NOT ADMITTED, and in the first case leaves the module and its proof where the last line says.
# If it isn't admitted, the last lines say why in plain words, where `plain.mjs` knows how. LAW/words has the law's own sentences for that.
# What decides is the checker's answer to a question made of the module's bytes and LAW's own promise. The compiler's messages only help to get there.
set -uo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) law=$(realpath "$1") submission=$(realpath "$2") name=$(basename "$1")
no() { echo "${1:+$1$'\n'}NOT ADMITTED: $(basename "$submission")"; exit 1; }
[ -d "$submission" ] && [ -n "$(ls "$submission")" ] || no "there is nothing in $2"
mkdir -p "$here/../out/admit"
exec 9> "$here/../out/admit/$name.lock"; flock 9
at=$here/../out/admit/$name; rm -rf "$at"; cp -r "$law" "$at"
for file in "$submission"/*; do
  path=$(grep -Ex "(.*/)?$(basename "$file" | sed 's/[^A-Za-z0-9_]/\\&/g')" "$law/theirs") || no "$(basename "$file") isn't yours to hand in, but: $(sed 's|.*/||' "$law/theirs" | paste -sd' ')"
  [ -f "$file" ] && [ ! -L "$file" ] || no "$(basename "$file") is no plain file"
  cp "$file" "$at/$path"
done
"$here/build.sh" "$at" 2>&1 | tee "$at/messages" || { node "$here/plain.mjs" "$law" < "$at/messages"; no; }
echo "ADMITTED: $(basename "$submission"): $(realpath "$here/../out/$name.kept")"
