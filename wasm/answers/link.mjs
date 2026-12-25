// node link.mjs MODULE.wasm OUT.wasm [SHELL.wasm]: from a module whose file keeps its promise (`Wasm.Promise.FileKeeps`) to a contract without imports, as
// Chronolog runs it: `memory`, `alloc(length)` and `call(pointer, length)`, which gives the answer's place times 2^32 plus its length.
//
// The six functions and the memory that such a module asks of its host (`asked` in ../model/src/Promise.antt) become part of it:
//
// - The host's functions stand where the imports stood, so every function keeps its number, and so do the types and globals.
// - **The program's memory begins at a fixed place, its base.** Every place in the code that names memory gets that added to its offset, which WebAssembly
//   adds without wrapping round. So no load or store of the program's can reach what lies below, where the input and the answer are, and one that goes past
//   the program's memory traps, as in the model. This holds of any module, also of one that was made to deceive: its proof is about the model's host, and it
//   runs with that one.
// - Whatever this host can't do just as the model says, it doesn't do otherwise: it traps, and a trap is no answer. That is so for memory beyond what a
//   device gives a contract, and for an input or an answer that is too long. The promise speaks of each answer at every moment of a run, so of a run that stops too.
// - There is an answer if the program gave one, once, and then ended with status 0. The model's run ends there. A module can't end from within a call, so what
//   is left of its code still runs; it can't change the answer any more, and in the backend's modules nothing is left (`entry` in ../backend/src/Program.antt).
//
// SHELL is what stands around the program, and whoever writes the law writes it: a contract that asks its host for one function, `proved` `answer(at, length,
// to, room)`, and that is the program. The program gets the bytes that the shell shows it and gives the answer's length back; it sees nothing else, and
// reaches nothing of the shell's. If it has no answer, there is none of the whole. What the shell makes of an answer is not in the proof.
// Without a SHELL the contract takes and gives the program's own bytes.
//
// The same modules give the same bytes everywhere, so whoever checks a proof links them again and compares. Anything unknown is refused.
import { readFileSync, writeFileSync } from 'node:fs';

const PAGE = 65536, MOST_PAGES = 1024;
/// Without a shell: where the input and the answer lie, and how long they may be. Nothing lies in the first page.
const BARE_PAGES = 16, INPUT = PAGE, ANSWER = 14 * PAGE;
export const BASE = BARE_PAGES * PAGE, INPUT_ROOM = 13 * PAGE, ANSWER_ROOM = 2 * PAGE;
/// What a shell gets beyond the memory it begins with: 3 MiB, for the question and what it makes of it.
const SHELL_ROOM = 48;
/// What Chronolog gives a contract: 16 MiB.
const DEVICE_PAGES = 256;

export class NotLinked extends Error {}
const need = (is, why) => { if (!is) throw new NotLinked(why); };

// ---- Bytes

export const leb = (n) => { const out = []; do { const b = n % 128; n = Math.floor(n / 128); out.push(n ? b + 128 : b); } while (n); return out; };
export const signed = (n) => {
  const out = [];
  for (let v = BigInt(n); ;) {
    const b = Number(v & 127n);
    v >>= 7n;
    if ((v === 0n && b < 64) || (v === -1n && b >= 64)) return [...out, b];
    out.push(b + 128);
  }
};
export const vector = (items) => [...leb(items.length), ...items.flat()];
export const text = (s) => { const b = [...Buffer.from(s)]; return [...leb(b.length), ...b]; };

const reader = (bytes, at = 0, end = bytes.length) => ({
  get at() { return at; },
  get done() { return at === end; },
  byte() { need(at < end, 'it ends in the middle'); return bytes[at++]; },
  number() {
    let n = 0;
    for (let k = 0; k < 5; k++) {
      const b = this.byte();
      n += (b % 128) * 2 ** (7 * k);
      if (b < 128) { need(n < 2 ** 32, 'a number is too large'); return n; }
    }
    throw new NotLinked('a number is too long');
  },
  /** Past a signed number of at most so many bytes; its value, for an `i32.const`. */
  signed(most) {
    let v = 0n;
    for (let k = 0; k < most; k++) {
      const b = this.byte();
      v |= BigInt(b % 128) << BigInt(7 * k);
      if (b < 128) return BigInt.asIntN(7 * k + 7, v);
    }
    throw new NotLinked('a number is too long');
  },
  take(n) { need(at + n <= end, 'it ends in the middle'); return bytes.subarray(at, (at += n)); },
  part(n) { this.take(n); return reader(bytes, at - n, at); },
});

