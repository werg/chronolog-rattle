// node parts.mjs MODULE.wasm TERM MOST: writes the proof that TERM, an `Option Module` of the backend, gives this file, for antt/tools/equation.py: the parts of
// `Wasm.Parts`, each group of functions of at most MOST bytes (or one function), and what stands before and behind them. `Kept.file` is the file.
// Nothing here has to be right for the proof to be: the kernel computes the module, and compares.
// It also writes the proof that the module has the memory and the stack that it needs (`Wasm.Room`), or says why it doesn't, and ends with status 1.
import { readFileSync } from 'node:fs';
import { fileTerm } from '../answers/statement.mjs';

const [from, found, most] = process.argv.slice(2), bytes = readFileSync(from);
let at = 8;
const number = () => {
  let n = 0;
  for (let shift = 1; ; shift *= 128) {
    const byte = bytes[at++];
    n += (byte % 128) * shift;
    if (byte < 128) return n;
  }
};
const vector = (one) => Array.from({ length: number() }, one);
const sections = {};
while (at < bytes.length) {
  const id = bytes[at++], size = number();
  sections[id] = at;
  at += size;
}

const LIST = '"std.List.Defs.List" {0}', TYPE = '"Wasm.Syntax.FunctionType"', PART = '"Wasm.Parts.Part"', FUNCTION = '"Wasm.Syntax.Function"';
const list = (items) => items.reduceRight((rest, it) => `"std.List.Defs.◌∷◌" (${it}) ${rest === '"std.List.Defs.[]"' ? rest : `(${rest})`}`, '"std.List.Defs.[]"');
const VALUES = { 0x7f: '"Wasm.Syntax.int" "Wasm.Syntax.i32"', 0x7e: '"Wasm.Syntax.int" "Wasm.Syntax.i64"', 0x7d: '"Wasm.Syntax.float" "Wasm.Syntax.f32"', 0x7c: '"Wasm.Syntax.float" "Wasm.Syntax.f64"' };
const values = () => list(vector(() => VALUES[bytes[at++]]));

// Section 1 has the imports' types, the functions' own, and then every type that a function names, in the order in which they stand.
at = sections[1];
const types = vector(() => (at++, `record {parameters = ${values()}; results = ${values()}}`));
at = sections[3];
const own = vector(number);

// What this code has: how many types it names, one for each block, loop, `if` and call through the table; which functions it calls; its constants.
const read = (end) => {
  const its = { count: 0, calls: [], constants: [], table: false, grows: false };
  while (at < end) {
    const op = bytes[at++];
    if (op >= 0x02 && op <= 0x04) (its.count++, number());
    else if (op === 0x11) (its.count++, (its.table = true), number(), number());
    else if (op === 0x10) its.calls.push(number());
    else if (op === 0x0c || op === 0x0d || (op >= 0x20 && op <= 0x24)) number();
    else if (op === 0x0e) (vector(number), number());
    else if (op >= 0x28 && op <= 0x3e) (number(), number());
    else if (op === 0x3f || op === 0x40) (at++, (its.grows ||= op === 0x40));
    else if (op === 0x41 || op === 0x42) its.constants.push(number());
    else if (op === 0x43) at += 4;
    else if (op === 0x44) at += 8;
    else if (op === 0xfc) at += { 0x0a: 2, 0x0b: 1 }[number()] ?? 0;
  }
  return its;
};
at = sections[10];
let named = types.length;
let bodies;
const parts = vector(() => {
  const begin = at;
  bodies ??= at;
  const size = number(), end = at + size;
  const locals = vector(() => [number(), at++][0]).reduce((a, b) => a + b, 0), code = at, its = read(end);
  return { bytes: bytes.subarray(begin, (at = end)), code: bytes.subarray(code, end), locals, ...its };
});
named -= parts.reduce((all, it) => all + it.count, 0);

const behind = at, groups = [];

// ---- Whether it has the memory and the stack that it needs, as `Wasm.Room` has it

at = sections[2];
const imported = vector(() => {
  const name = () => {
    const size = number();
    at += size;
  };
  name(), name();
  const kind = bytes[at++];
  if (kind === 0) return number(), { function: true };
  const limited = bytes[at++], least = number();
  if (limited) number();
  return { pages: least };
});
const hosts = imported.filter((it) => it.function).length, pages = imported.find((it) => it.pages !== undefined).pages;
const KIB = 1024, STACK_END = 65536, PER_CALL = 1024, MOST_PAGES = 1024;
const problems = new Set(), heights = [], open = new Set(), OVERFLOW = 0, PANIC = 1, SYSTEM = 2;
// (local.get 0, i64.const, i64.lt_u, if, call 0, unreachable, else, end)
const begins = Buffer.from([0x20, 0, 0x42]), stops = Buffer.from([0x54, 0x04, 0x40, 0x10, 0, 0, 0x05, 0x0b]);
const HEAP = 'It asks for memory while it runs. Nothing shows that there is enough, and if not it dies. So nothing that lies on the heap is allowed:\n' +
  '  no `Vec`, `Box`, `String` or the like. Use arrays of a fixed size.';
