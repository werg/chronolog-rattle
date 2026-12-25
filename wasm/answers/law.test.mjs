// A law's file: what it gives back, and that nothing in it can be exchanged. Whether the checker of it is right is for `law.test.sh`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WrongLaw, contentRef, hex } from './claim.mjs';
import { checkerOf, readLaw, writeLaw } from './law.mjs';

const text = (it) => Buffer.from(it), ref = (it) => hex(contentRef(it));
const law = (more = {}) => {
  const shell = text('the owner\'s part'), exit = text('the way out');
  return { spec: { exit: ref(exit), shell: ref(shell), checker: 'a'.repeat(64), statement: '"Kept.program" : "FileKeeps" "Passes" ({file})', maxFuel: '100', maxMemoryBytes: `${2 ** 30}` }, shell, exit, library: text('!<arch>\n'), vouched: text('a,b'), arena: 7, ...more };
};
const wrong = (run, why) => assert.throws(run, (error) => error instanceof WrongLaw && why.test(error.message));

test('it gives back what was put into it, with and without the owner\'s contracts', () => {
  const plain = (it) => JSON.stringify({ ...it, ...Object.fromEntries(['shell', 'exit', 'library', 'vouched'].map((k) => [k, it[k] && hex(it[k])])) });
  const bare = law({ shell: null, exit: null }); bare.spec = { ...bare.spec, shell: null, exit: null };
  for (const it of [law(), bare]) assert.equal(plain(readLaw(writeLaw(it))), plain(it));
});
test('another shell or exit than the law\'s, or one too few, is no law', () => {
  wrong(() => readLaw(writeLaw(law({ shell: text('another') }))), /the shell in this file/);
  wrong(() => readLaw(writeLaw(law({ exit: text('another') }))), /the exit in this file/);
  wrong(() => readLaw(writeLaw(law({ exit: null }))), /damaged/);
});
test('what is no law\'s file, is cut short or says nonsense', () => {
  const file = writeLaw(law());
  wrong(() => readLaw(text('something')), /no law's file/);
  for (const n of [16, 20, file.length - 3]) wrong(() => readLaw(file.subarray(0, n)), /damaged/);
  for (const spec of [{ checker: 'x' }, { maxFuel: '-1' }, { maxMemoryBytes: 7 }, { statement: null }]) wrong(() => readLaw(writeLaw({ ...law(), spec: { ...law().spec, ...spec } })), /no law/);
  for (const arena of [0, 1.5, '7']) wrong(() => readLaw(writeLaw(law({ arena }))), /damaged/);
});
test('a general checker that can\'t load it makes none', () => wrong(() => checkerOf(law(), text('no module')), /no checker/));
