// Gathers the licenses and notices that go with the site: Rattle's own, those of the projects
// that AnTT ports or follows (antt/third_party), those of the crates that antt depends on, and
// the Rust toolchain's own notice file for the standard library and what it is built from.
// Usage: node licenses.mjs RATTLE_SOURCE OUTPUT_FOLDER

import { execFileSync } from "node:child_process";
import { access, cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [source, output] = process.argv.slice(2);
const isNotice = (name) => /^(LICEN[CS]E|COPYING|COPYRIGHT|NOTICE|UNLICENSE)/i.test(name);
const links = [];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

const keep = async (from, to, label) => {
  await mkdir(join(output, to, ".."), { recursive: true });
  await cp(from, join(output, to));
  links.push([to, label]);
};

await keep(join(source, "LICENSE"), "rattle/LICENSE.txt", "Rattle and AnTT: Apache License 2.0");
await keep(join(source, "NOTICE"), "rattle/NOTICE.txt", "Rattle: notice");
await keep(join(source, "antt/NOTICE.md"), "rattle/antt-NOTICE.md", "AnTT: third-party notices (which file follows which project)");

const thirdParty = join(source, "antt/third_party");
for (const project of (await readdir(thirdParty)).sort()) {
  for (const name of (await readdir(join(thirdParty, project))).filter(isNotice).sort()) {
    await keep(join(thirdParty, project, name), `third_party/${project}/${name}.txt`, `${project}: ${name}`);
  }
}

// The crates that the module links: what antt-web depends on, for the WebAssembly target.
const metadata = JSON.parse(
  execFileSync("cargo", ["metadata", "--format-version", "1", "--filter-platform", "wasm32-wasip1"], {
    cwd: join(source, "antt"),
    maxBuffer: 256 << 20,
  }),
);
const packages = new Map(metadata.packages.map((it) => [it.id, it]));
const nodes = new Map(metadata.resolve.nodes.map((it) => [it.id, it]));
const root = metadata.packages.find((it) => it.name === "antt-web").id;
const reached = new Set([root]);
for (const id of reached) for (const dependency of nodes.get(id).dependencies) reached.add(dependency);

const crates = [...reached].map((id) => packages.get(id)).filter((it) => it.source !== null);
crates.sort((a, b) => (a.name < b.name ? -1 : 1));
for (const crate of crates) {
  const folder = join(crate.manifest_path, "..");
  for (const name of (await readdir(folder)).filter(isNotice).sort()) {
    await keep(join(folder, name), `crates/${crate.name}-${crate.version}/${name}.txt`, `${crate.name} ${crate.version} (${crate.license}): ${name}`);
  }
}

// The standard library and the crates it is built from, which the module links too. The
// toolchain that upstream pins ships one file with all their notices.
const sysroot = execFileSync("rustc", ["--print", "sysroot"], { cwd: join(source, "antt"), encoding: "utf8" }).trim();
const library = join(sysroot, "share/doc/rust/COPYRIGHT-library.html");
const carried = await access(library).then(() => true, () => false);
if (carried) await keep(library, "rust/COPYRIGHT-library.html", "The Rust standard library and the crates it is built from: notices, as the toolchain ships them");

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const rows = links.map(([path, label]) => `<li><a href="${encodeURI(path)}">${escape(label)}</a></li>`).join("\n");
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Licenses and notices</title>
<link rel="stylesheet" href="../style.css">
<style>main { max-width: 86ch; padding: 0 28px 6dvh; } main p { color: var(--soft); } li { margin: 2px 0; }</style>
<header><div><a class="mark" href="../">rattle <span>lite</span></a><h1>Licenses and notices</h1></div><nav><a href="../">Back to the checker</a></nav></header>
<main>
<p>This site carries a WebAssembly build of AnTT, the proof assistant of
<a href="https://github.com/anthropics/rattle">Rattle</a> (Copyright 2026 Anthropic PBC, Apache License 2.0), with the changes in
<a href="https://github.com/yacinealloul/rattle-lite/blob/main/patches/antt-wasm32.patch">this patch</a>, and a copy of AnTT's library sources.
The module also links the crates listed below, the Rust standard library (MIT or Apache-2.0, the Rust Project Contributors) with the crates it is built from${carried ? "" : ", whose notices this build could not find in its toolchain"},
and <a href="https://github.com/WebAssembly/wasi-libc">wasi-libc</a>, which is named here without a copy of its notices: they are in its repository.</p>
<ul>
${rows}
</ul>
</main>
</html>
`;
await writeFile(join(output, "index.html"), page);
console.log(`${links.length} license and notice files, ${crates.length} crates`);