const height = (k) => {
  if (heights[k] !== undefined) return heights[k];
  if (open.has(k)) return problems.add('A function calls itself, directly or through others. Each call takes some of the stack, and nothing shows how many there will be. Use a loop.'), 0;
  open.add(k);
  const { code, calls, constants, locals, table, grows } = parts[k];
  let guard = 3;
  while (code[guard] >= 128) guard++;
  const tested = begins.equals(code.subarray(0, 3)) && stops.equals(code.subarray(guard + 1, guard + 1 + stops.length));
  const own = PER_CALL + (tested ? Math.max(constants[0] - STACK_END, 0) : 0) + 8 * locals;
  if (table) problems.add('It calls a function that is only known while it runs (a `fn` value or a `dyn`). Nothing shows how much stack that takes.');
  const others = calls.slice(tested ? 1 : 0);
  if (grows || others.some((it) => it > SYSTEM && it < hosts)) problems.add(HEAP);
  if (others.includes(PANIC)) problems.add('It can still break off with an error, as far as its module shows.');
  if (others.includes(OVERFLOW)) problems.add('It has something that this compiler can\'t turn into WebAssembly, and would break off there.');
  const highest = Math.max(0, ...others.filter((it) => it >= hosts).map((it) => height(it - hosts)));
  open.delete(k);
  return (heights[k] = own + highest);
};
parts.forEach((_, k) => height(k));
const stack = parts.at(-1).constants[1] - STACK_END, taken = heights.at(-1);
if (!problems.size && taken > stack) {
  problems.add(`Its functions take up to ${Math.ceil(taken / KIB)} KiB of stack, one within the other, and there are ${Math.floor(stack / KIB)}. Use smaller arrays, or fewer functions within each other.`);
}
if (pages > MOST_PAGES) problems.add(`It begins with ${pages / 16} MiB of memory, and may have ${MOST_PAGES / 16}. Use smaller arrays.`);
if (problems.size) {
  console.error(['This program could run out of memory or stack, and then it would give no answer:', ...(problems.has(HEAP) ? [HEAP] : problems)].join('\n- '));
  process.exit(1);
}

let size = Infinity;
parts.forEach((part, k) => {
  size += part.bytes.length;
  if (size > Number(most)) (groups.push([]), (size = part.bytes.length));
  const its = types.slice(named, (named += part.count));
  groups.at(-1).push(`record {type = ${types[own[k]]}; names = ${list(its)}; bytes = "Wasm.File.bytes_in" "Kept.code.${k}"}`);
});

const say = (...lines) => console.log(lines.join('\n'));
const define = (name, type, body) => say(`"${name}" : ${type}`, `"${name}" = ${body}`);
const equation = (name, type, left, right) => say(`equation ${name}`, type, left, right);
const PARTS = `${LIST} ${PART}`, YES = '"std.Bool.true"', pair = (a, b) => `record {0 = ${a}; 1 = ${b}}`;
define('Kept.found', '"std.Option.Option" {0} "Wasm.Syntax.Module"', found);
define('Kept.module', '"Wasm.Syntax.Module"', '"Told.Kept.module_in" "Kept.found"');
const file = (name, bytes) => define(name, '"Wasm.File.File"', fileTerm(bytes));
parts.forEach((part, k) => file(`Kept.code.${k}`, part.bytes));
file('Kept.front', bytes.subarray(0, bodies));
file('Kept.back', bytes.subarray(behind));
define('Kept.codes', `${LIST} "Wasm.File.File"`, list(parts.map((_, k) => `"Kept.code.${k}"`)));
groups.forEach((group, k) => define(`Kept.parts.${k}`, PARTS, list(group)));
define('Kept.groups', `${LIST} (${PARTS})`, list(groups.map((_, k) => `"Kept.parts.${k}"`)));
define('Kept.types', `${LIST} ${TYPE}`, `"Wasm.Parts.all_types" "Kept.module" ("Wasm.Parts.flat" "Kept.groups")`);
define('Kept.from.0', `${LIST} ${FUNCTION}`, '"Kept.module".functions');
groups.forEach((_, k) => {
  const count = `("native.List.length" {0} ${PART} "Kept.parts.${k}")`;
  define(`Kept.group.${k}`, `${LIST} ${FUNCTION}`, `"native.List.take" {0} ${FUNCTION} ${count} "Kept.from.${k}"`);
  equation(`Kept.part.${k}`, PARTS, `"Wasm.Parts.parted" "Kept.types" "Kept.group.${k}"`, `"Kept.parts.${k}"`);
  equation(`Kept.fits.${k}`, '"std.Bool.Bool"', `"Wasm.Valid.functions_fit" "Kept.module" "Kept.group.${k}"`, YES);
  define(`Kept.from.${k + 1}`, `${LIST} ${FUNCTION}`, `"native.List.drop" {0} ${FUNCTION} ${count} "Kept.from.${k}"`);
});
equation('Kept.no_more', `${LIST} ${FUNCTION}`, `"Kept.from.${groups.length}"`, '"std.List.Defs.[]"');
const PS = '("Wasm.Parts.flat" "Kept.groups")', ALL = '("Wasm.Parts.one_file" "Kept.codes")', BYTES = `${LIST} "Prim.Native.Nat.ℕ"`;
equation('Kept.begins', `{0 : "std.Bool.Bool"; 1 : ${BYTES}}`, `"Told.Kept.begins" "Kept.found" ${PS} ("Wasm.File.size_of" ${ALL})`,
  pair(YES, '"Wasm.File.bytes_in" "Kept.front"'));
