// Whose word a claim is: every way to get a verdict for something else than what was checked. The checker here is a small module that says what the proof tells it to;
// `law.test.sh` does the same with the real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WrongLaw, checkClaim, contentRef, pack } from './claim.mjs';
import { leb, link, text, vector } from './link.mjs';
import { made } from './made.mjs';

const I32 = 0x7f, body = (...code) => { const all = [0, ...code.flat(), 0x0b]; return [...leb(all.length), ...all]; };
/** A checker that takes 5 units of fuel, reads its options into memory, and goes by the proof's first byte: 0 to 3 is its status, 9 a trap. */
const fake = ({ metered = true, salt = 0 } = {}) => {
  const section = (id, items) => { const all = vector(items); return [id, ...leb(all.length), ...all]; };
  const names = metered ? ['__chronolog_fuel', '__chronolog_grow_refused'] : ['a', 'b'];
  return Uint8Array.from([
    0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, [[0x60, 2, I32, I32, 1, I32], [0x60, 1, I32, 1, I32], [0x60, 0, 1, I32]]),
    ...section(2, [[...text('wasi_snapshot_preview1'), ...text('args_get'), 0, 0]]),
    ...section(3, [[1], [2]]),
    ...section(5, [[1, 2, 2]]),
    ...section(6, [[0x7e, 1, 0x42, 0, 0x0b], [I32, 1, 0x41, 0, 0x0b]]),
    ...section(7, [[...text('memory'), 2, 0], [...text('room'), 0, 1], [...text('check'), 0, 2], [...text(names[0]), 3, 0], [...text(names[1]), 3, 1]]),
    ...section(10, [
      body([0x41, 0xc0, 0]),
      body([0x23, 0, 0x42, 5, 0x53, 0x04, 0x40, 0x00, 0x0b, 0x23, 0, 0x42, 5, 0x7d, 0x24, 0], [0x41, 0, 0x41, 0x80, 0x80, 0x04, 0x10, 0, 0x1a],
        [0x41, 0xc0, 0, 0x2d, 0, 0, 0x41, 9, 0x46, 0x04, 0x40, 0x00, 0x0b, 0x41, 0xc0, 0, 0x2d, 0, 0])]),
    ...section(11, [[0, 0x41, 32, 0x0b, 1, salt]]),
  ]);
};
const program = (byte) => made([0x42, 1, 0x42, 1, 0x42, byte, 0x42, 1, 0x42, 0, 0x42, 0, 0x42, 0, 0x10, 2, 0x1a]);
const ref = (bytes) => contentRef(bytes).toString('hex');
const checker = fake(), nothing = Buffer.alloc(0), A = program(1), B = program(2), yes = Buffer.from([0, 7]);
const spec = { shell: null, checker: ref(checker), statement: '"Kept.program" : "FileKeeps" "Passes" ({file})', maxFuel: '100', maxMemoryBytes: `${2 * 65536}` };
const asked = (more = {}) => checkClaim({ spec, checker, contract: link(A), proof: pack(A, yes), ...more });

test('a log\'s name for some bytes', () => {
  // (as `contentRef` of @chronolog-ledger/core gives them)
  assert.equal(ref(nothing), '70eca40903cd6661546c32f88570ff891ae9d4c6c6ebb75fef5d32d2e9aa06d6');
  assert.equal(ref(Buffer.alloc(300, 7)), 'cbbde641cac49754f41ce5c42b443ebab5557de34a4305e150ddc117e79f894a');
  assert.equal(ref(Buffer.alloc(70000, 7)), '6f73acdf7bc051462cc83fccce45aef8c7df024b2c4a987b6a478f3fd9a6ecda');
});
test('it passes, with the same marks each time, and others for anything else', () => {
  const it = asked(), all = [it, asked({ spec: { ...spec, statement: '"Kept.program" : "FileKeeps" "Other" ({file})' } }), asked({ contract: link(B), proof: pack(B, yes) }), asked({ proof: pack(A, Buffer.from([0, 8])) })];
  assert.deepEqual([it.verdict, it.status, it.fuel], ['passed', 0, 5n], it.reason);
  assert.deepEqual(asked(), it);
  assert.equal(new Set(all.map((x) => `${x.verdict} ${x.marks.toString('hex')}`)).size, 4);
});
test('a proof about one program is none for another', () => {
  for (const more of [{ contract: link(B) }, { proof: pack(B, yes) }, { contract: A }]) assert.deepEqual([asked(more).verdict, asked(more).reason], ['refused', 'the proof is about another contract']);
  const bent = link(A); bent[bent.length - 1] ^= 1;
  assert.equal(asked({ contract: bent }).verdict, 'refused');
});
test('what is refused and what isn\'t judged leaves no marks', () => {
  const said = (first) => { const { verdict, status, marks } = asked({ proof: pack(A, Buffer.from([first])) }); return [verdict, status, marks]; };
  assert.deepEqual(said(1), ['refused', 1, null]);
  assert.deepEqual(said(9), ['refused', 3, null]);
  assert.deepEqual([asked({ spec: { ...spec, maxFuel: '4' } }).verdict, asked({ spec: { ...spec, maxFuel: '5' } }).verdict], ['refused', 'passed']);
  for (const proof of [nothing, Buffer.from([255, 255, 255, 255, 0]), pack(Buffer.from('no module'), yes)]) assert.equal(asked({ proof }).verdict, 'refused');
  // An engine that gives up says nothing about the contract
  const { Instance } = WebAssembly;
  WebAssembly.Instance = function () { throw new RangeError('out of memory'); };
  try { assert.deepEqual([asked().verdict, asked().marks], ['not judged', null]); } finally { WebAssembly.Instance = Instance; }
});
test('another checker, shell or statement than the law\'s is no verdict at all', () => {
  const wrong = (more, why) => assert.throws(() => asked(more), (error) => error instanceof WrongLaw && why.test(error.message));
  wrong({ checker: fake({ salt: 1 }) }, /another checker/);
  wrong({ shell: Buffer.from('x') }, /another shell/);
  for (const statement of ['"Kept.program" : "FileKeeps"', '{file}', '"a" : {file} {file}']) wrong({ spec: { ...spec, statement } }, /one {file}/);
  for (const maxFuel of ['0', `${2n ** 63n}`]) wrong({ spec: { ...spec, maxFuel } }, /fuel/);
  const plain = fake({ metered: false });
  wrong({ checker: plain, spec: { ...spec, checker: ref(plain) } }, /metered/);
  wrong({ spec: { ...spec, maxMemoryBytes: '65536' } }, /more memory/);
});
