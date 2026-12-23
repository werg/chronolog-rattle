#!/bin/bash
# proved.sh PROGRAM: proves chronolog/programs/PROGRAM with our own build of the compiler (rattle/bootstrap.sh makes rattle/build/rattle) and
# leaves the MIR that was proved, out/PROGRAM.proved/PROGRAM.mir, for the backend that makes modules. It takes the steps of rattle/bazel/proofs.bzl
# without Bazel. The library's are kept in out/proved, which goes by the compiler's hash and the sources'.
#
# Neither this script, the compiler nor the caches count for what is proved: antt-core checks the finished proof again.
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) program=$1
cd "$here/../rattle"
rattle=${RATTLE:-$PWD/build/rattle} threads=${THREADS:-8}
source bootstrap/steps.sh

# The option for a library's interfaces that its constants need.
declare -A deps=([core]= [os]=core [access]='core os' [heap]='core access os' [global]=core [alloc]='core global' [std]='core access alloc global heap os' [chronolog]='core std')
declare -A depth=([core]=2 [os]=1 [access]=0 [heap]=4 [alloc]=6 [std]=9)
all=(core os access heap global alloc std)
listed=$(IFS=,; echo "${all[*]}")

folder_of() { case $1 in chronolog) echo "$here/library" ;; *) echo "library/$1" ;; esac; }

timed() {
  local start=$SECONDS name=$1
  shift
  /usr/bin/env time -f '%M' -o "$out/$name.kb" "$@" > "$out/$name.log" 2>&1 || { cat "$out/$name.log" >&2; echo "error: $name failed" >&2; exit 1; }
  echo "$name: $((SECONDS - start)) s, $(($(tail -1 "$out/$name.kb") / 1024)) MiB" >&2
}

# The libraries of the logic, each after those that it imports, as NAME FOLDER.
hash_logic > /dev/null # for build/call-table
logic=$(sed -En '/^logic\(/,/^\)/ s|.*"//(.*)": "(.*)"}?,|\2 \1|p' bazel/BUILD.bazel |
  sed 's| antt:std$| antt/lib|; s| antt:native$| antt/lib/native|; s| antt:reals$| antt/lib/reals|; s| antt:text$| antt/lib/native-text|; s| antt:| antt/port/|; s| logic/linux/table$| build/call-table|')
hashes() {
  while read -r name folder; do
    bash bazel/hash_library.sh "$name" "$folder/src" $(find -L "$folder/src" -name '*.antt' -printf '%P\n' | sort)
  done
}
own=$here/out/$program.proved
rm -rf "$own"
mkdir -p "$own"
hashes <<< "$logic" > "$own/linux.hashes"
grep -v '^RattleLinuxHost ' "$own/linux.hashes" > "$own/logic.hashes"
roots() { while read -r name folder; do printf -- '--logic %s=%s/src ' "$name" "$folder"; done; }
all_logic=$(roots <<< "$logic") most_logic=$(grep -v '^RattleLinuxHost ' <<< "$logic" | roots)

key=$({ sha256sum < "$rattle"; cat "$own/linux.hashes"; find library -type f | sort | xargs sha256sum; } | sha256sum | cut -c1-16)
out=$here/out/proved/$key
mkdir -p "$out"
ours=$(find ../chronolog/library -type f | sort | xargs sha256sum | sha256sum)
[ "$(cat "$out/chronolog.sources" 2> /dev/null)" = "$ours" ] || { rm -rf "$out"/chronolog.*; echo "$ours" > "$out/chronolog.sources"; }
export MIMALLOC_PURGE_DELAY=${MIMALLOC_PURGE_DELAY:-0}

