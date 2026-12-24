// node engines.mjs MODULE.wasm [ACTS]: runs a module in Node, Chromium, Firefox, WebKit and workerd, and exits with 1 if two of them differ.
// A module that reads nothing runs once, with wasm/portable/host.mjs. With ACTS it is a program that answers, with host.mjs beside this file: each line of
// ACTS is an input and the answer that it has to get, both in hexadecimal, the second `-` for none.
// PLAYWRIGHT is a folder that has playwright-core, and WORKERD the program; an engine that isn't there is an error.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const file = process.argv[2], bytes = readFileSync(file);
const acts = process.argv[3] && readFileSync(process.argv[3], 'utf8').trim().split('\n').map((line) => line.split(' '));
const host = readFileSync(new URL(acts ? './host.mjs' : '../portable/host.mjs', import.meta.url));

// What each engine does: it has the host's source as a module, the program compiled or as bytes, and the inputs. The answers come back as text.
const work = async (host, program, inputs) => {
  if (!inputs) {
    const { outcome, stdout } = await host.run(program);
    return { text: `${outcome}${stdout.length ? `, wrote ${[...stdout].map((byte) => byte.toString(16).padStart(2, '0')).join('')}` : ''}` };
  }
  const module = program instanceof WebAssembly.Module ? program : new WebAssembly.Module(program);
  const ask = host.asker(module, host.pagesOf(module));
  return { answers: inputs.map((input) => {
    const { answer } = ask(Uint8Array.from(input.match(/../g) ?? [], (byte) => parseInt(byte, 16)));
    return answer ? [...answer].map((byte) => byte.toString(16).padStart(2, '0')).join('') : '-';
  }) };
};
const inputs = acts?.map(([input]) => input);
const ends = [];
const say = (engine, { text, answers }, ms) => {
  if (acts) {
    const wrong = acts.findIndex(([, want], k) => answers[k] !== want);
    const right = acts.filter(([, want], k) => answers[k] === want).length;
    text = `${right} of ${acts.length} answers are right${wrong < 0 ? '' : `; to ${inputs[wrong]} it answered ${answers[wrong]}`}`;
    if (wrong >= 0) process.exitCode = 1;
  }
  ends.push(text);
  console.log(`${engine}: ${text} (${ms.toFixed(1)} ms)`);
};

{
  const start = performance.now();
  say(`node ${process.versions.node}`, await work(await import(`data:text/javascript;base64,${host.toString('base64')}`), bytes, inputs), performance.now() - start);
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
  const [end, ms] = await page.evaluate(async ([work, inputs]) => {
    const host = await import('/host.mjs');
    const program = await (await fetch('/program.wasm')).arrayBuffer();
    const start = performance.now();
    return [await (0, eval)(`(${work})`)(host, program, inputs), performance.now() - start];
  }, [`${work}`, inputs]);
  say(`${name} ${browser.version()}`, end, ms);
  await browser.close();
}
server.close();

const folder = mkdtempSync(join(tmpdir(), 'engines-'));
try {
  copyFileSync(file, join(folder, 'program.wasm'));
  writeFileSync(join(folder, 'host.mjs'), host);
  writeFileSync(join(folder, 'worker.mjs'), `import * as host from './host.mjs';
import program from './program.wasm';
const work = ${work};
export default { async fetch(request) { return Response.json(await work(host, program, await request.json())); } };`);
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
    const end = await (await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body: JSON.stringify(inputs ?? null) })).json();
    say('workerd', end, performance.now() - start);
  } finally { worker.kill(); }
} finally { rmSync(folder, { recursive: true }); }

if (new Set(ends).size !== 1) { console.error('error: the engines differ'); process.exitCode = 1; }
