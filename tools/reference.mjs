// Records what the native antt says of each file that verify.html checks in a browser: its exit
// status and both streams. It writes two files: OUTPUT.json (the core fixtures, each checked
// alone, and the library's modules) and OUTPUT-surface.json (the surface-language fixtures,
// with the sources they are checked among).
// Usage: node reference.mjs NATIVE_ANTT FILES_ROOT OUTPUT.json

import { execFile } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const [native, root, output] = process.argv.slice(2).map((path) => resolve(path));

async function filesUnder(folder, { deep, every = false }) {
  const found = [];
  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) found.push(...(deep ? await filesUnder(path, { deep, every }) : []));
    else if (every || entry.name.endsWith(".antt")) found.push(path);
  }
  return found.sort();
}

const check = (file) =>
  new Promise((done) => {
    const options = { cwd: root, maxBuffer: 64 << 20, timeout: 300_000 };
    execFile(native, ["check", "--no-cache", "-j", "1", file], options, (error, stdout, stderr) =>
      done({ file, code: error ? (error.code ?? -1) : 0, stdout, stderr }),
    );
  });

async function all(files, among) {
  const cases = [];
  let next = 0;
  const worker = async () => {
    while (next < files.length) cases.push({ ...(await check(files[next++])), among });
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return cases.sort((a, b) => (a.file < b.file ? -1 : 1));
}

const texts = async (files) => Object.fromEntries(await Promise.all(files.map(async (file) => [file, await readFile(join(root, file), "utf8")])));
const tally = (list) => `${list.length} (${list.filter((it) => it.code === 0).length} exit 0, ${list.filter((it) => it.code === 1).length} exit 1, ${list.filter((it) => it.code !== 0 && it.code !== 1).length} other)`;

// `among` says which files a case is checked among: "alone" (a core fixture imports nothing),
// "library" (the files that the page packs) or "surface" (those, and every surface fixture).
const core = [...(await filesUnder("fixtures/accept", { deep: true })), ...(await filesUnder("fixtures/reject", { deep: true }))];
// The library's own modules, and those of its real numbers, which one of the page's examples opens.
const library = [...(await filesUnder("lib/src", { deep: false })), ...(await filesUnder("lib/reals/src", { deep: true }))];
const first = [...(await all(core, "alone")), ...(await all(library, "library"))];
await writeFile(output, JSON.stringify({ cases: first, sources: await texts(core) }));
console.log(`core ${tally(first.filter((it) => it.among === "alone"))}; library ${tally(first.filter((it) => it.among === "library"))}`);

const surface = await all(await filesUnder("fixtures/surface", { deep: true }), "surface");
const among = await texts(await filesUnder("fixtures/surface", { deep: true, every: true }));
await writeFile(output.replace(/\.json$/, "-surface.json"), JSON.stringify({ cases: surface, sources: among }));
console.log(`surface ${tally(surface)}`);
