# Programs that answer

A program here takes some bytes and gives some bytes back. What it promises of its answers is proved of its source, and then of **the bytes of its module**: `Wasm.Promise.FileKeeps Passes FILE` ([`../model/src/Promise.antt`](../model/src/Promise.antt)). `antt-core` checks that alone, natively or as a module on a device ([`../../antt/image/CHECKER.md`](../../antt/image/CHECKER.md)). The same theorem checks the bounded host-room contract ([`../model/src/Room.antt`](../model/src/Room.antt)): initial memory fits inside 64 MiB, all dynamic heap allocation goes through the host's bounded `maps`/`unmaps`/`moves` calls (no raw `memory.grow`), and heap (`Box`, `Vec`, `String`, `BTreeMap`), recursion, and indirect calls (`call_indirect`) are all supported. Programs can set `#[global_allocator] static HEAP: bump::PerThread = bump::PerThread;` for a compact verified bump allocator (~8 functions) or use the default `heap::Heap`. Set `STATIC_ROOM=1` only if a law opts into `HasStaticRoom` (static no-heap / acyclic stack check).

| | |
| --- | --- |
| `build.sh FOLDER` | From the program in FOLDER to its module and the checked proof, in `../out/NAME.kept`. Its head says what FOLDER holds |
| `admit.sh LAW SUBMISSION` | The same for somebody else's part of a program whose promise is LAW's. ADMITTED or NOT ADMITTED |
| `plain.mjs LAW` | What the compiler found, in plain words |
| `statement.mjs MODULE.wasm PROMISE` | The question for the checker, made of the file's own bytes |
| `src/`, `specs/`, `proofs/` | The crate `answers`: read the input, give the answer, and rows of numbers as bytes. `specs/Lemmas` helps with a program's own proofs |
| `told/` | From what a program says of its calls to the promise about its module. `Told.Firm` puts together what the theorem asks of a promise |
| `host.mjs`, `ask.mjs` | The host in JavaScript, and one question to a module from the command line |
| `engines.mjs MODULE.wasm ACTS` | The same questions in Node, Chromium, Firefox, WebKit and workerd |
| `../tools/unproved.sh` | A program's module without any proof, to try things. A heap is allowed there |
| `examples/` | `add` is proved. `rule` and `sum` are for `../tools/unproved.sh` |
