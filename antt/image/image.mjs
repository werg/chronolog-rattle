// node image.mjs MODULE LIBRARY.a OUT.wasm [option of antt-core...]: the checker with a library already in its memory. An option @FILE is what stands
// in FILE, since the module sees none. The image is what metering an image would give, bit for bit, and takes seconds
// instead of minutes.
//
// MODULE is crate `antt-image` for wasm32-wasip1, metered (`general.sh`). This runs its `load` once and writes the same module, whose data are
// the memory after that. The stack is empty then and the module keeps nothing outside its memory, so an instance of the
// result goes on where `load` ended. The host gives no files and no clock, and always the same "random" bytes, so that the result
// depends on the inputs alone.
import {readFileSync, writeFileSync} from 'node:fs'

const texts = all => all.map(s => Buffer.from(s + '\0'))
export const wasi = (args, say = () => {}, environment = []) => {
  const a = texts(args), e = texts(environment), host = {memory: null}
  const v = () => new DataView(host.memory.buffer), u = () => new Uint8Array(host.memory.buffer)
  const sizes = (all, n, size) => (v().setUint32(n, all.length, true), v().setUint32(size, all.reduce((s, b) => s + b.length, 0), true), 0)
  const give = (all, at, to) => { for (const b of all) { v().setUint32(at, to, true); u().set(b, to); at += 4; to += b.length } return 0 }
  const known = {
    args_sizes_get: (n, size) => sizes(a, n, size),
    args_get: (at, to) => give(a, at, to),
    environ_sizes_get: (n, size) => sizes(e, n, size),
    environ_get: (at, to) => give(e, at, to),
    random_get: (at, n) => (u().fill(7, at, at + n), 0),
    clock_time_get: (_id, _precision, at) => (v().setBigUint64(at, 0n, true), 0),
    fd_write: (fd, list, n, wrote) => {
      let all = 0
      for (let k = 0; k < n; k++) { const at = v().getUint32(list + 8 * k, true), size = v().getUint32(list + 8 * k + 4, true); say(fd, Buffer.from(u().slice(at, at + size))); all += size }
      return v().setUint32(wrote, all, true), 0
    },
    proc_exit: code => { throw new Error('the module ended itself with ' + code) },
    fd_prestat_get: () => 8, // no folder
  }
  // (52: there is no such call here)
  host.imports = {wasi_snapshot_preview1: new Proxy(known, {get: (o, name) => o[name] ?? (() => 52)})}
  return host
}

export const enter = (instance, entry, bytes) => {
  const at = instance.exports.room(bytes.length)
  new Uint8Array(instance.exports.memory.buffer).set(bytes, at)
  return instance.exports[entry]()
}

/** What a check over a metered image has found: [verdict, exit status]. `refused` is the same on every device: the file is wrong, or takes more than the
 * rules allow. A device that can't provide what the rules allow, or whose engine breaks the run off, has `not judged`, and that says nothing of the file. */
export const judge = (module, imports, run) => {
  let instance
  try {
    instance = new WebAssembly.Instance(module, imports)
    const status = run(instance)
    return [status === 0 ? 'passed' : 'refused', status]
  } catch (e) {
    const trapped = instance?.exports.__chronolog_grow_refused?.value === 0 && e instanceof WebAssembly.RuntimeError
    return trapped ? ['refused', 3] : [`not judged (${e})`, 4]
  }
}

const leb = n => { const out = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; out.push(b) } while (n); return Buffer.from(out) }
// (`i32.const` takes a signed number)
const signed = n => { n |= 0; const out = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && b & 64)) { out.push(b); break } out.push(b | 128) } return Buffer.from(out) }

