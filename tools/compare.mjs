// Runs the native antt and its WebAssembly build on the same proof files and compares what they
// say: exit status, standard output and standard error. Also holds each verdict against the
// `-- expect:` header that upstream's fixtures carry.
// Usage: node compare.mjs NATIVE_ANTT MODULE.wasm FILES_ROOT REPORT.json FOLDER...

import { execFile } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [native, module, root, report] = process.argv.slice(2, 6).map((path) => resolve(path));
const folders = process.argv.slice(6);
const runner = join(dirname(fileURLToPath(import.meta.url)), "run-node.mjs");
const PARALLEL = 6;
const TIMEOUT = 180_000;

async function filesUnder(folder) {
  const found = [];
  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await filesUnder(path)));
    else if (entry.name.endsWith(".antt")) found.push(path);
  }
  return found.sort();
}

function run(command, args, env) {
  return new Promise((resolve) => {
    const options = { cwd: root, env: { ...process.env, ...env }, timeout: TIMEOUT, maxBuffer: 64 << 20 };
    execFile(command, args, options, (error, stdout, stderr) => {
      const code = error ? (error.killed ? "timeout" : (error.code ?? `signal ${error.signal}`)) : 0;
      resolve({ code, stdout, stderr });
    });
  });
}

// What antt wrote: the runner's own last line is taken out.
const told = (text) =>
  text
    .split("\n")
    .filter((line) => !line.startsWith("[run-node]"))
    .join("\n");

function expected(header) {
  const reject = /^-- expect: reject(?: \[(\w+)\])?/.exec(header);
  if (reject) return { verdict: "reject", kind: reject[1] ?? null };
  if (/^-- expect: accept/.test(header)) return { verdict: "accept", kind: null };
  return null;
}

function meets(expectation, { code, stdout, stderr }) {
  if (!expectation) return null;
  if (expectation.verdict === "accept") return code === 0;
  const kind = expectation.kind ? (stdout + stderr).includes(`rejected [${expectation.kind}]`) : true;
  return code === 1 && kind;
}

const files = (await Promise.all(folders.map(filesUnder))).flat();
const rows = [];
let next = 0;
async function worker() {
  while (next < files.length) {
    const file = files[next++];
    const header = (await readFile(join(root, file), "utf8")).split("\n", 1)[0];
    const args = ["check", "--no-cache", "-j", "1", file];
    const [onNative, onWasm] = await Promise.all([
      run(native, args, {}),
      run(process.execPath, ["--no-warnings", runner, module, root, ...args], {}),
    ]);
    const same =
      onNative.code === onWasm.code &&
      told(onNative.stdout) === told(onWasm.stdout) &&
      told(onNative.stderr) === told(onWasm.stderr);
    const expectation = expected(header);
    rows.push({
      file,
      same,
      native: onNative.code,
      wasm: onWasm.code,
      expected: expectation?.verdict ?? null,
      nativeMeets: meets(expectation, onNative),
      wasmMeets: meets(expectation, onWasm),
      ...(same ? {} : { nativeSays: told(onNative.stdout + onNative.stderr).slice(-600), wasmSays: told(onWasm.stdout + onWasm.stderr).slice(-600) }),
    });
    if (rows.length % 200 === 0) console.error(`${rows.length} / ${files.length}`);
  }
}
const began = Date.now();
await Promise.all(Array.from({ length: PARALLEL }, worker));
rows.sort((a, b) => (a.file < b.file ? -1 : 1));

const count = (test) => rows.filter(test).length;
const summary = {
  files: rows.length,
  sameOnBoth: count((r) => r.same),
  differ: count((r) => !r.same),
  withHeader: count((r) => r.expected !== null),
  nativeMeetsHeader: count((r) => r.nativeMeets === true),
  wasmMeetsHeader: count((r) => r.wasmMeets === true),
  wasmAcceptsWhatMustBeRejected: count((r) => r.expected === "reject" && r.wasm === 0),
  // (run-node.mjs ends with status 70 when the engine stopped the module before antt answered)
  wasmGaveNoAnswer: count((r) => r.wasm === 70),
  seconds: Math.round((Date.now() - began) / 1000),
};
await writeFile(report, JSON.stringify({ summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const row of rows.filter((r) => !r.same).slice(0, 12)) {
  console.log(`DIFFERS ${row.file}: native ${row.native}, wasm ${row.wasm}\n  native: ${row.nativeSays.slice(-200).replace(/\n/g, " | ")}\n  wasm:   ${row.wasmSays.slice(-200).replace(/\n/g, " | ")}`);
}
