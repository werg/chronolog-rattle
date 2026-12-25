// Small modules for the suites.
import { leb, signed, text as str, vector as vec } from './link.mjs';

const i32 = (n) => [0x41, ...signed(n | 0)];
/** A module as the backend lays them out, whose one function has these instructions, with i64 locals. */
export const made = (code, { pages = 1, data = [], at = 64, locals = 2, change = {} } = {}) => {
  const L = 0x7e, types = [[[], []], [[], []], [Array(7).fill(L), [L]], [[L], [L]], [[L, L], [L]], [[L, L, L], [L]], [[], []]].map(([a, b]) => [0x60, ...vec(a.map((it) => [it])), ...vec(b.map((it) => [it]))]);
  const imports = [...Array.from({ length: 6 }, (_, k) => [...str('host'), ...str(`${k}`), 0, k]), [...str('host'), ...str('m'), 2, 1, ...leb(pages), ...leb(65536)]];
  const f = [...vec([[...leb(locals), L]]), ...code.flat(3), 0x0b];
  const sections = { 1: vec(types), 2: vec(imports), 3: vec([[6]]), 4: [1, 0x70, 0, 1], 6: [0], 7: vec([[...str('f0'), 0, 6], [...str('m'), 2, 0]]), 9: vec([[0, ...i32(0), 0x0b, 1, 6]]), 10: vec([[...leb(f.length), ...f]]), 11: vec([[0, ...i32(at), 0x0b, ...vec(data.map((it) => [it]))]]), ...change };
  return Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...Object.entries(sections).flatMap(([id, body]) => (body ? [+id, ...leb(body.length), ...body] : []))]);
};