/** The module with this memory in place of its own first one. */
export const with_memory = (module, memory) => {
  const read = at => { let n = 0, f = 1, b; do { b = module[at++]; n += (b & 127) * f; f *= 128 } while (b & 128); return [n, at] }
  const pieces = []
  for (let at = 0; at < memory.length;) {
    // a stretch ends where 16 zeros follow: that is about what a new segment costs
    while (at < memory.length && memory[at] === 0) at++
    if (at === memory.length) break
    let end = at, zeros = 0
    for (let k = at; k < memory.length && zeros < 16; k++) memory[k] ? (end = k + 1, zeros = 0) : zeros++
    pieces.push([at, end]); at = end
  }
  // engines take at most 100,000 segments: join the nearest ones
  const gaps = pieces.slice(1).map((p, k) => p[0] - pieces[k][1]).sort((x, y) => x - y)
  const most = 50000, join = pieces.length > most ? gaps[pieces.length - most] : 0, all = []
  for (const p of pieces) { const last = all.at(-1); last && p[0] - last[1] <= join ? last[1] = p[1] : all.push(p) }
  const data = Buffer.concat([leb(all.length), ...all.flatMap(([from, to]) => [Buffer.from([0, 0x41]), signed(from), Buffer.from([0x0b]), leb(to - from), memory.subarray(from, to)])])
  const section = (id, body) => Buffer.concat([Buffer.from([id]), leb(body.length), body])
  const out = [module.subarray(0, 8)]
  let had = false, counted = 0
  for (let at = 8; at < module.length;) {
    const id = module[at], [size, begin] = read(at + 1), body = module.subarray(begin, begin + size)
    at = begin + size
    if (id === 5) {
      // (metering adds a second one, for the frames of deep calls. Between two calls nothing in it counts)
      const flags = body[1], [, after] = read(begin + 2)
      if (body[0] > 2 || flags > 1) throw new Error('one plain memory is expected, and at most one more')
      out.push(section(5, Buffer.concat([body.subarray(0, 2), leb(memory.length / 65536), module.subarray(after, begin + size)])))
    } else if (id === 8) throw new Error('the module has a start function')
    else if (id === 11) { had = true; out.push(section(11, data)) }
    else if (id === 12) { counted = out.length; out.push(section(12, leb(all.length))) } // how many segments there are
    else out.push(section(id, body))
  }
  if (!had) throw new Error('the module has no data')
  // Only with the count may code name a segment, and these are others now. So it has to be right without the count as well.
  if (counted && !WebAssembly.validate(Buffer.concat(out.toSpliced(counted, 1)))) throw new Error('the code uses the segments of the module')
  return Buffer.concat(out)
}

/** How much memory a metered module takes at most, in MiB: its own, and the frames of deep calls. Its code holds to that by itself, on every device alike. */
export const mostMemory = module => {
  const read = at => { let n = 0, f = 1, b; do { b = module[at++]; n += (b & 127) * f; f *= 128 } while (b & 128); return [n, at] }
  for (let at = 8; at < module.length;) {
    const [size, begin] = read(at + 1)
    if (module[at] === 5) {
      let pages = 0, next = begin + 1
      for (let k = module[begin]; k > 0; k--) {
        if (module[next] !== 1) throw new Error('a memory of the module has no limit, so it is not metered')
        const [most, after] = read(read(next + 1)[1])
        pages += most; next = after
      }
      return pages / 16
    }
    at = begin + size
  }
  throw new Error('the module has no memory')
}

/** MODULE with LIBRARY (the bytes of an archive) loaded: the same module, whose first memory begins as `load` left it. The same bytes on every computer.
 * MODULE is metered (`general.sh`), and loading may take `fuel`. Throws an `Error` if the library doesn't load. */
export const imageOf = (module, library, options, {fuel = 2n ** 62n, say = () => {}} = {}) => {
  let said = ''
  const host = wasi(['antt-core', ...options, 'library.a'], (_, b) => { said = (said + b).slice(-4000); say(b) }, [`ANTT_WASM_MEMORY=${mostMemory(module)}`])
  const instance = new WebAssembly.Instance(new WebAssembly.Module(module), host.imports), own = instance.exports
  host.memory = own.memory
  own.__chronolog_fuel.value = fuel
  own._initialize?.()
  const status = enter(instance, 'load', library)
  if (status !== 0) throw new Error(`the library doesn't load (status ${status}): ${said.trim()}`)
  return with_memory(Buffer.from(module), Buffer.from(own.memory.buffer))
}

if (process.argv[1]?.endsWith('image.mjs')) {
  const [from, library, to, ...words] = process.argv.slice(2)
  const options = words.map(it => it.startsWith('@') ? readFileSync(it.slice(1), 'utf8').trimEnd() : it)
  const image = imageOf(readFileSync(from), readFileSync(library), options, {say: b => process.stderr.write(b)})
  writeFileSync(to, image)
  console.error(`${to}: ${image.length} bytes`)
}
