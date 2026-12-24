// Tests for wasm/portable/host.mjs: verifies unsigned i64 handling, heap maps/moves,
// and out-of-bounds/overflow refusals in the portable Rattle WASM host.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from './host.mjs';

const uleb = (n) => {
  const out = [];
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return out;
};
const sleb = (n) => {
  const out = [];
  let v = BigInt(n);
  while (true) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0)) {
      out.push(b);
      return out;
    }
    out.push(b | 0x80);
  }
};
const vec = (items) => [...uleb(items.length), ...items.flat()];
const sec = (id, body) => [id, ...uleb(body.length), ...body];
const str = (s) => {
  const b = [...Buffer.from(s)];
  return [...uleb(b.length), ...b];
};

const I64 = 0x7e;
const i64 = (n) => [0x42, ...sleb(n)];
const syscall = (num, file, addr, size) => [
  ...i64(num), ...i64(file), ...addr, ...size, ...i64(0), ...i64(0), ...i64(0),
  0x10, 0x02,
];

function buildModule(body, { pages = 1, maxPages = 64, locals = [] } = {}) {
  const types = [
    [0x60, 0x00, 0x00],
    [0x60, 0x07, I64, I64, I64, I64, I64, I64, I64, 0x01, I64],
    [0x60, 0x01, I64, 0x01, I64],
    [0x60, 0x02, I64, I64, 0x01, I64],
    [0x60, 0x03, I64, I64, I64, 0x01, I64],
  ];
  const imports = [
    [...str('host'), ...str('0'), 0x00, 0x00],
    [...str('host'), ...str('1'), 0x00, 0x00],
    [...str('host'), ...str('2'), 0x00, 0x01],
    [...str('host'), ...str('3'), 0x00, 0x02],
    [...str('host'), ...str('4'), 0x00, 0x03],
    [...str('host'), ...str('5'), 0x00, 0x04],
    [...str('host'), ...str('m'), 0x02, 0x01, ...uleb(pages), ...uleb(maxPages)],
  ];
  const codeBody = [...vec(locals.map(([n, t]) => [...uleb(n), t])), ...body, 0x0b];
  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...sec(1, vec(types)),
    ...sec(2, vec(imports)),
    ...sec(3, vec([[0x00]])),
    ...sec(7, vec([[...str('m'), 0x02, 0x00], [...str('f6'), 0x00, ...uleb(6)]])),
    ...sec(10, vec([[...uleb(codeBody.length), ...codeBody]])),
  ]);
}

test('portable host handles unsigned i64 maps/moves and refuses huge allocations cleanly', async () => {
  const bytes = buildModule([
    // ptr1 = maps(65536)
    ...i64(65536), 0x10, 0x03, 0x21, 0x00,
    // read(0, ptr1, 3)
    ...syscall(0, 0, [0x20, 0x00], i64(3)), 0x1a,
    // ptr2 = moves(ptr1, 3, 65536)
    0x20, 0x00, ...i64(3), ...i64(65536), 0x10, 0x05, 0x21, 0x01,
    // write(1, ptr2, 3)
    ...syscall(1, 1, [0x20, 0x01], i64(3)), 0x1a,
    // verify maps(-1) == 0 -> store byte at addr 0 and write it
    0x41, 0x00, ...i64(-1), 0x10, 0x03, 0x50, 0x3a, 0x00, 0x00,
    ...syscall(1, 1, i64(0), i64(1)), 0x1a,
    // exit_group(0)
    ...syscall(231, 0, i64(0), i64(0)), 0x1a,
  ], { pages: 1, maxPages: 16, locals: [[2, I64]] });

  const res = await run(bytes, { stdin: new Uint8Array([7, 8, 9]) });
  assert.equal(res.outcome, 'exited 0');
  assert.deepEqual(res.stdout, new Uint8Array([7, 8, 9, 1]));
});
