// tsx metered.mts CHRONOLOG IMAGE.wasm OUT.wasm MiB: the image as a device runs it. Chronolog's deep build moves deep calls into memory, so that they end at the same
// place in every engine, and its metered build counts instructions. Both are CHRONOLOG's own, the ones that a log runs.
import { readFileSync, writeFileSync } from 'node:fs'
const [chronolog, from, to, mib] = process.argv.slice(2), part = (name: string) => import(`${chronolog}/packages/materializer/src/${name}.ts`)
const { compileDeepCalls } = await part('wasm-deep-calls'), { instrumentWasmModule } = await part('wasm-instrumentation')
const deep = await compileDeepCalls(new Uint8Array(readFileSync(from!)), { frameMemoryBytes: 16 * 2 ** 20 })
const { bytes } = instrumentWasmModule(deep.bytes, { allowWasiImports: true, fixedMemories: true, memoryMaxBytes: Number(mib) * 2 ** 20 })
writeFileSync(to!, bytes)
console.error(`${to}: ${bytes.length} bytes, metered, ${deep.deepFunctions} functions twice`)
