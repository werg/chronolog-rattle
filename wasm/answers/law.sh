#!/bin/bash
# law.sh LAW OUT: what others need to hand in programs under a law. LAW is the folder of a program that answers and says which of its files are others' (admit.sh).
# In OUT it leaves
#   library.a  what a submission's proof may cite, theorems without their proofs: all that LAW's own program and its samples cite, and the logic (`offer`). All of
#              it was checked just before
#   vouched    the names of those theorems
#   promise    the name of what is promised
#   own/, samples/NAME/   LAW's own program and each folder in LAW/examples, with their proofs
# **A submission may use the functions of Rattle's library that LAW or a sample uses.** Whoever wants to offer more adds a sample that uses it. What a sample
# adds is 0.2 to some 5 MB (`BTreeMap`), and all of the usual crates would be 250 MB, which is too much for a member's device.
# Then `LAW=OUT admit.sh LAW SUBMISSION` says whether somebody's program gets in, and `cli.mjs pin` puts it into one file for a ledger's members.
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) law=$(realpath "$1") name=$(basename "$(realpath "$1")") out=$2
kept=$here/../out/$name.kept
[ ! -e "$out" ] || { echo "$out is there already" >&2; exit 2; }
mkdir -p "$out/samples"; out=$(realpath "$out"); unset LAW
take() { mkdir -p "$1"; cp "$kept"/{"$name.wasm",submission.a,statement} "$1/"; }
for sample in "$law"/examples/*/; do
  [ -d "$sample" ] || continue
  "$here/admit.sh" "$law" "$sample"
  take "$out/samples/$(basename "$sample")"
done
ALSO_FOR=$(find "$out/samples" -name submission.a | sort | paste -sd' ') "$here/build.sh" "$law"
take "$out/own"
cp "$kept"/{library.a,vouched} "$out/"
echo "Rattle-$name-specs.Promise.Passes" > "$out/promise"
