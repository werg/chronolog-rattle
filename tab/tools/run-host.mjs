// Runs the WebAssembly build of antt in Node over the page's own WASI host (web/wasi.js) and the
// files that the page packs, to test both outside a browser.
// Usage: node run-host.mjs MODULE.wasm FILES.json [--set PATH=LOCAL_FILE]... ARGUMENT...

import { readFile } from "node:fs/promises";
import { Files, run } from "../web/wasi.js";

const [modulePath, packedPath, ...rest] = process.argv.slice(2);
const packed = JSON.parse(await readFile(packedPath, "utf8"));
while (rest[0] === "--set") {
  const [path, local] = rest[1].split("=");
  packed[path] = await readFile(local, "utf8");
  rest.splice(0, 2);
}
const passed = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith("ANTT_")));
const module = await WebAssembly.compile(await readFile(modulePath));
const began = performance.now();
const result = run(module, { args: ["antt", ...rest], env: { TERM: "dumb", ...passed }, files: new Files(packed) });
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
console.error(`[run-host] exit ${result.code} | run ${(performance.now() - began).toFixed(0)} ms | linear memory ${(result.memoryBytes / 2 ** 20).toFixed(0)} MiB`);
process.exitCode = result.code;