// ---- The host's functions, in WebAssembly

const I32 = 0x7f, I64 = 0x7e, NONE = 0x40;
const get = (x) => [0x20, ...leb(x)], set = (x) => [0x21, ...leb(x)], i32 = (n) => [0x41, ...signed(n | 0)], i64 = (n) => [0x42, ...signed(n)];
const call = (x) => [0x10, ...leb(x)], when = (then, other) => [0x04, NONE, ...then.flat(), ...(other ? [0x05, ...other.flat()] : []), 0x0b];
const TRAP = [0x00], RETURN = [0x0f], AND = [0x71], WRAP = [0xa7], WIDE = [0xad], SIZE = [0x3f, 0], GROW = [0x40, 0], COPY = [0xfc, 10, 0, 0], FILL = [0xfc, 11, 0];
const EQZ = [0x45], EQ32 = [0x46], NE32 = [0x47], GT32 = [0x4b], GE32 = [0x4f], OR = [0x72], ADD32 = [0x6a], SUB32 = [0x6b], SHR32 = [0x76], EQZ64 = [0x50], EQ64 = [0x51], GT64 = [0x56], ADD64 = [0x7c], SUB64 = [0x7d], MUL64 = [0x7e], AND64 = [0x83], OR64 = [0x84], SHL64 = [0x86], SHR64 = [0x88], SELECT = [0x1b];
const ENOSYS = [...i64(-38), ...RETURN];
/** A function's entry in the code section, with its locals beyond the parameters. */
const body = (locals, ...code) => { const all = [...vector(locals.map((type) => [1, type])), ...code.flat(2), 0x0b]; return [...leb(all.length), ...all]; };

/** `own`: the first of the functions below that aren't the host's. `mine`: the first of the globals below. `hidden`: the pages below the program's memory.
 * `before`: the entries of the table before the program's `entries`. */
