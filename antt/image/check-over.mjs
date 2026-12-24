// node check-over.mjs IMAGE.wasm SUBMISSION.a --proves 'NAME : TYPE'|@FILE [--show NAME] [--hashes] [--allow-axioms NAME,...]: a check over the library in the image.
// Of a metered image it says how much fuel the check used; FUEL=N gives it so much and no more. Status 4: not judged.
import {readFileSync} from 'node:fs'
import {basename} from 'node:path'
import {enter, judge, wasi} from './image.mjs'
const [image, submission, ...words] = process.argv.slice(2)
const options = words.map((it, k) => words[k - 1] === '--proves' && it[0] === '@' ? readFileSync(it.slice(1), 'utf8') : it)
const began = performance.now(), module = new WebAssembly.Module(readFileSync(image)), compiled = performance.now()
const host = wasi(['antt-core', ...options, basename(submission)], (fd, b) => (fd === 2 ? process.stderr : process.stdout).write(b))
let ready = compiled, fuel, given
const [found, status] = judge(module, host.imports, instance => {
  ready = performance.now(), host.memory = instance.exports.memory, fuel = instance.exports.__chronolog_fuel, given = BigInt(process.env.FUEL ?? 2n ** 60n)
  if (fuel) fuel.value = given
  return enter(instance, 'check', readFileSync(submission))
})
console.error(`${found}; status ${status}; compile ${(compiled - began).toFixed(0)} ms, instance ${(ready - compiled).toFixed(0)} ms, check ${(performance.now() - ready).toFixed(0)} ms${fuel ? `; fuel ${given - fuel.value}` : ''}`)
process.exitCode = status
