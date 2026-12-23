// The host that wasm/model/src/Promise.antt describes (`asked input`): it hands out the input, takes answers,
// gives fresh memory up to 64 MiB, and refuses all else. The same in Node, Workers and browsers.
//
// A module starts afresh for each input, so an answer depends on the module and the input alone.

const page = 65536, mostPages = 1024;

class End extends Error {}

/// Makes `ask(input)` of a compiled module, which gives { answer, status }. Without a status of 0 there is no
/// answer: the run trapped, or the program refused its input. `pages` is the module's own memory at the start.
export function asker(module, pages) {
  const type = WebAssembly.Module.exports(module).filter(({ name }) => /^f\d+$/.test(name));
  const entry = `f${Math.max(...type.map(({ name }) => +name.slice(1)))}`;
  return (input) => {
    const memory = new WebAssembly.Memory({ initial: pages, maximum: mostPages });
    const answers = [];
    let taken = 0, status = null;
    const ends = () => { throw new End(); };
    const map = (size) => {
      const old = memory.buffer.byteLength / page, more = Math.ceil(Number(size) / page);
      if (old === 0 || old + more > mostPages) return 0;
      memory.grow(more);
      return old * page;
    };
    const host = {
      m: memory,
      0: ends,
      1: ends,
      2: (number, file, address, size) => {
        // `file` is the word of an unsigned 32-bit number, or an exit's status.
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
        if (number !== 231n) return -38n; // ENOSYS
        status = Number(file & 255n);
        return ends();
      },
      3: (size) => BigInt(map(size)),
      4: () => 0n,
      5: (address, size, newSize) => {
        const start = map(newSize), from = Number(address), kept = Math.min(Number(size), Number(newSize));
        if (start) new Uint8Array(memory.buffer).copyWithin(start, from, from + kept);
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
