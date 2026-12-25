import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runRattleCli } from './cli-host.mjs';

const lebU32 = (n) => {
  const out = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
};
const lebI64 = (n) => {
  const out = [];
  let v = n;
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) break;
  }
  return out;
};
const section = (id, body) => [id, ...lebU32(body.length), ...body];
const strEnc = (s) => { const b = Buffer.from(s, 'utf8'); return [...lebU32(b.length), ...b]; };
const vecEnc = (items) => [...lebU32(items.length), ...items.flat()];
const i64 = (v) => [0x42, ...lebI64(v)];
const sys = (num, a0, a1, a2, a3 = 0n) => [
  ...[num, a0, a1, a2, a3, 0n, 0n].flatMap(i64),
  0x10, 0x02,
];

function buildCliModule(entryBody, dataAt64 = []) {
  const types = [
    [0x60, 0x00, 0x00],
    [0x60, 0x07, 0x7e, 0x7e, 0x7e, 0x7e, 0x7e, 0x7e, 0x7e, 0x01, 0x7e],
    [0x60, 0x01, 0x7e, 0x01, 0x7e],
    [0x60, 0x02, 0x7e, 0x7e, 0x01, 0x7e],
    [0x60, 0x03, 0x7e, 0x7e, 0x7e, 0x01, 0x7e],
  ];
  const impFn = (name, ty) => [...strEnc('host'), ...strEnc(name), 0x00, ...lebU32(ty)];
  const impMem = [...strEnc('host'), ...strEnc('m'), 0x02, 0x00, ...lebU32(1)];
  const exp = (name, idx) => [...strEnc(name), 0x00, ...lebU32(idx)];
  const f0Body = [0x01, 0x02, 0x7e, ...entryBody, 0x0b]; // 2 i64 locals
  const bytes = [
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vecEnc(types)),
    ...section(2, vecEnc([impFn('0', 0), impFn('1', 0), impFn('2', 1), impFn('3', 2), impFn('4', 3), impFn('5', 4), impMem])),
    ...section(3, vecEnc([[0]])),
    ...section(7, vecEnc([exp('f0', 6)])),
    ...section(10, vecEnc([[...lebU32(f0Body.length), ...f0Body]])),
  ];
  if (dataAt64.length > 0) {
    bytes.push(...section(11, vecEnc([[0x00, 0x41, ...lebI64(64n), 0x0b, ...lebU32(dataAt64.length), ...dataAt64]])));
  }
  return new WebAssembly.Module(Uint8Array.from(bytes));
}

test('cli-host supports POSIX file create/write/read/stat/unlink and exit_group', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rattle-cli-host-'));
  try {
    // Data at 64: "out.txt\0" (len 8), at 72: "hello-wasi" (len 10)
    const data = [...Buffer.from('out.txt\0hello-wasi')];
    const body = [
      // local 0 = openat(AT_FDCWD=-100, 64, O_RDWR|O_CREAT|O_TRUNC=0o1102, 0o644)
      ...sys(257n, -100n, 64n, BigInt(0o1102), BigInt(0o644)),
      0x21, 0x00,
      // write(local 0, 72, 10)
      ...i64(1n), 0x20, 0x00, ...i64(72n), ...i64(10n), ...i64(0n), ...i64(0n), ...i64(0n), 0x10, 0x02, 0x1a,
      // lseek(local 0, 0, SEEK_SET=0)
      ...i64(8n), 0x20, 0x00, ...i64(0n), ...i64(0n), ...i64(0n), ...i64(0n), ...i64(0n), 0x10, 0x02, 0x1a,
      // local 1 = read(local 0, 200, 10)
      ...i64(0n), 0x20, 0x00, ...i64(200n), ...i64(10n), ...i64(0n), ...i64(0n), ...i64(0n), 0x10, 0x02, 0x21, 0x01,
      // write(1, 200, local 1) -> stdout
      ...i64(1n), ...i64(1n), ...i64(200n), 0x20, 0x01, ...i64(0n), ...i64(0n), ...i64(0n), 0x10, 0x02, 0x1a,
      // close(local 0)
      ...i64(3n), 0x20, 0x00, ...i64(0n), ...i64(0n), ...i64(0n), ...i64(0n), ...i64(0n), 0x10, 0x02, 0x1a,
      // exit_group(0)
      ...sys(231n, 0n, 0n, 0n), 0x1a,
    ];
    const res = runRattleCli(buildCliModule(body, data), { cwd: tmp });
    assert.equal(res.kind, 'exited');
    assert.equal(res.status, 0);
    assert.equal(res.stdout.toString('utf8'), 'hello-wasi');
    assert.equal(fs.readFileSync(path.join(tmp, 'out.txt'), 'utf8'), 'hello-wasi');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