# prove STEP OUTPUT CHECKED-LOGIC ARGUMENT...: the cache beside a step's output has to be empty.
prove() {
  local step=$1 output=$2 checked=$3 words=$most_logic hashes=$own/logic.hashes
  shift 3
  [ "$step" != verdict ] || words=$all_logic hashes=$own/linux.hashes
  rm -rf "$output" "$output.cache"
  mkdir "$output.cache"
  timed "$(basename "$output")" "$rattle" "$step" --output "$output" --threads "$threads" --logic-hashes "$hashes" $words --checked-logic "$checked" "$@"
}
checked() { # checked OUTPUT HASHES LOGIC
  [ -e "$1.done" ] && return
  timed "$(basename "$1")" "$rattle" logic --crate-name logic --output "$1" --threads "$threads" --logic-hashes "$2" $3
  touch "$1.done"
}
[ -e "$out/checked.done" ] || { rm -rf "$out/checked"; mkdir "$out/checked"; }
checked "$out/checked" "$own/logic.hashes" "$most_logic"
[ -e "$out/linux.done" ] || { rm -rf "$out/linux"; cp -R "$out/checked" "$out/linux"; }
checked "$out/linux" "$own/linux.hashes" "$all_logic"

interfaces() { for it in $1; do printf -- '--interface %s ' "$out/$it.interface"; done; }
layouts() { for it in $1; do printf -- '--codegen-interface %s ' "$out/$it.codegen-interface"; done; }
contracts() { for it in $1; do printf -- '--contracts %s ' "$out/$it.contracts"; done; }
antt_files() { # antt_files OPTION FOLDER SUBFOLDER [FILTER]: the names that a crate's proofs or specs have
  [ -d "$2/$3" ] || return 0
  find "$2/$3" -name '*.antt' -printf '%P\n' | sort | { grep -E "${4:-.}" || :; } | sed "s|.*|$1 &=$2/$3/&|"
}
specs() { # what the contracts step reads: specs, lemmas and the proofs of impls
  antt_files "$1" "$2" specs
  antt_files "$1" "$2" lemmas | sed -E 's/^(--[a-z]+ )/\1Lemmas\//'
}
below() { # the crates of the library at or below these
  local it
  for it in $1; do below "${deps[$it]}"; echo "$it"; done | awk '!seen[$0]++'
}

for crate in "${all[@]}" chronolog; do
  folder=$(folder_of $crate) under=${deps[$crate]} library=$crate sliced=--sliced
  [ $crate != chronolog ] || library= sliced=
  for step in interface codegen-interface; do
    [ -s "$out/$crate.$step" ] || "$rattle" $step --library-crates "$listed" --crate-name "$crate" --output "$out/$crate.$step" \
      $(interfaces "$under") $(layouts "$under") $folder/src/lib.rt
  done
  [ ! -e "$out/$crate.done" ] || continue
  constants=
  ! grep -qs 'const_eval = True' $folder/BUILD.bazel || constants=$(layouts "$under")
  limit=${depth[$crate]:+--max-type-depth ${depth[$crate]}}
  common="$(interfaces "$under") $constants $(contracts "$(below "$under")")"
  impls=$(antt_files --antt $folder proofs '^Impls(\.antt$|/)' | sed 's| \(Impls[^=]*\)=| ../proofs/\1=|')
  prove contracts "$out/$crate.contracts" "$out/checked" --crate-name "$crate" \
    --library-crates "$(below "$crate" | grep -vx chronolog | paste -sd,)" $limit $common $(specs --antt $folder) $impls --untracked $folder/src/lib.rt
  prove theorem "$out/$crate.theorem" "$out/checked" --crate-name "$crate" ${library:+--library-crates "$library"} $limit $common --contracts "$out/$crate.contracts" \
    $([ ! -e $folder/BUILD.bazel ] || sed -En '/unproved = \[/,/\]/ s/^ *"(.*)",/--unproved-module \1/p' $folder/BUILD.bazel) $sliced $(antt_files --antt $folder proofs) \
    --untracked $folder/src/lib.rt
  touch "$out/$crate.done"
done

# A program's theorem checks its contracts, and its verdict checks its types.
folder=$here/programs/$program uses=${CRATES:-$(grep -qs "chronolog::" "$here/programs/$program/src/main.rt" && echo chronolog || echo core)}
under=$(below "$uses")
prove theorem "$own/$program.theorem" "$out/checked" --crate-name "$program" $(interfaces "$under") $(contracts "$under") \
  $(antt_files --antt "$folder" proofs) $(specs --spec "$folder") --untracked "$folder/src/main.rt"
theorems=$(for it in $under; do echo "$out/$it.theorem"; done)
prove verdict "$own/$program.mir" "$out/linux" --mir --crate-name "$program" $theorems "$own/$program.theorem"
ls -l "$own/$program.mir" >&2
