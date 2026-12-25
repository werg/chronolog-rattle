// What a member of a ledger runs before saying that a contract keeps a law (Chronolog Ledger's docs/specs/17-LAWS.md, §5 and §6).
//
// node claim.mjs pack PROGRAM.wasm SUBMISSION.a PROOF: puts into one file what shows it: the program as it was proved, and its proof.
// node claim.mjs check SPEC.json CHECKER.wasm CONTRACT.wasm PROOF [SHELL.wasm]: the verdict as JSON, on the bytes of the contract as it lies on the log.
//
// SPEC is the law as its owner pinned it, and all that decides follows from it and from the bytes, nothing from whoever runs this:
//   checker         the hash of CHECKER, the metered image of `antt-core` (law.sh makes it). In its memory lie the library with the law, what a submission may
//                   name, which theorems were checked before, and the limits
//   statement       what is to be proved, a core term with one gap `{file}` for the program's bytes
//   exit            the owner's contract that answers once a program is convicted, or null. The ledger's concern, not the check's
//   shell           the hash of SHELL, what the law's owner puts around every program (`link.mjs`), or null
//   maxFuel, maxMemoryBytes   what a check may take
//
// The contract has to be the one that `link` makes of the program and the shell, so a proof about one program is none for another.
//
// `passed` and `refused` come out alike on every device. `not judged` says nothing about the contract: this device could not do it. Nobody may sign anything for it.
// `marks` stand for the run: what fuel it took, and the memory that it left. Nobody has them who didn't run it or was told, and a ledger lets a contract in only if all
// who say so commit to the same ones before they show them.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { enter, judge, wasi } from '../../antt/image/image.mjs';
import { NotLinked, link } from './link.mjs';
import { fileTerm } from './statement.mjs';

const sha256 = (...parts) => parts.reduce((hash, it) => hash.update(it), createHash('sha256')).digest();
const PAGE = 65536, GAP = '{file}';

/** The name that a log has for some bytes (`contentRef` of the ledger): of the canonical CBOR `[bytes, []]`. */
export const contentRef = (bytes) => {
  const n = bytes.length, tag = Buffer.from('chronolog/cas/v1'), size = Buffer.alloc(4), length = Buffer.alloc(4);
  size.writeUInt32BE(tag.length);
  length.writeUInt32BE(n);
  const head = n < 24 ? [0x40 + n] : n < 256 ? [0x58, n] : n < 65536 ? [0x59, ...length.subarray(2)] : [0x5a, ...length];
  return sha256(size, tag, Buffer.of(0, 0x82, ...head), bytes, Buffer.of(0x80));
};

export const pack = (program, submission) => { const size = Buffer.alloc(4); size.writeUInt32LE(program.length); return Buffer.concat([size, program, submission]); };
const unpack = (proof) => {
  const end = proof.length < 4 ? Infinity : 4 + Buffer.from(proof.buffer, proof.byteOffset, 4).readUInt32LE();
  return end > proof.length ? null : { program: proof.subarray(4, end), submission: proof.subarray(end) };
};

/** A law that can't be checked as it is written, or is another one: whoever runs this is mistaken, and it is no verdict. */
export class WrongLaw extends Error {}
const need = (is, why) => { if (!is) throw new WrongLaw(why); };
const hex = (bytes) => Buffer.from(bytes).toString('hex');

/** Whether the bytes of `contract` keep the law of `spec`: `{ verdict, status, reason, marks, fuel }`. `shell`: null if the law has none. */
export const checkClaim = ({ spec, checker, contract, proof, shell = null }) => {
  need(hex(contentRef(checker)) === spec.checker, 'this is another checker than the law\'s');
  need((shell && hex(contentRef(shell))) === spec.shell, 'this is another shell than the law\'s');
  need(spec.statement.split(GAP).length === 2 && /^"[^"]+" : /.test(spec.statement), `a statement is '"NAME" : TYPE' with one ${GAP}`);
  const maxFuel = BigInt(spec.maxFuel);
  need(maxFuel > 0n && maxFuel < 2n ** 63n, 'the law gives no fuel, or more than can be counted');
  const refused = (status, reason) => ({ verdict: 'refused', status, reason, marks: null, fuel: 0n });

  const parts = unpack(proof);
  if (!parts) return refused(1, 'this is no proof');
  let made;
  try { made = link(parts.program, shell ?? undefined); } catch (error) {
    if (!(error instanceof NotLinked)) throw error;
    return refused(1, `the program is none that can be a contract: ${error.message}`);
  }
  if (!Buffer.from(made).equals(Buffer.from(contract))) return refused(1, 'the proof is about another contract');

  // (a law's own mistake, which has to show before anybody's submission is refused for it)
  const module = new WebAssembly.Module(checker), kinds = new Map(WebAssembly.Module.exports(module).map((it) => [it.name, it.kind]));
  need(kinds.get('__chronolog_fuel') === 'global' && kinds.get('__chronolog_grow_refused') === 'global' && kinds.get('check') === 'function', 'the checker isn\'t metered');
  // The function: in a replacement text `$` would mean something
  const asked = spec.statement.replace(GAP, () => fileTerm(parts.program)), host = wasi(['antt-core', '--proves', asked, 'submission.a']);
  let own;
  const [verdict, status] = judge(module, host.imports, (instance) => {
    own = instance.exports;
    host.memory = own.memory;
    own.__chronolog_fuel.value = maxFuel;
    return enter(instance, 'check', parts.submission);
  });
  if (verdict !== 'passed' && verdict !== 'refused') return { verdict: 'not judged', status, reason: verdict, marks: null, fuel: 0n };
  const fuel = maxFuel - own.__chronolog_fuel.value, memory = own.memory.buffer;
  need(memory.byteLength <= Number(spec.maxMemoryBytes), 'the checker takes more memory than the law allows');
  if (verdict === 'refused') return { ...refused(status, { 1: 'it isn\'t proved', 2: 'the checker wasn\'t asked properly', 3: 'the check takes more than the law allows' }[status] ?? `status ${status}`), fuel };
  const taken = Buffer.alloc(16);
  taken.writeBigUInt64BE(fuel);
  taken.writeBigUInt64BE(BigInt(memory.byteLength / PAGE), 8);
  return { verdict, status, reason: '', fuel, marks: sha256('chronolog-rattle/marks/v1', contentRef(checker), contentRef(contract), contentRef(proof), taken, new Uint8Array(memory)) };
};

if (process.argv[1]?.endsWith('claim.mjs')) {
  const [what, ...files] = process.argv.slice(2);
  if (what === 'pack' && files.length === 3) writeFileSync(files[2], pack(readFileSync(files[0]), readFileSync(files[1])));
  else if (what === 'check' && (files.length === 4 || files.length === 5)) {
    const [spec, checker, contract, proof, shell = null] = files.map((it) => readFileSync(it));
    const { verdict, status, reason, marks, fuel } = checkClaim({ spec: JSON.parse(spec), checker, contract, proof, shell });
    console.log(JSON.stringify({ verdict, status, reason, module: hex(contentRef(contract)), proof: hex(contentRef(proof)), marks: marks && hex(marks), fuel: `${fuel}` }, null, 1));
    process.exitCode = { passed: 0, refused: 1, 'not judged': 4 }[verdict];
  } else {
    console.error('claim.mjs pack PROGRAM.wasm SUBMISSION.a PROOF | check SPEC.json CHECKER.wasm CONTRACT.wasm PROOF [SHELL.wasm]');
    process.exitCode = 2;
  }
}