const host = ({ own, mine, entry, hidden, before, entries, shell }) => {
  // The input's place and length, how much of it was read; the answer's place, how long it may be and is (-1: none yet); whether it has ended, and has begun
  const [input, length, taken, answer, room, given, ended, begun, pages] = Array.from({ length: 9 }, (_, k) => mine + k);
  const has = (x) => [0x23, ...leb(x)], put = (x) => [0x24, ...leb(x)], place = call(own), held = [...SIZE, ...i32(hidden), ...SUB32], moved = [...i32(hidden * PAGE), ...ADD32];
  // The pages that the size at local `x` takes
  const taking = (x) => [...get(x), ...i64(PAGE - 1), ...ADD64, ...i64(16), ...SHR64, ...WRAP];
  // Grows by them, and leaves the pages there were in local `old`; or gives the model's 0, if that has no room either
  const grow = (x, old) => [
    ...held, ...set(old),
    ...get(x), ...i64(MOST_PAGES * PAGE), ...GT64, ...when([i64(0), RETURN]),
    ...get(old), ...taking(x), ...ADD32, ...i32(MOST_PAGES), ...GT32, ...when([i64(0), RETURN]),
    ...taking(x), ...GROW, ...i32(-1), ...EQ32, ...when([TRAP]),
  ];
  const start = (old) => [...get(old), ...WIDE, ...i64(PAGE), ...MUL64];
  const answers = own + 4;
  return {
    globals: [0, 0, 0, 0, 0, -1, 0, 0, shell?.pages ?? 0].map((n) => [I32, 1, ...i32(n), 0x0b]),
    imports: [
      body([], TRAP),
      body([], TRAP),
      // system(number, file, address, size, …)
      body([I64],
        has(ended), when([TRAP]),
        // exit_group. A status other than 0 is a refusal
        get(0), i64(231), EQ64, when([
          get(1), i64(255), AND64, EQZ64, EQZ, when([TRAP]),
          has(given), i32(-1), EQ32, when([TRAP]),
          i32(1), put(ended), i64(0), RETURN]),
        get(3), i64(2 ** 30), GT64, when([ENOSYS]),
        // read from file 0: as much of the rest as is asked for
        get(0), EQZ64, get(1), EQZ64, AND, when([
          has(length), has(taken), SUB32, WIDE, set(7),
          get(7), get(3), get(7), get(3), GT64, EQZ, SELECT, set(7),
          get(2), get(7), place, has(input), has(taken), ADD32, get(7), WRAP, COPY,
          has(taken), get(7), WRAP, ADD32, put(taken), get(7), RETURN]),
        // write to file 1: the answer, once
        get(0), i64(1), EQ64, get(1), i64(1), EQ64, AND, when([
          has(given), i32(-1), NE32, when([TRAP]),
          get(3), has(room), WIDE, GT64, when([TRAP]),
          has(answer), get(2), get(3), place, get(3), WRAP, COPY,
          get(3), WRAP, put(given), get(3), RETURN]),
        i64(-38)),
      // maps(size)
      body([I32], grow(0, 1), start(1)),
      body([], i64(0)),
      // moves(address, size, new_size)
      body([I32],
        grow(2, 3),
        get(1), get(2), get(1), get(2), GT64, EQZ, SELECT, set(1),
        // (what it had has to lie before the new pages)
        get(1), start(3), GT64, when([TRAP]), get(0), start(3), get(1), SUB64, GT64, when([TRAP]),
        start(3), WRAP, moved, get(0), WRAP, moved, get(1), WRAP, COPY,
        start(3)),
    ],
    own: [
      // place(address, size): where that lies for the engine. All of it has to be the program's
      { type: [[I64, I64], [I32]], body: body([I64],
        held, WIDE, i64(PAGE), MUL64, set(2),
        get(1), get(2), GT64, when([TRAP]), get(0), get(2), get(1), SUB64, GT64, when([TRAP]),
        get(0), WRAP, moved) },
      // copy(to, from, size) and fill(to, byte, size), for the program's own `memory.copy` and `memory.fill`
      { type: [[I32, I32, I32], []], body: body([],
        get(0), WIDE, get(2), WIDE, place, get(1), WIDE, get(2), WIDE, place, get(2), COPY) },
      { type: [[I32, I32, I32], []], body: body([], get(0), WIDE, get(2), WIDE, place, get(1), get(2), FILL) },
      // entry(number): that of the program's own entry in the table, for its `call_indirect`
      { type: [[I32], [I32]], body: body([], get(0), i32(entries), GE32, when([TRAP]), get(0), i32(before), ADD32) },
      // answer(at, length, to, room). It answers once in an instance: its memory isn't fresh a second time
      { type: [[I32, I32, I32, I32], [I32]], body: body([],
        has(begun), when([TRAP]), i32(1), put(begun),
        [input, length, answer, room].map((x, k) => [...get(k), ...put(x)]), call(entry),
        has(ended), EQZ, when([TRAP]), has(given)) },
      ...(shell ? [
        // The shell's `memory.grow`
        { type: [[I32], [I32]], body: body([],
          get(0), i32(hidden), has(pages), SUB32, GT32, when([i32(-1), RETURN]),
          has(pages), get(0), has(pages), ADD32, put(pages)) },
      ] : [
        { type: [[I32], [I32]], name: 'alloc', body: body([], get(0), i32(INPUT_ROOM), GT32, when([TRAP]), i32(INPUT)) },
        { type: [[I32, I32], [I64]], name: 'call', body: body([],
          get(0), i32(INPUT), NE32, get(1), i32(INPUT_ROOM), GT32, OR, when([TRAP]),
          i64(ANSWER), i64(32), SHL64, get(0), get(1), i32(ANSWER), i32(ANSWER_ROOM), call(answers), WIDE, OR64) },
      ]),
    ],
    place: own, copy: own + 1, fill: own + 2, entry: own + 3, answers, grow: own + 5, pages,
  };
};

// ---- Code

