// A linked module against the host that the promise describes (host.mjs): it gives the same answer or none, whatever the module does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asker, pagesOf } from './host.mjs';
import { ANSWER_ROOM, BASE, INPUT_ROOM, NotLinked, leb, link, signed, vector as vec, text as str } from './link.mjs';
import { made } from './made.mjs';

const i32 = (n) => [0x41, ...signed(n | 0)], i64 = (n) => [0x42, ...signed(BigInt.asIntN(64, BigInt(n)))], DROP = [0x1a];
const wide = (n) => (Array.isArray(n) ? n : i64(n));
const system = (number, file, address, size) => [...[number, file, address, size, 0, 0, 0].flatMap(wide), 0x10, 2];
const reads = (address, size) => system(0, 0, address, size), gives = (address, size) => system(1, 1, address, size), exits = (status) => [...system(231, status, 0, 0), ...DROP];
const maps = (size) => [...wide(size), 0x10, 3], unmaps = (address, size) => [...wide(address), ...wide(size), 0x10, 4], moves = (address, size, next) => [...[address, size, next].flatMap(wide), 0x10, 5];
const load = (at, offset = 0) => [...i32(at), 0x2d, 0, ...leb(offset)], store = (at, value, offset = 0) => [...i32(at), ...i32(value), 0x3a, 0, ...leb(offset)];

const wanted = (bytes, input) => { const m = new WebAssembly.Module(bytes), { answer } = asker(m, pagesOf(m))(input); return answer && Buffer.from(answer).toString('hex'); };
const asked = (module, input) => {
  const it = new WebAssembly.Instance(module).exports;
  try {
    const at = it.alloc(input.length);
    new Uint8Array(it.memory.buffer).set(input, at);
    const r = BigInt.asUintN(64, it.call(at, input.length));
    return Buffer.from(it.memory.buffer, Number(r >> 32n), Number(r & 0xffffffffn)).toString('hex');
  } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError)) throw error;
    return null;
  }
};
const both = (code, input = Buffer.from('hello'), how = {}) => { const bytes = made(code, how); return [wanted(bytes, input), asked(new WebAssembly.Module(link(bytes)), input)]; };
const same = (expected, ...rest) => assert.deepEqual(both(...rest), [expected, expected]);
const hex = (s) => Buffer.from(s).toString('hex');

test('it has no imports, and what a contract exports', () => {
  const module = new WebAssembly.Module(link(made([exits(0)])));
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  assert.deepEqual(WebAssembly.Module.exports(module).map((it) => `${it.name} ${it.kind}`), ['memory memory', 'alloc function', 'call function']);
  assert.deepEqual(link(made([exits(0)])), link(made([exits(0)])));
});

test('it reads, answers and ends as with the host', () => {
  same(hex('hello'), [reads(100, 1000), 0x21, 0, gives(100, [0x20, 0]), DROP, exits(0)]);
  same(hex('helo'), [reads(100, 2), DROP, reads(102, 1), DROP, reads(102, 1), DROP, reads(103, 9), DROP, reads(103, 9), DROP, gives(100, 4), DROP, exits(256)]);
  same(hex('abc'), [gives(64, 3), DROP, exits(0)], undefined, { data: [...Buffer.from('abc')] });
  same('', [gives(64, 0), DROP, exits(0)]);
  for (const none of [[exits(0)], [gives(64, 3), DROP, exits(1)], [gives(64, 3), DROP], [gives(64, 3), DROP, gives(64, 3), DROP, exits(0)], [gives(64, 3), DROP, 0x10, 0], [gives(64, 3), DROP, 0x10, 1], [gives(64, 3), DROP, 0x00]]) same(null, none);
  // Other calls, other files and requests that are too large are refused with ENOSYS
  for (const call of [system(9, 0, 0, 0), system(1, 2, 0, 1), system(0, 3, 0, 1), system(1, 1, 0, 2 ** 30 + 1), system(1, 1, 0, -1)]) same('daffffffffffffff', [0x41, 0, call, 0x37, 0, 0, gives(0, 8), DROP, exits(0)]);
});