equation('Kept.ends', BYTES, '"Wasm.Encoder.after_bodies" "Kept.module"', '"Wasm.File.bytes_in" "Kept.back"');
const append = (a, b) => `"std.List.Defs.◌++◌" {0} {0 : "Prim.Native.Nat.ℕ"; 1 : "Prim.Native.Nat.ℕ"} ${a} ${b}`;
equation('Kept.whole', '{0 : "Prim.Native.Nat.ℕ"; 1 : "Prim.Native.Nat.ℕ"}', `"Wasm.File.joined" (${append('"Kept.front"', `(${append(ALL, '"Kept.back"')})`)})`,
  '"Wasm.File.joined" "Kept.file"');
define('Kept.coded', `"Wasm.Parts.Coded" ${PS} "Kept.codes"`,
  parts.reduceRight((rest, _, k) => pair(`"std.Path.refl" {0} (${BYTES}) ("Wasm.File.bytes_in" "Kept.code.${k}")`, rest), 'record {}'));
define('Kept.parted', '"Wasm.Parts.Parted" "Kept.types" "Kept.module" "Kept.from.0" "Kept.groups"',
  groups.reduceRight((rest, _, k) => `record {0 = "Kept.part.${k}"; 1 = "Kept.fits.${k}"; 2 = ${rest}}`, '"Kept.no_more"'));
const COUNT = '"Prim.Native.Nat.ℕ"', length = (type, of) => `("native.List.length" {0} ${type} ${of})`;
const counts = groups.map((_, k) => length(PART, `"Kept.parts.${k}"`));
define('Kept.heights', `${LIST} ${COUNT}`, list(heights.map((it) => `\\nat ${it}`)));
define('Kept.hosts', COUNT, length(TYPE, '"Kept.module".imports'));
define('Kept.start.0', COUNT, '\\nat 0');
groups.forEach((_, k) => {
  equation(`Kept.room.${k}`, '"std.Bool.Bool"', `"Wasm.Room.functions_have_room" "Kept.heights" "Kept.hosts" "Kept.start.${k}" "Kept.group.${k}"`, YES);
  define(`Kept.start.${k + 1}`, COUNT, `"Prim.Native.Nat.◌+◌" "Kept.start.${k}" ${length(FUNCTION, `"Kept.group.${k}"`)}`);
});
define('Kept.rooms', `"Wasm.Room.InGroups" "Kept.heights" "Kept.hosts" "Kept.start.0" "Kept.from.0" (${list(counts)})`,
  groups.reduceRight((rest, _, k) => `record {0 = "Kept.room.${k}"; 1 = ${rest}}`, '"Kept.no_more"'));
equation('Kept.starts', '"std.Bool.Bool"', '"Wasm.Room.starts_with_room" "Kept.heights" "Kept.module"', YES);
define('Kept.room', '"Wasm.Room.HasRoom" "Kept.module"', `record {heights = "Kept.heights"; functions = "Wasm.Room.from_groups" "Kept.heights" "Kept.hosts" "Kept.start.0" ` +
  `"Kept.from.0" (${list(counts)}) "Kept.rooms"; starts = "Kept.starts"}`);
console.error(`its functions take up to ${Math.ceil(taken / KIB)} of ${Math.floor(stack / KIB)} KiB of stack`);
console.error(`${parts.length} functions in ${groups.length} groups`);