/** The instructions of a body, each as `to` has it. What `../model/src/Encoder.antt` can write is known here, and nothing else. */
const rewritten = (bytes, r, to) => {
  const out = [], add = (...all) => { for (const b of all) out.push(b); };
  while (!r.done) {
    const at = r.at, op = r.byte();
    if (op >= 0x28 && op <= 0x3e) {
      const align = r.number();
      need(align < 4, 'an alignment is no such thing');
      const offset = r.number() + to.base;
      need(offset < 2 ** 32, 'an offset is too large');
      add(op, align, ...leb(offset));
    } else if (op === 0x3f || op === 0x40) { need(r.byte() === 0, 'it has another memory'); add(...(op === 0x3f ? to.size() : to.grow())); }
    else if (op === 0xfc) {
      const kind = r.number();
      if (kind === 10) { need(r.byte() === 0 && r.byte() === 0, 'it has another memory'); add(...to.copy); }
      else if (kind === 11) { need(r.byte() === 0, 'it has another memory'); add(...to.fill); }
      else { need(kind < 8, `it has the instruction 0xfc ${kind}`); add(op, kind); }
    } else if (op >= 0x02 && op <= 0x04) { const type = Number(r.signed(5)); add(op, ...signed(type < 0 ? type : to.type(type))); }
    else if (op === 0x10) add(op, ...leb(to.call(r.number())));
    else if (op === 0x11) { const type = to.type(r.number()); need(r.number() === 0, 'it has another table'); add(...to.entry, op, ...leb(type), 0); }
    else if (op === 0x23 || op === 0x24) add(op, ...leb(to.global(r.number())));
    else {
      if (op === 0x0c || op === 0x0d || (op >= 0x20 && op <= 0x22)) r.number();
      else if (op === 0x0e) for (let n = r.number() + 1; n > 0; n--) r.number();
      else if (op === 0x41) r.signed(5);
      else if (op === 0x42) r.signed(10);
      else if (op === 0x43) r.take(4);
      else if (op === 0x44) r.take(8);
      else need(op <= 0x01 || op === 0x05 || op === 0x0b || op === 0x0f || op === 0x1a || op === 0x1b || (op >= 0x45 && op <= 0xc4), `it has the instruction 0x${op.toString(16)}`);
      for (let k = at; k < r.at; k++) out.push(bytes[k]);
    }
  }
  return out;
};

// ---- Modules

