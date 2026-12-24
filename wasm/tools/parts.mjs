// node parts.mjs MODULE.wasm TERM MOST: writes the proof that TERM, an `Option Module` of the backend, gives this file, for antt/tools/equation.py: the parts of
// `Wasm.Parts`, each group of functions of at most MOST bytes (or one function), and what stands before and behind them. `Kept.file` is the file.
// Nothing here has to be right for the proof to be: the kernel computes the module, and compares.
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

// How many types this code names: one for each block, loop, `if` and call through the table.
const names = (end) => {
  let count = 0;
  while (at < end) {
    const op = bytes[at++];
    if (op >= 0x02 && op <= 0x04) (count++, number());
    else if (op === 0x11) (count++, number(), number());
    else if (op === 0x0c || op === 0x0d || op === 0x10 || (op >= 0x20 && op <= 0x24)) number();
    else if (op === 0x0e) (vector(number), number());
    else if (op >= 0x28 && op <= 0x3e) (number(), number());
    else if (op === 0x3f || op === 0x40) at++;
    else if (op === 0x41 || op === 0x42) number();
    else if (op === 0x43) at += 4;
    else if (op === 0x44) at += 8;
    else if (op === 0xfc) at += { 0x0a: 2, 0x0b: 1 }[number()] ?? 0;
  }
  return count;
};
at = sections[10];
let named = types.length;
let bodies;
const parts = vector(() => {
  const begin = at;
  bodies ??= at;
  const size = number(), end = at + size;
  vector(() => (number(), at++)); // the locals
  const count = names(end);
  return { bytes: bytes.subarray(begin, (at = end)), count };
});
named -= parts.reduce((all, it) => all + it.count, 0);

const behind = at, groups = [];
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
console.error(`${parts.length} functions in ${groups.length} groups`);
