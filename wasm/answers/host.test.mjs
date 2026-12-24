// Tests for wasm/answers/host.mjs: verifies heap allocation (maps/unmaps/moves), 64 MiB cap,
// unsigned i64 handling (matching Wasm.Promise.asked), and read/write/exit semantics.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asker, pagesOf } from './host.mjs';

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

/** Builds a valid module using the Rattle host import layout (0..5 + memory m) with one entry `f6`. */
function compileEntry(body, { pages = 1, locals = [] } = {}) {
  // Type 0: () -> ()
  // Type 1: (i64, i64, i64, i64, i64, i64, i64) -> i64  (system)
  // Type 2: (i64) -> i64                                 (maps)
  // Type 3: (i64, i64) -> i64                            (unmaps)
  // Type 4: (i64, i64, i64) -> i64                       (moves)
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
    [...str('host'), ...str('m'), 0x02, 0x01, ...uleb(pages), ...uleb(1024)],
  ];
  const codeBody = [...vec(locals.map(([n, t]) => [...uleb(n), t])), ...body, 0x0b];
  const bytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...sec(1, vec(types)),
    ...sec(2, vec(imports)),
    ...sec(3, vec([[0x00]])),
    ...sec(7, vec([[...str('f6'), 0x00, ...uleb(6)]])),
    ...sec(10, vec([[...uleb(codeBody.length), ...codeBody]])),
  ]);
  return new WebAssembly.Module(bytes);
}

const i64 = (n) => [0x42, ...sleb(n)];
const syscall = (num, file, addr, size) => [
  ...i64(num), ...i64(file), ...addr, ...size, ...i64(0), ...i64(0), ...i64(0),
  0x10, 0x02,
];

test('host maps, moves, reads input into heap, and writes answer', () => {
  // local 0 = ptr1 = maps(65536)
  // read(0, ptr1, 4)
  // local 1 = ptr2 = moves(ptr1, 4, 131072)
  // write(1, ptr2, 4)
  // exit(0)
  const mod = compileEntry([
    ...i64(65536), 0x10, 0x03, 0x21, 0x00, // local.set 0 (ptr1 = 65536)
    ...syscall(0, 0, [0x20, 0x00], i64(4)), 0x1a,
    0x20, 0x00, ...i64(4), ...i64(131072), 0x10, 0x05, 0x21, 0x01, // local.set 1 (ptr2 = 131072)
    ...syscall(1, 1, [0x20, 0x01], i64(4)), 0x1a,
    ...syscall(231, 0, i64(0), i64(0)), 0x1a,
  ], { pages: 1, locals: [[2, I64]] });

  assert.equal(pagesOf(mod), 1);
  const ask = asker(mod, 1);
  const res = ask(new Uint8Array([10, 20, 30, 40, 50]));
  assert.equal(res.status, 0);
  assert.deepEqual(res.answer, new Uint8Array([10, 20, 30, 40]));
});

test('host treats i64 sizes as unsigned and enforces 64 MiB cap (matching Promise.asked)', () => {
  // maps(-1n) must return 0 (unsigned 2^64-1 > 64 MiB), not grow 0 pages!
  // maps(64 MiB) when already at 1 page must return 0 (1 + 1024 > 1024)!
  // read(0, 0, -1n) must return -38n (ENOSYS), not accept negative size!
  // Write 3 bytes [mapsNeg == 0, mapsBig == 0, readNeg == -38] to address 0 and answer them.
  const mod = compileEntry([
    // mem[0] = (maps(-1) == 0)
    0x41, 0x00, ...i64(-1), 0x10, 0x03, 0x50, 0x3a, 0x00, 0x00,
    // mem[1] = (maps(64 MiB) == 0)
    0x41, 0x01, ...i64(1024 * 65536), 0x10, 0x03, 0x50, 0x3a, 0x00, 0x00,
    // mem[2] = (read(0, 0, -1) == -38)
    0x41, 0x02, ...syscall(0, 0, i64(0), i64(-1)), ...i64(-38), 0x51, 0x3a, 0x00, 0x00,
    // write(1, 0, 3) + exit(0)
    ...syscall(1, 1, i64(0), i64(3)), 0x1a,
    ...syscall(231, 0, i64(0), i64(0)), 0x1a,
  ], { pages: 1 });

  const res = asker(mod, 1)(new Uint8Array([1, 2, 3]));
  assert.equal(res.status, 0);
  assert.deepEqual(res.answer, new Uint8Array([1, 1, 1]));
});