/** What both kinds of module have, each section as a list. `known`: the sections there may be, and `all`: whether each has to be there. */
const read = (file, known, all) => {
  const bytes = new Uint8Array(file), r = reader(bytes);
  need(Buffer.from(r.take(Math.min(8, bytes.length))).equals(Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0])), 'it is no WebAssembly module');
  const sections = {};
  for (let last = 0; !r.done;) {
    const id = r.byte(), part = r.part(r.number());
    if (id === 0 && !all) continue;
    need(known.includes(id) && id > last, `it has section ${id} where that can't be`);
    sections[last = id] = part;
  }
  need(!all || Object.keys(sections).length === known.length, 'it lacks a section');
  const each = (id, one) => {
    const s = sections[id];
    if (!s) return [];
    const items = Array.from({ length: s.number() }, () => one(s));
    need(s.done, `section ${id} goes on`);
    return items;
  };
  const values = (s) => [...s.take(s.number())];
  const constant = (s) => { need(s.byte() === 0x41, 'a place is no constant'); const n = Number(BigInt.asUintN(32, s.signed(5))); need(s.byte() === 0x0b, 'a place is no constant'); return n; };
  const types = each(1, (s) => { need(s.byte() === 0x60, 'it has a type of another kind'); return [values(s), values(s)]; });
  return {
    bytes, sections, each, constant, types,
    own: () => each(3, (s) => { const n = s.number(); need(n < types.length, 'a function has no type'); return n; }),
    globals: () => each(6, (s) => {
      const at = s.at;
      s.byte(); s.byte();
      const op = s.byte();
      if (op === 0x43) s.take(4); else if (op === 0x44) s.take(8); else { need(op === 0x41 || op === 0x42, 'a global begins with no constant'); s.signed(op === 0x41 ? 5 : 10); }
      need(s.byte() === 0x0b, 'a global begins with no constant');
      return [...bytes.subarray(at, s.at)];
    }),
    /** The entries of its table, from `before` on, with their functions as `number` has them. */
    elements: (entries, before, number) => each(9, (s) => {
      need(s.byte() === 0, 'it has another table');
      const at = constant(s), all = Array.from({ length: s.number() }, () => s.number());
      need(at + all.length <= entries, 'its table is too small');
      return [0, ...i32(at + before), 0x0b, ...vector(all.map((x) => leb(number(x))))];
    }),
    code: (count, to) => {
      const all = each(10, (s) => {
        const f = s.part(s.number()), from = f.at;
        for (let n = f.number(); n > 0; n--) { f.number(); f.byte(); }
        const code = [...bytes.subarray(from, f.at)];
        for (const b of rewritten(bytes, f, to)) code.push(b);
        return [...leb(code.length), ...code];
      });
      need(all.length === count, 'a function has no code');
      return all;
    },
    data: (pages, base) => each(11, (s) => {
      need(s.byte() === 0, 'it has another memory');
      const at = constant(s), contents = s.take(s.number());
      need(at + contents.length <= pages * PAGE, 'its data lie outside its memory');
      return [0, ...i32(at + base), 0x0b, ...leb(contents.length), ...contents];
    }),
  };
};
const below = (n, what) => (x) => { need(x < n, `it names a ${what} that it doesn't have`); return x; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A shell: a contract of any compiler's, but for its one import. */
const shellOf = (file) => {
  const it = read(file, [1, 2, 3, 4, 5, 6, 7, 9, 10, 11], false), { sections, types } = it;
  const [asked, ...more] = it.each(2, (s) => { const name = [nameIn(s), nameIn(s)]; need(s.byte() === 0, 'the shell asks for something else'); return [...name, types[s.number()]]; });
  need(!more.length && same(asked, ['proved', 'answer', [Array(4).fill(I32), [I32]]]), 'the shell has to ask for `proved` `answer(i32, i32, i32, i32) -> i32`, and for nothing else');
  const limits = (id, kind) => it.each(id, (s) => { if (kind) need(s.byte() === kind, 'the shell has another table'); const flag = s.byte(); need(flag < 2, 'the shell has another memory'); const least = s.number(); if (flag) s.number(); return least; });
  const tables = limits(4, 0x70), memories = limits(5);
  need(tables.length < 2 && memories.length === 1, 'the shell has to have one memory, and one table at most');
  const exports = new Map(it.each(7, (s) => [nameIn(s), [s.byte(), s.number()]]));
  const own = it.own(), named = (name, type) => { const [kind, x] = exports.get(name) ?? []; need(kind === 0 && x > 0 && same(types[own[x - 1]], type), `the shell has no \`${name}\``); return x; };
  need(sections[7] && exports.has('memory'), 'the shell shows no memory');
  return { ...it, own, pages: memories[0], entries: tables[0] ?? 0, alloc: named('alloc', [[I32], [I32]]), call: named('call', [[I32, I32], [I64]]) };
};
const nameIn = (s) => Buffer.from(s.take(s.number())).toString('latin1');

const HOST_TYPES = [[[], []], [[], []], [Array(7).fill(I64), [I64]], [[I64], [I64]], [[I64, I64], [I64]], [[I64, I64, I64], [I64]]];
const type = ([parameters, results]) => [0x60, ...vector(parameters), ...vector(results)];

/** The contract that a program and what stands around it make together. */
export const link = (program, around) => {
  const it = read(program, [1, 2, 3, 4, 6, 7, 9, 10, 11], true), { sections, types } = it, shell = around && shellOf(around);
  need(same(types.slice(0, 6), HOST_TYPES), 'its host is another one');
  const imports = sections[2];
  need(imports.number() === 7, 'it asks its host for something else');
  for (const name of ['0', '1', '2', '3', '4', '5', 'm']) {
    need(nameIn(imports) === 'host' && nameIn(imports) === name, 'it asks its host for something else');
    if (name !== 'm') need(imports.byte() === 0 && imports.number() === +name, 'its host is another one');
  }
  need(imports.byte() === 2 && imports.byte() === 1, 'it has another memory');
  const pages = imports.number();
  imports.number();
  need(imports.done, 'it asks its host for something else');
  const hidden = shell ? shell.pages + SHELL_ROOM : BARE_PAGES, base = hidden * PAGE;
  need(hidden + pages <= DEVICE_PAGES, `it begins with ${pages} pages, and here it may have ${DEVICE_PAGES - hidden}`);

  const own = it.own(), functions = 6 + own.length;
  need(own.length > 0 && same(types[own.at(-1)], [[], []]), 'it has nothing to begin with');
  const table = sections[4];
  need(table.byte() === 1 && table.byte() === 0x70 && table.byte() === 0, 'it has another table');
  const entries = table.number(), before = shell?.entries ?? 0;
  need(table.done, 'it has another table');
  const globals = it.globals(), mine = host({ own: functions, mine: globals.length, entry: functions - 1, hidden, before, entries, shell });
  const code = it.code(own.length, {
    base, copy: call(mine.copy), fill: call(mine.fill), entry: call(mine.entry), size: () => [...SIZE, ...i32(hidden), ...SUB32],
    grow: () => need(false, 'it takes memory by itself'), call: below(functions, 'function'), global: below(globals.length, 'global'), type: below(types.length, 'type'),
  });

  // The shell comes after all that: its functions from `first` on, but for its import
  const first = functions + mine.own.length, ownTypes = types.length + mine.own.length, ownGlobals = globals.length + mine.globals.length;
  const theirs = { types: [], own: [], globals: [], elements: [], code: [], data: [] };
  let shown = mine.own.flatMap((f, k) => (f.name ? [[f.name, functions + k]] : []));
  if (shell) {
    const number = (x) => (below(shell.own.length + 1, 'function')(x) ? first + x - 1 : mine.answers), kept = shell.globals();
    const type = (x) => ownTypes + below(shell.types.length, 'type')(x);
    Object.assign(theirs, {
      types: shell.types, own: shell.own.map((x) => ownTypes + x), globals: kept, elements: shell.elements(before, 0, number), data: shell.data(shell.pages, 0),
      code: shell.code(shell.own.length, {
        base: 0, copy: COPY, fill: FILL, entry: [], size: () => [0x23, ...leb(mine.pages)], grow: () => call(mine.grow), call: number, global: (x) => ownGlobals + below(kept.length, 'global')(x), type,
      }),
    });
    shown = [['alloc', number(shell.alloc)], ['call', number(shell.call)]];
  }

  const section = (id, items) => { const all = vector(items); return Buffer.from([id, ...leb(all.length), ...all]); };
  return new Uint8Array(Buffer.concat([
    Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]),
    section(1, [...types, ...mine.own.map((f) => f.type), ...theirs.types].map(type)),
    section(3, [...mine.imports.map((_, k) => k), ...own, ...mine.own.map((_, k) => types.length + k), ...theirs.own].map(leb)),
    section(4, [[0x70, 0, ...leb(before + entries)]]),
    section(5, [[1, ...leb(hidden + pages), ...leb(DEVICE_PAGES)]]),
    section(6, [...globals, ...mine.globals, ...theirs.globals]),
    section(7, [[...text('memory'), 2, 0], ...shown.map(([name, x]) => [...text(name), 0, ...leb(x)])]),
    section(9, [...theirs.elements, ...it.elements(entries, before, below(functions, 'function'))]),
    section(10, [...mine.imports, ...code, ...mine.own.map((f) => f.body), ...theirs.code]),
    section(11, [...theirs.data, ...it.data(pages, base)]),
  ]));
};

if (process.argv[1]?.endsWith('link.mjs')) {
  const [from, to, around] = process.argv.slice(2);
  try {
    const linked = link(readFileSync(from), around && readFileSync(around));
    writeFileSync(to, linked);
    console.log(`${to}: ${linked.length} bytes`);
  } catch (error) {
    if (!(error instanceof NotLinked)) throw error;
    console.error(`NOT LINKED: ${error.message}`);
    process.exitCode = 1;
  }
}
