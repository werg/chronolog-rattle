// A law in one file, for whoever checks contracts under it: what `law.sh` made, what the owner puts around each program, and the law as a ledger names it (`spec`,
// claim.mjs). The general checker, which is the same for every law (`../../antt/image/general.sh`), and this file give the law's own checker in some seconds, the
// same bytes on every computer. So nobody has to trust where the file came from: what the ledger names is a hash of all of it.
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { imageOf, mostMemory } from '../../antt/image/image.mjs';
import { WrongLaw, contentRef, hex } from './claim.mjs';

const MAGIC = Buffer.from('chronolog-law/1\n'), MOST = 2 ** 30, LOAD_FUEL = 10n ** 13n, MIB = 2 ** 20;
const need = (is, why) => { if (!is) throw new WrongLaw(why); };

/** What a submission may name: all that stands in the library's own modules. It holds no private name that would matter, since the law asks for a proof and not for
 * a value of some type that only the library can make (antt/image/CHECKER.md). */
const offered = (library) => {
  const names = library.subarray(68, 68 + Number(library.subarray(56, 66).toString())).toString().split('/\n').filter((it) => it.trim());
  return [...new Set(names.map((it) => `${it.replace(/\.oantt$/, '').split('.')[0]}.`))].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))).join(',');
};

const imaged = (general, { library, vouched, arena }) => {
  try {
    return imageOf(general, library, ['--kernel', 'new', '--step-limit', '400000000000', '--arena-nodes', `${arena}`, '--allow-native-ext', 'nat,char,string', '--offer', offered(library),
      '--allow-axioms', vouched.toString().trimEnd()], { fuel: LOAD_FUEL });
  } catch (error) {
    throw new WrongLaw(`no checker can be made of this law: ${error.message}`);
  }
};

/** Pins a law: `{ law, checker }`, of what `law.sh` made and of the owner's two contracts, each null if there is none. `fuel` is the most
 * that one check may take. How much memory it may take is the general checker's to say, 2,048 MiB, since its code is what holds to it: most programs take 550 and one
 * with a `BTreeMap` 730, but the checker's tables double when they grow. */
export const pinLaw = (general, { library, vouched, promise, shell = null, exit = null }, { fuel = 10n ** 12n, arena = 20000 } = {}) => {
  const checker = imaged(general, { library, vouched, arena }), ref = (it) => it && hex(contentRef(it));
  const spec = { exit: ref(exit), shell: ref(shell), checker: ref(checker), statement: `"Kept.program" : "Wasm.Promise.FileKeeps" "${promise.toString().trim()}" ({file})`, maxFuel: `${fuel}`, maxMemoryBytes: `${mostMemory(general) * MIB}` };
  return { law: { spec, shell, exit, library, vouched, arena }, checker };
};

export const writeLaw = ({ spec, shell, exit, library, vouched, arena }) => {
  const parts = [library, vouched, ...[shell, exit].filter(Boolean)], head = Buffer.from(JSON.stringify({ spec, arena, sizes: parts.map((it) => it.length) })), size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  const all = Buffer.concat([size, head, ...parts]), params = { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: all.length };
  return Buffer.concat([MAGIC, brotliCompressSync(all, { params })]);
};

/** The law in such a file. Whether it is the one that a ledger names shows only `spec`: compare its hash (`lawsSpecHash` of @chronolog/ledger/kit) with the thing's. */
export const readLaw = (file) => {
  need(Buffer.from(file.subarray(0, MAGIC.length)).equals(MAGIC), 'this is no law\'s file');
  let all, head;
  try {
    all = brotliDecompressSync(file.subarray(MAGIC.length), { maxOutputLength: MOST });
    head = JSON.parse(all.subarray(4, 4 + all.readUInt32LE()).toString());
  } catch { need(false, 'this law\'s file is damaged'); }
  const { spec, arena, sizes } = head ?? {}, texts = ['checker', 'statement', 'maxFuel', 'maxMemoryBytes'], hash = (it) => it === null || /^[0-9a-f]{64}$/.test(it);
  need(texts.every((it) => typeof spec?.[it] === 'string') && hash(spec.exit) && hash(spec.shell) && hash(spec.checker) && /^\d{1,19}$/.test(spec.maxFuel) && /^\d{1,10}$/.test(spec.maxMemoryBytes), 'this file names no law');
  need(Number.isSafeInteger(arena) && arena > 0 && Array.isArray(sizes) && sizes.length === 2 + !!spec.shell + !!spec.exit && sizes.every((it) => Number.isSafeInteger(it) && it >= 0), 'this law\'s file is damaged');
  let at = 4 + all.readUInt32LE();
  need(at + sizes.reduce((a, b) => a + b, 0) === all.length, 'this law\'s file is damaged');
  const next = () => all.subarray(at, at += sizes.shift()), library = next(), vouched = next(), shell = spec.shell && next(), exit = spec.exit && next();
  for (const [name, it] of [['shell', shell], ['exit', exit]]) need(it === null || hex(contentRef(it)) === spec[name], `the ${name} in this file is another than the law's`);
  return { spec: { exit: spec.exit, shell: spec.shell, checker: spec.checker, statement: spec.statement, maxFuel: spec.maxFuel, maxMemoryBytes: spec.maxMemoryBytes }, shell, exit, library, vouched, arena };
};

/** The law's own checker, for `checkClaim`. It takes some seconds and 700 MB, and is the same for as long as the law is, so keep it if you check often. */
export const checkerOf = (law, general) => {
  const checker = imaged(general, law);
  need(hex(contentRef(checker)) === law.spec.checker && Number(law.spec.maxMemoryBytes) === mostMemory(general) * MIB, 'this general checker makes another checker than the law\'s: the law was pinned with another version of it');
  return checker;
};
