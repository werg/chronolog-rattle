// Packs the proof sources that the page offers into one JSON file: { "path": "text" }.
// Usage: node bundle.mjs FILES_ROOT OUTPUT.json FOLDER...

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [root, output, ...folders] = process.argv.slice(2);
const packed = {};

async function pack(folder) {
  const entries = await readdir(join(root, folder), { withFileTypes: true });
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) await pack(path);
    else packed[path] = new TextDecoder("utf-8", { fatal: true }).decode(await readFile(join(root, path)));
  }
}

for (const folder of folders) await pack(folder);
await writeFile(output, JSON.stringify(packed));
console.log(`${Object.keys(packed).length} files, ${(JSON.stringify(packed).length / 1e6).toFixed(2)} MB`);
