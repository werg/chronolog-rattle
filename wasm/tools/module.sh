#!/bin/bash
# module.sh OUTPUT: compiles the MIR in this folder's module Whole, a `Source`, to WebAssembly, by
# WasmBackend.Program. The folder is a project named Build (rattle/bootstrap/modules.sh), its file
# `statics` lists the ids of the statics, in order, and its file `main` has main's id.
#
# This is to the WebAssembly backend what rattle/bootstrap/assemble.sh is to the x86-64 one, and its
# survey is that script's (Apache-2.0, Anthropic PBC).
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "$(realpath "$0")")/.." && pwd) output=$(realpath "$1")
R=${RATTLE:-$here/../rattle}
main=$(cat main)
rm -rf Survey* Bytes Laid callees callees_all datums own_stubs _* src/{StepSurvey,StepBytes,Laid}*
sed -Ei '/Survey|Bytes|Laid/d' src/Lib.antt
{ cat "$R/bootstrap/imports"; echo 'from WasmBackend.Program use Layout, bytes_in_pieces'; } > imports
export imports=$PWD/imports
source "$R/bootstrap/modules.sh"
survey() {
  echo "$2" | evaluate "$1" 'List String' "${@:3}"
  tr ';' '\n' < "$1" | grep -oE '(needs|code|stub|missing|constant|data|zeros|local) [^"]*[^" ]' > "$1.lines" || [ $? = 1 ]
}
survey_batch() { survey "Survey$1" "survey Whole [ $(paste -sd, "$1") ]" Whole; }
export -f survey survey_batch
survey SurveyMain "first_need Whole" Whole
[ ! -s statics ] || sed 's/^/needs static_item /' statics > SurveyStatics.lines
: > seen
for ((round = 1000; ; round++)); do
  sed -n 's/^needs //p' Survey*.lines | sort -u | comm -23 - seen > new
  [ -s new ] || break
  count=$(wc -l < new)
  echo "survey: $count items" >&2
  sort -o seen seen new
  lines=$(((count + JOBS - 1) / JOBS))
  split --lines=$((lines < 40 ? 40 : lines > 300 ? 300 : lines)) new "_${round}_"
  printf '%s\n' "_${round}_"* | each survey_batch
done
cat Survey*.lines | grep -v '^needs' | sort -u | sort -s -k2,2n > items
if grep '^missing' items | cut -d' ' -f6- | sed 's/^/error: the program needs, and has no MIR or layout for, /' | grep . >&2; then exit 1; fi
if cut -d' ' -f2 items | uniq -d | sed 's/^/error: two items have the hash /' | grep . >&2; then exit 1; fi
grep '^stub' items | cut -d' ' -f6- > stubs || :

first="function_item (callee $main C.no_args)"
grep -E '^(code|stub) ' items | cut -d' ' -f6- | grep -vxF "$first" | sed 's/^function_item //' > callees || :
# (zeros last: what is behind the last other byte isn't written)
{ grep -E '^(data|constant) ' items || :; grep -E '^(zeros|local) ' items || :; } | cut -d' ' -f6- > datums
term() {
  printf 'record { callees = (callee %s C.no_args) ∷ ' "$main"
  while read -r it; do printf '(%s) ∷ ' "$it"; done < callees
  printf '[]; datums = '
  while read -r it; do printf '(%s) ∷ ' "$it"; done < datums
  printf '[]; statics = '
  while read -r it; do printf '%s ∷ ' "$it"; done < statics
  printf '[] }'
}
{ echo "(callee $main C.no_args)"; sed 's/^/(/; s/$/)/' callees; } > callees_all
term | define Laid Layout
# In pieces, which print without nesting too deep.
echo 'bytes_in_pieces Whole Laid' | evaluate Bytes 'List (List ℕ)' Whole Laid
python3 "$here/tools/bytes.py" Bytes "$output"
# A function that this backend can't compile only overflows: its body calls the host's first function.
python3 -I "$here/tools/stubs.py" "$output" callees_all > own_stubs
echo "$(wc -c < "$output") bytes in $output; $(wc -l < own_stubs) functions are stubs, listed in $PWD/own_stubs" >&2
