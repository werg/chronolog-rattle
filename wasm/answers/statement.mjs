// node statement.mjs MODULE.wasm PROMISE [PROOF]: what to ask the checker of a module (its `--proves`): that PROOF (`Kept.program`) shows of these very
// bytes that they keep PROMISE, the name of a library's definition. A device makes this itself, of the file that it is about to run.
// With --file in place of PROMISE it prints the file alone, as the term that stands there.
import { readFileSync } from 'node:fs';

/// The bytes as a `Wasm.File.File`.
export const fileTerm = (bytes, size = 256) => {
  const pieces = [];
  for (let at = 0; at < bytes.length; at += size) {
    const piece = [...bytes.subarray(at, at + size)];
    const number = BigInt(`0x${piece.reverse().map((byte) => byte.toString(16).padStart(2, '0')).join('')}`);
    pieces.push(`"std.List.Defs.◌∷◌" (record {0 = \\nat ${piece.length}; 1 = \\nat ${number}}) `);
  }
  return `${pieces.join('(')}"std.List.Defs.[]"${')'.repeat(Math.max(pieces.length - 1, 0))}`;
};

export const statement = (bytes, promise, proof = 'Kept.program') =>
  `"${proof}" : "Wasm.Promise.FileKeeps" "${promise}" (${fileTerm(bytes)})`;

if (process.argv[1]?.endsWith('statement.mjs')) {
  const [module, promise, proof] = process.argv.slice(2), bytes = readFileSync(module);
  process.stdout.write(promise === '--file' ? fileTerm(bytes) : statement(bytes, promise, proof));
}