test('its memory grows as with the host', () => {
  const tells = (...calls) => [calls.map((it, k) => [i32(8 * k), it, 0x37, 0, 0]), gives(0, 8 * calls.length), DROP, exits(0)];
  for (const calls of [[maps(1), maps(65536), maps(65537), maps(0), unmaps(65536, 1), maps(1)], [maps(2 ** 26), maps(-1), maps(2 ** 26 + 1), maps(2 ** 40)], [moves(0, 8, 100), moves(65536, 100, 5)], [moves(0, 5, -1)]]) {
    const [a, b] = both(tells(...calls));
    assert.ok(a); assert.equal(b, a);
  }
  same(hex('abc') + '0000', [moves(64, 3, 70000), 0x21, 0, gives([0x20, 0], 5), DROP, exits(0)], undefined, { data: [...Buffer.from('abcdef')] });
  same('0100000003000000', [i32(0), 0x3f, 0, 0x36, 0, 0, maps(70000), DROP, i32(4), 0x3f, 0, 0x36, 0, 0, gives(0, 8), DROP, exits(0)]);
  // More than a device has: none here, though the model still has room. Never another answer
  assert.deepEqual(both(tells(maps(20 * 2 ** 20))), ['0000010000000000', null]);
});

test('what lies outside the program\'s memory is out of its reach', () => {
  const after = [gives(64, 1), DROP, exits(0)];
  for (const [at, offset] of [[-1, 0], [-BASE, 0], [-BASE + 65536, 0], [65536, 0], [0, 65536], [-1, 1], [-BASE, BASE], [2 ** 31, 2 ** 31]]) {
    same(null, [load(at, offset), DROP, after]);
    same(null, [store(at, 1, offset), after]);
  }
  for (const [to, from, size] of [[-BASE, 0, 4], [0, -BASE, 4], [0, 65535, 2], [65535, 0, 2], [0, 0, -1], [65537, 0, 0]]) same(null, [i32(to), i32(from), i32(size), 0xfc, 10, 0, 0, after]);
  for (const [to, size] of [[-BASE, 4], [65535, 2], [-1, 0]]) same(null, [i32(to), i32(7), i32(size), 0xfc, 11, 0, after]);
  same('07', [i32(65535), i32(7), i32(1), 0xfc, 11, 0, i32(64), i32(65535), i32(1), 0xfc, 10, 0, 0, after]);
  for (const call of [gives(65535, 2), gives(-1, 1), gives(2 ** 32 + 64, 1), reads(65535, 5), reads(2 ** 32, 5)]) same(null, [call, DROP, after]);
});

test('an answer that was given stays as it was', () => {
  const wipe = [i32(0), i32(255), i32(65536), 0xfc, 11, 0];
  same(hex('abc'), [gives(64, 3), DROP, wipe, exits(0)], undefined, { data: [...Buffer.from('abc')] });
  // Behind an exit in the middle, the model runs no further. Here the rest runs, and may only lose the answer
  same(hex('abc'), [gives(64, 3), DROP, exits(0), wipe], undefined, { data: [...Buffer.from('abc')] });
  assert.deepEqual(both([gives(64, 1), DROP, exits(0), wipe, gives(64, 3), DROP]), ['00', null]);
  assert.deepEqual(both([exits(0), gives(64, 1), DROP]), [null, null]);
  assert.deepEqual(both([gives(64, 1), DROP, exits(1), exits(0)]), [null, null]);
});

test('an instance answers once, and what is too long gets no answer', () => {
  const echo = made([maps(2 ** 20), DROP, reads(65536, 2 ** 20), 0x21, 0, gives(65536, [0x20, 0]), DROP, exits(0)]), module = new WebAssembly.Module(link(echo));
  const it = new WebAssembly.Instance(module).exports, at = it.alloc(3);
  it.call(at, 3);
  assert.throws(() => it.call(at, 3), WebAssembly.RuntimeError);
  assert.throws(() => new WebAssembly.Instance(module).exports.call(0, 3), WebAssembly.RuntimeError);
  const most = Buffer.alloc(ANSWER_ROOM, 7);
  assert.equal(asked(module, most), most.toString('hex'));
  assert.equal(asked(module, Buffer.alloc(ANSWER_ROOM + 1)), null);
  assert.throws(() => new WebAssembly.Instance(module).exports.alloc(INPUT_ROOM + 1), WebAssembly.RuntimeError);
  assert.equal(asked(new WebAssembly.Module(link(made([maps(2 ** 20), DROP, reads(65536, 2 ** 20), 0x21, 0, i32(64), 0x20, 0, 0x37, 0, 0, gives(64, 8), DROP, exits(0)]))), Buffer.alloc(INPUT_ROOM)), '00000d0000000000');
});

