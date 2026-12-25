# Programs that answer

A program here takes some bytes and gives some bytes back. What it promises of its answers is proved of its source, and then of **the bytes of its module**: `Wasm.Promise.FileKeeps Passes FILE` ([`../model/src/Promise.antt`](../model/src/Promise.antt)). `antt-core` checks that alone, natively or as a module on a device ([`../../antt/image/CHECKER.md`](../../antt/image/CHECKER.md)).

**What the theorem doesn't say:** that a program answers. A run may stop with a stack overflow or without memory, or go on for ever. On a ledger each of these is no deal: the run has so many units and 16 MiB, and whoever gets no answer keeps what they have. `STATIC_ROOM=1` has `build.sh` show for a program without a heap or recursion that its stack is enough. That is for the author's own peace of mind: no law can ask for it, since the theorem that a checker sees has no word about it.

A program may use a heap (`Box`, `Vec`, `String`, `BTreeMap`), recursion and calls through pointers. All memory comes from the host's `maps`, `unmaps` and `moves` ([`../model/src/Room.antt`](../model/src/Room.antt)). With `#[global_allocator] static HEAP: bump::PerThread = bump::PerThread;` it has a small allocator of some 8 functions, otherwise `heap::Heap`.

## From a law to somebody's contract

| Step | Who | |
| --- | --- | --- |
| `law.sh LAW OUT` | the law's owner, once | what a submission's proof may cite: the logic, and the library functions that the law's own program and its samples (`LAW/examples`) use |
| `cli.mjs pin OUT LAW.law --shell SHELL.wasm --exit EXIT.wasm` | the law's owner, once | the law in one file, for whoever checks contracts under it, and as a ledger names it |
| `LAW=OUT admit.sh LAW SUBMISSION` | the author | ADMITTED or NOT ADMITTED, over that very library |
| `cli.mjs join LAW.law` | the author | the contract, which imports nothing, and the file with its proof |
| `cli.mjs check LAW.law` | each member who says so on the ledger, and whoever wants to know | `passed`, `refused` or `not judged` |

The first and the third take a Linux computer with an x86-64 processor, because Rattle's compiler does. The others run wherever Node does.

| | |
| --- | --- |
| `build.sh FOLDER` | From the program in FOLDER to its module and the checked proof, in `../out/NAME.kept`. Its head says what FOLDER holds |
| `admit.sh LAW SUBMISSION` | The same for somebody else's part of a program whose promise is LAW's. ADMITTED or NOT ADMITTED |
| `law.sh`, `offer` | Above. `offer` lists the logic that every law offers |
| `cli.mjs` | The command line of the three below. They and the general checker are the package [`@chronolog/proof-checker`](../../chronolog/checker/README.md) |
| `link.mjs` | Makes the host part of the module, so that a log runs it: `memory`, `alloc` and `call`, and no imports. SHELL is a contract of the law's owner that asks the program (`proved.answer`) and says the rest itself |
| `law.mjs` | A law in one file, and the law's own checker of it and of the general one (`../../antt/image/general.sh`): the same bytes on every computer, in some seconds |
| `claim.mjs` | What a ledger's member asks: is this contract SHELL around a program that is proved to keep the law? It links the two again and compares |
| `plain.mjs LAW` | What the compiler found, in plain words |
| `statement.mjs MODULE.wasm PROMISE` | The question for the checker, made of the file's own bytes |
| `src/`, `specs/`, `proofs/` | The crate `answers`: read the input, give the answer, and rows of numbers as bytes. `specs/Lemmas` helps with a program's own proofs |
| `told/` | From what a program says of its calls to the promise about its module. `Told.Firm` puts together what the theorem asks of a promise |
| `host.mjs`, `ask.mjs` | The host in JavaScript, and one question to a module from the command line |
| `engines.mjs MODULE.wasm ACTS` | The same questions in Node, Chromium, Firefox, WebKit and workerd |
| `../tools/unproved.sh` | A program's module without any proof, to try things. A heap is allowed there |
| `examples/` | `add` is proved by `../tools/proved.sh` and has no law. `rule` and `sum` are for `../tools/unproved.sh` |
| `check.sh [LAW-FOLDER WORK SHELL.wasm EXIT.wasm]` | Whether all of this works: alone the small tests, with a law everything from its source to a member's verdict (`admit.test.sh`, `law.test.sh`) |
| `*.test.mjs`, `made.mjs` | `node --test`; `made` builds the small modules that they try |
