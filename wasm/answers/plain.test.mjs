// Tests for wasm/answers/plain.mjs: verifies plain-language diagnostics for recursive functions
// (pointing to `<fn>-size` in `Invariants.antt`), mutable statics, and broken law conditions.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

const PLAIN = new URL('./plain.mjs', import.meta.url).pathname;
const STRATEGY = new URL('../../chronolog/strategy', import.meta.url).pathname;

function runPlain(input) {
  return execFileSync(process.execPath, [PLAIN, STRATEGY], {
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

test('plain.mjs guides recursive functions to `<fn>-size` in Invariants.antt', () => {
  const compilerMsg = [
    'error: `terms::best_buy_price` is recursive and has to end, so it needs a size',
    ' --> src/terms.rt:10:1',
    '10 | fn best_buy_price(tiers: &[u64], i: usize, best: u64) -> u64',
    '',
  ].join('\n');
  const out = runPlain(compilerMsg);
  assert.match(out, /terms\.rt, line 10/);
  assert.match(out, /`<fn>-size`/);
  assert.match(out, /Invariants\.antt/);
});

test('plain.mjs explains broken law conditions with counterexample values', () => {
  const compilerMsg = [
    'error: goal failed',
    '    goal answer-ensures, line 25 : ⟦pays : elim result [ Some gets ↦ gets.ku ≤ specs.most_paid * offer.now.corn | None ↦ specs.no_deal ]⟧ where offer = args.offer, result = make-Some _ { ku = 1000; corn = 0; }',
    '      The hypotheses hold, and the goal fails',
    '      `known.args.offer.now.ku` = `0`',
    '      `known.args.offer.now.corn` = `0`',
    '',
  ].join('\n');
  const out = runPlain(compilerMsg);
  assert.match(out, /Line 25 breaks the law/);
  assert.match(out, /1000/);
});

test('plain.mjs says that a law\'s library lacks something', () => {
  const said = runPlain('antt-core: "submission.a": Parse: the module\'s binary form does not read back: "submission.a", the member "Rattle-alloc-crate-slice.oantt/": reference 13 of the file\'s table: no definition `Rattle-alloc-crate-gathered.piece\'10000012.function-code-eef75989719b3e96` is installed (at byte 2595 of the body)\n');
  assert.match(said, /keeps the law, and uses something of Rattle's library `alloc`/);
});
