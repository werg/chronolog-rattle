// Tests for wasm/tools/parts.mjs: verifies full-featured HasRoom acceptance (heap via host imports 3..5,
// recursion, call_indirect), real safety rejections (raw memory.grow, oversized pages, low stack, unknown
// host imports), and opt-in STATIC_ROOM=1 enforcement.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const PARTS = new URL('./parts.mjs', import.meta.url).pathname;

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
  let more = true;
  while (more) {
    let b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && (b & 0x40) === 0) || (n === -1 && (b & 0x40) !== 0)) more = false;
    else b |= 0x80;
    out.push(b);
  }
  return out;
};
const vec = (items) => [...uleb(items.length), ...items.flat()];
const sec = (id, body) => [id, ...uleb(body.length), ...body];
const str = (s) => {
  const b = [...Buffer.from(s)];
  return [...uleb(b.length), ...b];
};

/** Builds a minimal valid WASM binary matching Rattle's host import + entry convention. */
function makeModule({ hosts = 6, pages = 2, stackPtr = 131072, bodies }) {
  // Type 0: () -> ()
  const typeSec = sec(1, vec([[0x60, 0x00, 0x00]]));
  const imports = [];
  for (let i = 0; i < hosts; i++) imports.push([...str('h'), ...str(String(i)), 0x00, 0x00]);
  // Memory import
  imports.push([...str('h'), ...str('m'), 0x02, 0x01, ...uleb(pages), ...uleb(Math.max(pages, 1024))]);
  const importSec = sec(2, vec(imports));
  // Entry function: i64.const 0; i64.const stackPtr; call <first user fn>; end
  const entry = [0x42, ...sleb(0), 0x42, ...sleb(stackPtr), 0x10, ...uleb(hosts), 0x0b];
  const allBodies = [...bodies, entry];
  const funcSec = sec(3, vec(allBodies.map(() => [0x00])));
  const codeSec = sec(10, vec(allBodies.map((code) => {
    const body = [0x00, ...code]; // 0 locals + code
    return [...uleb(body.length), ...body];
  })));
  return Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...typeSec, ...importSec, ...funcSec, ...codeSec]);
}

function runParts(wasm, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rattle-parts-'));
  const file = join(dir, 'mod.wasm');
  writeFileSync(file, wasm);
  try {
    const stdout = execFileSync(process.execPath, [PARTS, file, '"Test.found"', '1000'], {
      env: { ...process.env, ...env },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, stdout };
  } catch (err) {
    return { ok: false, stderr: String(err.stderr ?? err.message) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('full-featured HasRoom accepts heap (maps/unmaps/moves), direct & mutual recursion, and call_indirect', () => {
  // fn 0 (idx 6): calls maps(3), unmaps(4), moves(5), itself(6), fn1(7), and call_indirect type 0
  const fn0 = [
    0x10, ...uleb(3),
    0x10, ...uleb(4),
    0x10, ...uleb(5),
    0x10, ...uleb(6),
    0x10, ...uleb(7),
    0x41, ...sleb(0), 0x11, ...uleb(0), ...uleb(0),
    0x0b,
  ];
  // fn 1 (idx 7): mutually recursive call back to fn 0 (idx 6)
  const fn1 = [0x10, ...uleb(6), 0x0b];
  const res = runParts(makeModule({ bodies: [fn0, fn1] }));
  assert.equal(res.ok, true, res.stderr);
  assert.match(res.stdout, /"Wasm\.Room\.HasRoom"/);
  assert.match(res.stdout, /"Wasm\.Room\.bounded_from_groups"/);
  assert.match(res.stdout, /"Wasm\.Room\.starts_bounded"/);
});

test('full-featured HasRoom refuses raw memory.grow, oversized pages, low stack, and unknown host imports', () => {
  // Raw memory.grow (0x40 0x00)
  const grow = runParts(makeModule({ bodies: [[0x41, 0x01, 0x40, 0x00, 0x1a, 0x0b]] }));
  assert.equal(grow.ok, false);
  assert.match(grow.stderr, /memory\.grow/);

  // Initial pages > 1024
  const big = runParts(makeModule({ pages: 1025, bodies: [[0x0b]] }));
  assert.equal(big.ok, false);
  assert.match(big.stderr, /memory/);

  // Initial stack below 65536
  const lowStack = runParts(makeModule({ stackPtr: 65535, bodies: [[0x0b]] }));
  assert.equal(lowStack.ok, false);
  assert.match(lowStack.stderr, /stack guard/);

  // More than 6 host imports
  const badHost = runParts(makeModule({ hosts: 7, bodies: [[0x10, ...uleb(6), 0x0b]] }));
  assert.equal(badHost.ok, false);
  assert.match(badHost.stderr, /host import/);
});

test('opt-in STATIC_ROOM=1 still rejects heap, recursion, and call_indirect while accepting acyclic no-heap modules', () => {
  const heap = runParts(makeModule({ bodies: [[0x10, ...uleb(3), 0x0b]] }), { STATIC_ROOM: '1' });
  assert.equal(heap.ok, false);
  assert.match(heap.stderr, /STATIC_ROOM=1 forbids heap/);

  const rec = runParts(makeModule({ bodies: [[0x10, ...uleb(6), 0x0b]] }), { STATIC_ROOM: '1' });
  assert.equal(rec.ok, false);
  assert.match(rec.stderr, /STATIC_ROOM=1 forbids recursion/);

  const indirect = runParts(makeModule({ bodies: [[0x41, 0x00, 0x11, 0x00, 0x00, 0x0b]] }), { STATIC_ROOM: '1' });
  assert.equal(indirect.ok, false);
  assert.match(indirect.stderr, /STATIC_ROOM=1 forbids indirect/);

  const plain = runParts(makeModule({ bodies: [[0x10, ...uleb(2), 0x0b]] }), { STATIC_ROOM: '1' });
  assert.equal(plain.ok, true, plain.stderr);
  assert.match(plain.stdout, /"Wasm\.Room\.HasStaticRoom"/);
});
