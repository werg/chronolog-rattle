// The host that wasm/model/src/Promise.antt describes (`asked input`): it hands out the input, takes answers,
// gives fresh memory up to 64 MiB, and refuses all else. The same in Node, Workers and browsers.
//
// A module starts afresh for each input, so an answer depends on the module and the input alone.

const page = 65536, mostPages = 1024, mostBytes = 1n << 30n;
const u64 = (n) => BigInt.asUintN(64, n);

class End extends Error {}

/// Makes `ask(input)` of a compiled module, which gives { answer, status }. Without a status of 0 there is no
/// answer: the run trapped, or the program refused its input. `pages` is the module's own memory at the start (`pagesOf`).
export function asker(module, pages) {
  const type = WebAssembly.Module.exports(module).filter(({ name }) => /^f\d+$/.test(name));
  const entry = `f${Math.max(...type.map(({ name }) => +name.slice(1)))}`;
  return (input) => {
    const memory = new WebAssembly.Memory({ initial: pages, maximum: mostPages });
    const answers = [];
    let taken = 0, status = null;
    const ends = () => { throw new End(); };
    const map = (rawSize) => {
      const size = u64(rawSize);
      if (size > BigInt(mostPages * page)) return 0;
      const old = memory.buffer.byteLength / page, more = Math.ceil(Number(size) / page);
      if (old === 0 || old + more > mostPages) return 0;
      memory.grow(more);
      return old * page;
    };
    const host = {
      m: memory,
      0: ends,
      1: ends,
      2: (rawNumber, rawFile, rawAddress, rawSize) => {
        const number = u64(rawNumber), file = u64(rawFile), address = u64(rawAddress), size = u64(rawSize);
        // An exit's `file` is its status.
        if (number === 231n) {
          status = Number(file & 255n);
          return ends();
        }
        if (size > mostBytes) return -38n; // ENOSYS
        if (number === 0n && file === 0n) {
          const next = input.subarray(taken, taken + Number(size));
          new Uint8Array(memory.buffer).set(next, Number(address));
          taken += next.length;
          return BigInt(next.length);
        }
        if (number === 1n && file === 1n) {
          answers.push(new Uint8Array(memory.buffer, Number(address), Number(size)).slice());
          return size;
        }
        return -38n;
      },
      3: (size) => BigInt(map(size)),
      4: () => 0n,
      5: (rawAddress, rawSize, rawNewSize) => {
        const address = u64(rawAddress), size = u64(rawSize), newSize = u64(rawNewSize);
        const start = map(newSize);
        if (start) {
          const kept = Math.min(Number(size), Number(newSize));
          const from = address >= BigInt(start) ? start : Number(address);
          const end = Math.min(from + kept, start);
          if (end > from) new Uint8Array(memory.buffer).copyWithin(start, from, end);
        }
        return BigInt(start);
      },
    };
    const instance = new WebAssembly.Instance(module, { host });
    try {
      instance.exports[entry]();
    } catch (error) {
      if (!(error instanceof End || error instanceof WebAssembly.RuntimeError || error instanceof RangeError)) throw error;
    }
    return { status, answer: status === 0 && answers.length === 1 ? answers[0] : null };
  };
}

/// How much memory a module declares that it starts with, which it takes from the host. An engine doesn't tell, but it refuses less.
export function pagesOf(module) {
  const others = () => 0, entries = WebAssembly.Module.imports(module).filter(({ kind }) => kind === 'function');
  for (let pages = 1; pages <= mostPages; pages++) {
    const host = Object.fromEntries(entries.map(({ name }) => [name, others]));
    try {
      new WebAssembly.Instance(module, { host: { ...host, m: new WebAssembly.Memory({ initial: pages, maximum: mostPages }) } });
      return pages;
    } catch (error) {
      if (!(error instanceof WebAssembly.LinkError)) throw error;
    }
  }
  throw new Error(`the module asks for more than ${mostPages} pages`);
}
