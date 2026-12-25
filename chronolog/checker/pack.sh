#!/bin/bash
# pack.sh OUT [LAW FOLDER]: packs @chronolog/proof-checker into the folder OUT and tries the archive as somebody who installed it: with LAW, a law's file, and FOLDER, what
# law.sh made of it, its own program has to pass and with another program's proof has to be refused. Needs wasm/out/checker.wasm (antt/image/general.sh).
set -euo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) root=$(cd "$(dirname "$(realpath "$0")")/../.." && pwd)
mkdir -p "$1"; out=$(realpath "$1") law=${2:+$(realpath "$2")} folder=${3:+$(realpath "$3")}
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
(cd "$root" && sha256sum --quiet -c "$here/checker.sha256") || { echo "wasm/out/checker.wasm is another one than checker.sha256 says: every law would have to be pinned again" >&2; exit 1; }
package=$work/package; mkdir -p "$package/antt" "$package/wasm"
cp "$here"/{package.json,index.mjs,index.d.ts,README.md} "$root"/{LICENSE,NOTICE} "$package/"
cp "$root/antt/NOTICE.md" "$package/antt/"; cp "$root"/wasm/{LICENSE,NOTICE} "$package/wasm/"
(cd "$root" && cp --parents antt/image/image.mjs wasm/answers/{cli,claim,law,link,statement}.mjs wasm/out/checker.wasm "$package/")
(cd "$package" && npm pack --silent --pack-destination "$out") > "$work/name"
archive=$out/$(cat "$work/name")
mkdir "$work/user"; cd "$work/user"; echo '{"type":"module"}' > package.json
npm install --silent --offline --no-audit --no-fund "$archive"
(npx --offline proof-checker 2>&1 || :) | grep '^check LAW' > /dev/null || { echo "the command doesn't run" >&2; exit 1; }
if [ -n "$law" ]; then
  other=$(ls -d "$folder"/samples/*/ | head -1)
  npx --offline proof-checker join "$law" "$folder"/own/*.wasm "$folder/own/submission.a" own
  npx --offline proof-checker join "$law" "$other"/*.wasm "$other/submission.a" other
  npx --offline proof-checker check "$law" own.wasm own.proof --checker kept > said
  cat > try.mjs << 'END'
import { readFileSync } from 'node:fs';
import { checkClaim, checkerOf, link, readLaw } from '@chronolog/proof-checker';
const read = (it) => readFileSync(it), law = readLaw(read(process.argv[2])), checker = checkerOf(law), said = JSON.parse(read('said')), contract = read('own.wasm');
const ask = (proof) => checkClaim({ ...law, checker, contract, proof }), own = ask(read('own.proof')), n = 4 + read('own.proof').readUInt32LE();
const mixed = ask(Buffer.concat([read('own.proof').subarray(0, n), read('other.proof').subarray(4 + read('other.proof').readUInt32LE())]));
if (own.verdict !== 'passed' || Buffer.from(own.marks).toString('hex') !== said.marks || said.verdict !== 'passed') throw new Error('its own program should pass, with the same marks');
if (mixed.verdict !== 'refused' || mixed.marks || ask(read('other.proof')).verdict !== 'refused') throw new Error('another proof should be refused');
if (!Buffer.from(link(read(process.argv[3]), law.shell ?? undefined)).equals(contract)) throw new Error('another contract');
console.log('tried from the archive: a proof that passes, one of something else, and one about another contract');
END
  node try.mjs "$law" "$folder"/own/*.wasm
fi
echo "$archive: $(stat -c %s "$archive") bytes"
