#!/bin/bash
# law.test.sh FOLDER LAW [SUBMISSION...]: a finished law, asked as a ledger's members ask it (cli.mjs). FOLDER is what law.sh made and LAW the file that
# `cli.mjs pin` made of it. A SUBMISSION is a folder with a module, its submission.a and nothing that the law was made with. Some two checks run at a time (JOBS),
# each with the memory that the law allows.
#   Passes: the law's own program, its samples, and each SUBMISSION, twice with the same marks.
#   Is refused: a proof beside another program's contract; that contract with its own program and somebody else's proof; a proof with one byte changed, in ten places;
#   a proof cut short; a program with one byte changed; and none of these has marks.
set -uo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) folder=$(realpath "$1") law=$(realpath "$2"); shift 2
work=$(mktemp -d) || exit 1; trap 'rm -rf "$work"' EXIT
all=()
for it in "$folder/own" "$folder"/samples/*/ "$@"; do
  [ -f "$it/submission.a" ] || continue
  name=$(basename "$it"); all+=("$name")
  node "$here/cli.mjs" join "$law" "$(ls "$it"/*.wasm | head -1)" "$it/submission.a" "$work/$name" > "$work/log" 2>&1 || { cat "$work/log"; exit 1; }
done
[ ${#all[@]} -ge 2 ] || { echo "one program is too few to mix them up" >&2; exit 2; }
# (made once, of the law's file, and then kept for the others)
node "$here/cli.mjs" check "$law" "$work/${all[0]}.wasm" "$work/${all[0]}.proof" --checker "$work/checker" > "$work/log" 2>&1 || { cat "$work/log"; exit 1; }
a=${all[0]} b=${all[1]}
node --input-type=module - "$work" "$a" "$b" << 'END'
import { readFileSync, writeFileSync } from 'node:fs';
const [work, a, b] = process.argv.slice(2), read = (it) => readFileSync(`${work}/${it}.proof`), parts = (it) => { const n = 4 + it.readUInt32LE(); return [it.subarray(0, n), it.subarray(n)]; };
const [one, other] = [read(a), read(b)], [program, proof] = parts(one);
writeFileSync(`${work}/mixed.proof`, Buffer.concat([parts(other)[0], proof]));
writeFileSync(`${work}/short.proof`, one.subarray(0, one.length - (proof.length >> 1)));
const changed = (at) => { const it = Buffer.from(one); it[at] ^= 1; return it; };
writeFileSync(`${work}/program.proof`, changed(program.length >> 1));
// (all over the proof, and always the same places)
for (let k = 0; k < 10; k++) writeFileSync(`${work}/byte${k}.proof`, changed(program.length + Math.floor((k + 0.5) / 10 * proof.length)));
END
# NAME CONTRACT PROOF WANTED
{
  for name in "${all[@]}"; do echo "$name-1 $name $name passed"; echo "$name-2 $name $name passed"; done
  echo "other-contract $b $a refused"; echo "other-program $b mixed refused"; echo "short $a short refused"; echo "program-changed $a program refused"
  for k in 0 1 2 3 4 5 6 7 8 9; do echo "byte-$k $a byte$k refused"; done
} > "$work/cases"
export here law work
one() {
  /usr/bin/time -o "$work/$1.time" -f '%e s, %M KB' node "$here/cli.mjs" check "$law" "$work/$2.wasm" "$work/$3.proof" --checker "$work/checker" > "$work/$1.said" 2> "$work/$1.err"
  local got marks fuel; got=$(sed -n 's/^ "verdict": "\(.*\)",$/\1/p' "$work/$1.said") marks=$(sed -n 's/^ "marks": \(.*\),$/\1/p' "$work/$1.said") fuel=$(sed -n 's/^ "fuel": "\(.*\)"$/\1/p' "$work/$1.said")
  [ "$got" = "$4" ] && { [ "$4" = passed ] || [ "$marks" = null ]; } && echo "ok   $1: $got; fuel $fuel; $(tail -1 "$work/$1.time")" || echo "FAIL $1: ${got:-nothing}, not $4: $(cat "$work/$1.said" "$work/$1.err" | tr -d '\n' | cut -c1-600)"
}
export -f one
xargs -P "${JOBS:-2}" -L 1 bash -c 'one "$@"' _ < "$work/cases" | tee "$work/all"
for name in "${all[@]}"; do cmp -s "$work/$name-1.said" "$work/$name-2.said" || echo "FAIL $name: two runs came to different marks" | tee -a "$work/all"; done
[ "$(grep -c '^ok' "$work/all")" = "$(wc -l < "$work/cases")" ] && ! grep -q '^FAIL' "$work/all" && echo "all $(wc -l < "$work/cases") as they should be"
