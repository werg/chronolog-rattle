// Runs the WebAssembly build of antt under Node's own WASI, with a host folder as its current
// directory. Usage: node run-node.mjs MODULE.wasm HOST_FOLDER ARGUMENT...
// TRACE_WASI=1 logs each system call that fails, and TRACE_WASI=all every call.

import { readFile } from "node:fs/promises";
import { WASI } from "node:wasi";

const [modulePath, hostFolder, ...args] = process.argv.slice(2);
const passed = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith("ANTT_")));
const wasi = new WASI({
  version: "preview1",
  args: ["antt", ...args],
  env: { TERM: "dumb", ...passed },
  preopens: { ".": hostFolder },
  returnOnExit: true,
});

const began = performance.now();
const module = await WebAssembly.compile(await readFile(modulePath));
const compiled = performance.now();

let instance;
const imports = wasi.getImportObject();
if (process.env.TRACE_WASI) {
  const calls = imports.wasi_snapshot_preview1;
  for (const [name, call] of Object.entries(calls)) {
    calls[name] = (...args) => {
      const result = call(...args);
      if ((result !== 0 || process.env.TRACE_WASI === "all") && name !== "proc_exit") {
        // The path of a path_* call: (fd, address, length) for readlink, (fd, flags, address, length) for the others.
        const at = name === "path_readlink" ? 1 : 2;
        const bytes = new Uint8Array(instance.exports.memory.buffer, args[at] >>> 0, args[at + 1]);
        const shown = name.startsWith("path_") ? new TextDecoder().decode(bytes.slice()) : args.join(", ");
        console.error(`[wasi] ${name}(${shown}) = ${result}`);
      }
      return result;
    };
  }
}
instance = await WebAssembly.instantiate(module, imports);
let status;
let stopped = null;
try {
  status = wasi.start(instance);
} catch (thrown) {
  stopped = thrown;
}
const ended = performance.now();

if (stopped) {
  // The engine stopped the module: a trap, or its call stack ran out. antt gave no answer, which
  // is told apart from every answer of antt's by a status that antt never uses.
  console.error(`[run-node] the engine stopped the module: ${stopped.name}: ${stopped.message}`);
  process.exitCode = 70;
} else {
  const megabytes = instance.exports.memory.buffer.byteLength / 2 ** 20;
  console.error(
    `[run-node] exit ${status} | compile ${(compiled - began).toFixed(0)} ms | run ${(ended - compiled).toFixed(0)} ms | linear memory ${megabytes.toFixed(0)} MiB`,
  );
  process.exitCode = status;
}
