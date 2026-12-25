#!/bin/bash
# pin.sh LAW [SHELL.wasm [EXIT.wasm]]: makes of what law.sh left in LAW the checker that a ledger's members run, on any device. It leaves there
#   checker.wasm   the checker, metered, with the law and its library in its memory. Its hash is its name
#   spec.json      the law as a ledger pins it (claim.mjs says what stands there). SHELL is what the law's owner puts around each program (link.mjs),
#                  and EXIT the contract of theirs that answers for a thing once its own program is convicted
# CHRONOLOG is the folder of Chronolog, whose deep and metered builds a log runs. CHECKER is the module of antt/image/module.sh, built if it isn't given.
# MEMORY is the most that a check may take in MiB, of which 16 are for deep calls (most programs take 520 in all, one with a `BTreeMap` 730, and its tables double); FUEL the most instructions.
set -euo pipefail
shopt -s inherit_errexit
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) law=$(realpath "$1") shell=${2:-} exit=${3:-}
image=$here/../../antt/image memory=${MEMORY:-2048} fuel=${FUEL:-1000000000000}
: "${CHRONOLOG:?the folder of Chronolog}"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
[ -n "${CHECKER:-}" ] || { CHECKER=$work/module.wasm; "$image/module.sh" "$CHECKER"; }
# What a submission may name: all that stands in the library's own modules. It holds no private name that would matter, since the law asks for a proof and not
# for a value of some type that only the library can make (antt/image/CHECKER.md)
python3 -I - "$law/library.a" > "$work/offer" << 'END'
import sys
b = open(sys.argv[1], 'rb').read()
names = b[68:68 + int(b[56:66])].decode().split('/\n')
print(','.join(sorted({it.removesuffix('.oantt').split('.')[0] + '.' for it in names if it.strip()})), end='')
END
# (the image declares its own limit, and the metered build's last)
MEMORY=$memory node "$image/image.mjs" "$CHECKER" "$law/library.a" "$work/plain.wasm" --kernel new --step-limit 400000000000 --arena-nodes "${ARENA:-20000}" \
  --allow-native-ext nat,char,string --offer "@$work/offer" --allow-axioms "@$law/vouched"
"$CHRONOLOG/node_modules/.bin/tsx" "$image/metered.mts" "$CHRONOLOG" "$work/plain.wasm" "$law/checker.wasm" "$memory"
node --input-type=module - "$here" "$law" "$memory" "$fuel" "$shell" "$exit" << 'END'
import { readFileSync, writeFileSync } from 'node:fs';
const [here, law, memory, fuel, shell, exit] = process.argv.slice(2), { contentRef } = await import(`${here}/claim.mjs`);
const ref = (file) => file ? contentRef(readFileSync(file)).toString('hex') : null, promise = readFileSync(`${law}/promise`, 'utf8').trim();
writeFileSync(`${law}/spec.json`, `${JSON.stringify({
  exit: ref(exit), shell: ref(shell), checker: ref(`${law}/checker.wasm`), statement: `"Kept.program" : "Wasm.Promise.FileKeeps" "${promise}" ({file})`,
  maxFuel: fuel, maxMemoryBytes: `${memory * 2 ** 20}`,
}, null, 1)}\n`);
END
cat "$law/spec.json"
