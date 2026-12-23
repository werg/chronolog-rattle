// node check-over.mjs IMAGE.wasm SUBMISSION.a [--show NAME] [--hashes] [--allow-axioms NAME,...]: a check over the library in the image.
// Of a metered image it says how much fuel the check used; FUEL=N gives it so much and no more.
import {readFileSync} from 'node:fs'
import {basename} from 'node:path'
import {enter, wasi} from './image.mjs'
const [image, submission, ...options] = process.argv.slice(2)
const began = performance.now(), module = new WebAssembly.Module(readFileSync(image)), compiled = performance.now()
const host = wasi(['antt-core', ...options, basename(submission)], (fd, b) => (fd === 2 ? process.stderr : process.stdout).write(b))
const instance = new WebAssembly.Instance(module, host.imports), ready = performance.now()
host.memory = instance.exports.memory
const fuel = instance.exports.__chronolog_fuel, given = BigInt(process.env.FUEL ?? 2n ** 60n)
if (fuel) fuel.value = given
let status
try { status = enter(instance, 'check', readFileSync(submission)) } catch (e) { console.error(String(e)); status = 3 } // no verdict: the device ran out of stack or memory, or the module broke off
console.error(`status ${status}; compile ${(compiled - began).toFixed(0)} ms, instance ${(ready - compiled).toFixed(0)} ms, check ${(performance.now() - ready).toFixed(0)} ms${fuel ? `; fuel ${given - fuel.value}` : ''}`)
process.exitCode = status