test('it refuses what it doesn\'t know', () => {
  const refused = (bytes, why) => assert.throws(() => link(bytes), (error) => error instanceof NotLinked && why.test(error.message), String(why));
  refused(made([i32(1), 0x40, 0, DROP]), /takes memory/);
  refused(made([0xfd, 12]), /instruction 0xfd/);
  refused(made([0xfc, 8, 0, 0]), /instruction 0xfc 8/);
  refused(made([0xd0, 0x70, DROP]), /instruction 0xd0/);
  refused(made([0x06, 0x40]), /instruction 0x6/);
  refused(made([0x10, 7]), /names a function/);
  refused(made([0x23, 0, DROP]), /names a global/);
  refused(made([load(0, 2 ** 32 - 1), DROP]), /offset is too large/);
  refused(made([i32(0), 0x28, 0x40, 0, 0, DROP]), /alignment/);
  refused(made([exits(0)], { pages: 241 }), /begins with 241/);
  refused(made([exits(0)], { data: [1, 2], at: 65535 }), /outside its memory/);
  refused(made([exits(0)], { change: { 9: vec([[0, ...i32(0), 0x0b, 1, 7]]) } }), /names a function/);
  refused(made([exits(0)], { change: { 8: [6] } }), /section 8/);
  refused(made([exits(0)], { change: { 2: vec([[...str('host'), ...str('0'), 0, 0]]) } }), /asks its host/);
  refused(made([exits(0)], { change: { 1: vec([[0x60, 0, 0]]) } }), /host is another/);
  refused(made([exits(0)], { change: { 6: null } }), /lacks a section/);
  refused(Uint8Array.of(1, 2, 3), /no WebAssembly/);
  const whole = made([exits(0)]);
  for (let n = 0; n < whole.length; n++) assert.throws(() => link(whole.subarray(0, n)), NotLinked, `the first ${n} bytes`);
});

test('random programs get the same answer or none', () => {
  let state = 7n;
  const random = (n) => { state = (state * 6364136223846793005n + 1442695040888963407n) & ((1n << 64n) - 1n); return Number((state >> 33n) % BigInt(n)); };
  const pick = (...all) => all[random(all.length)]();
  const place = () => pick(() => random(200), () => random(200), () => 65530 + random(12), () => 65536 * random(5) + random(100), () => -random(3) * 65536 - random(9), () => BASE + random(99));
  const size = () => pick(() => random(20), () => random(20), () => random(20), () => 65536 * random(4) + random(3), () => -random(5)), value = () => pick(() => i64(place()), () => [0x20, 0], () => [0x20, 1]);
  const step = () => pick(
    () => [reads(value(), i64(size())), 0x21, random(2)], () => [gives(value(), pick(() => i64(size()), () => [0x20, random(2)])), DROP],
    () => [maps(size()), 0x21, random(2)], () => [moves(value(), size(), size()), 0x21, random(2)], () => [store(place(), random(256), random(9)), store(random(200), random(256))],
    () => [load(place()), 0xad, 0x21, random(2)], () => [i32(place()), i32(place()), i32(size()), 0xfc, 10, 0, 0], () => [i32(place()), i32(random(256)), i32(size()), 0xfc, 11, 0],
    () => [reads(100, 9), 0x21, 0], () => [reads(100, 9), 0x21, 0], () => (random(5) ? [] : [exits(random(2))]));
  const seen = { same: 0, answers: 0, less: 0 };
  for (let k = 0; k < 6000; k++) {
    const code = [Array.from({ length: 1 + random(6) }, step), random(4) ? [gives(100, 9), DROP] : [], exits(0)], input = Buffer.from(Array.from({ length: random(30) }, () => random(256)));
    const [a, b] = both(code, input, { data: [1, 2, 3, 4], pages: 1 + random(3) });
    assert.ok(b === a || b === null, `program ${k}: ${a} with the host, ${b} linked`);
    if (a === b) seen.same++; else seen.less++;
    if (b !== null) seen.answers++;
  }
  // (so that the test doesn't pass because nothing ever answers)
  assert.ok(seen.answers > 1000 && seen.less < 600, JSON.stringify(seen));
  console.log(JSON.stringify(seen));
});
