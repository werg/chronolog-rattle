#!/usr/bin/env node
// The command line of claim.mjs, link.mjs and law.mjs; `HELP` says what it does.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { WrongLaw, checkClaim, contentRef, hex, pack } from './claim.mjs';
import { checkerOf, pinLaw, readLaw, writeLaw } from './law.mjs';
import { NotLinked, link } from './link.mjs';

const HELP = `check LAW CONTRACT.wasm PROOF [--checker FILE]
    Is the contract, with the bytes that lie on the log, proved to keep the law? The verdict as JSON: passed, refused, or not judged, which says nothing about
    the contract. The exit status is 0, 1 or 4. FILE keeps the law's own checker, so that the next check needn't make it again (some seconds).
join LAW PROGRAM.wasm SUBMISSION.a OUT
    For authors, of what admit.sh left: OUT.wasm, the contract with the owner's part around the program, and OUT.proof, what shows that it keeps the law.
show LAW
    The law as a ledger names it: the hashes of its checker and of the owner's contracts, what is to be proved, and what a check may take.
pin FOLDER LAW [--shell FILE] [--exit FILE] [--fuel N] [--checker FILE]
    For a law's owner, of what law.sh left in FOLDER: the law in one file.`;
const read = (it) => readFileSync(it), print = (it) => console.log(JSON.stringify(it, null, 1));
const general = () => read(process.env.CHECKER ?? new URL('../out/checker.wasm', import.meta.url));

const commands = {
  check([file, contract, proof], { checker: kept }) {
    const law = readLaw(read(file)), had = kept && existsSync(kept) ? read(kept) : null, mine = had && hex(contentRef(had)) === law.spec.checker ? had : checkerOf(law, general());
    if (kept && mine !== had) writeFileSync(kept, mine);
    const { verdict, status, reason, module, proof: shown, marks, fuel } = checkClaim({ ...law, checker: mine, contract: read(contract), proof: read(proof) });
    print({ verdict, status, reason, module: hex(module), proof: hex(shown), marks: marks && hex(marks), fuel: `${fuel}` });
    process.exitCode = { passed: 0, refused: 1, 'not judged': 4 }[verdict];
  },
  join([file, program, submission, out]) {
    const { shell } = readLaw(read(file)), it = read(program), contract = link(it, shell ?? undefined);
    writeFileSync(`${out}.wasm`, contract);
    writeFileSync(`${out}.proof`, pack(it, read(submission)));
    console.log(`${out}.wasm: ${contract.length} bytes, ${hex(contentRef(contract))}`);
  },
  show([file]) { print(readLaw(read(file)).spec); },
  pin([folder, out], { shell, exit, fuel, checker: kept }) {
    const [library, vouched, promise] = ['library.a', 'vouched', 'promise'].map((it) => read(`${folder}/${it}`));
    const { law, checker } = pinLaw(general(), { library, vouched, promise, shell: shell ? read(shell) : null, exit: exit ? read(exit) : null }, { fuel: fuel && BigInt(fuel) });
    writeFileSync(out, writeLaw(law));
    if (kept) writeFileSync(kept, checker);
    print(law.spec);
  },
};
const COUNT = { check: 3, join: 4, show: 1, pin: 2 };
const [what, ...rest] = process.argv.slice(2);
try {
  const options = Object.fromEntries((what === 'pin' ? ['shell', 'exit', 'fuel', 'checker'] : what === 'check' ? ['checker'] : []).map((it) => [it, { type: 'string' }]));
  if (!Object.hasOwn(commands, what ?? '')) throw new TypeError(what ? `there is no command ${what}` : 'what to do?');
  const { positionals, values } = parseArgs({ args: rest, options, allowPositionals: true });
  if (positionals.length !== COUNT[what]) throw new TypeError(`${what} takes ${COUNT[what]} files`);
  commands[what](positionals, values);
} catch (error) {
  if (error instanceof WrongLaw) console.error(`WRONG LAW: ${error.message}`);
  else if (error instanceof NotLinked) console.error(`NOT LINKED: ${error.message}`);
  else if (error instanceof TypeError && !error.code?.startsWith('ERR_INVALID')) console.error(`${error.message}\n\n${HELP}`);
  else console.error(error.code === 'ENOENT' ? error.message : error);
  process.exitCode = 2;
}
