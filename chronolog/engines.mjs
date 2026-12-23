// node engines.mjs MODULE.wasm: runs a module that reads nothing in Node, Chromium, Firefox, WebKit and workerd,
// each with wasm/portable/host.mjs, and prints how each run ended. It exits with 1 if two of them differ.
// PLAYWRIGHT is a folder that has playwright-core, and WORKERD the program; an engine that isn't there is an error.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../wasm/portable/host.mjs';

const file = process.argv[2], bytes = readFileSync(file);
const host = readFileSync(new URL('../wasm/portable/host.mjs', import.meta.url));
const ends = [];
const say = (engine, { outcome, stdout }, ms) => {
  const text = `${outcome}${stdout?.length ? `, wrote ${Buffer.from(stdout).toString('hex')}` : ''}`;
  ends.push(text);
  console.log(`${engine}: ${text} (${ms.toFixed(1)} ms)`);
};

{
  const start = performance.now();
  say(`node ${process.versions.node}`, await run(bytes), performance.now() - start);
}

const server = createServer((request, response) => {
  const [type, body] = { '/host.mjs': ['text/javascript', host], '/program.wasm': ['application/wasm', bytes] }[request.url]
    ?? ['text/html', '<!doctype html><title>engines</title>'];
  response.setHeader('content-type', type);
  response.end(body);
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const { chromium, firefox, webkit } = createRequire(`${process.env.PLAYWRIGHT ?? process.cwd()}/`)('playwright-core');
for (const [name, type] of Object.entries({ chromium, firefox, webkit })) {
  const browser = await type.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const [end, ms] = await page.evaluate(async () => {
    const { run } = await import('/host.mjs');
    const program = await (await fetch('/program.wasm')).arrayBuffer();
    const start = performance.now();
    const { outcome, stdout } = await run(program);
    return [{ outcome, stdout: [...stdout] }, performance.now() - start];
  });
  say(`${name} ${browser.version()}`, end, ms);
  await browser.close();
}
server.close();

const folder = mkdtempSync(join(tmpdir(), 'engines-'));
try {
  copyFileSync(file, join(folder, 'program.wasm'));
  writeFileSync(join(folder, 'host.mjs'), host);
  writeFileSync(join(folder, 'worker.mjs'), `import { run } from './host.mjs';
import program from './program.wasm';
export default { async fetch() {
  const { outcome, stdout } = await run(program);
  return Response.json({ outcome, stdout: [...stdout] });
} };`);
  writeFileSync(join(folder, 'config.capnp'), `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [(name = "main", worker = (modules = [
    (name = "worker.mjs", esModule = embed "worker.mjs"),
    (name = "host.mjs", esModule = embed "host.mjs"),
    (name = "program.wasm", wasm = embed "program.wasm")], compatibilityDate = "2025-06-01"))],
  sockets = [(name = "http", address = "127.0.0.1:0", http = (), service = "main")]);`);
  const worker = spawn(process.env.WORKERD ?? 'workerd', ['serve', '--control-fd=3', 'config.capnp'],
    { cwd: folder, stdio: ['ignore', 'inherit', 'inherit', 'pipe'] });
  try {
    const port = await new Promise((ready, failed) => {
      worker.on('error', failed);
      worker.on('exit', (code) => failed(new Error(`workerd ended with ${code}`)));
      let said = '';
      worker.stdio[3].on('data', (text) => {
        const found = /"port":\s*(\d+)/.exec(said += text);
        if (found) ready(+found[1]);
      });
    });
    const start = performance.now();
    const end = await (await fetch(`http://127.0.0.1:${port}/`)).json();
    say('workerd', end, performance.now() - start);
  } finally { worker.kill(); }
} finally { rmSync(folder, { recursive: true }); }

if (new Set(ends).size !== 1) { console.error('error: the engines differ'); process.exitCode = 1; }
