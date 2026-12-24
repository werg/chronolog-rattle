# Shared resources on a log

What is here is only about logs and what people share on them. Everything that any program can use lies elsewhere: numbers as bytes, reading and answering, the theorem about modules, the host, `build.sh` and `admit.sh` in [`wasm/answers`](../wasm/answers), the backend in [`wasm`](../wasm), and the checker and its image for a device in [`antt`](../antt/image/CHECKER.md).

| Folder | |
| --- | --- |
| `pool/` | One act on a pool that belongs to many. No share is ever worth less, whatever a stranger's terms answer, and whoever leaves gets their part or one of two reasons |
| `strategy/` | Somebody's program trades with a fund's money, within the fund's law. Others hand in `terms.rt`; its README is the page for them |

`wasm/answers/build.sh chronolog/pool` proves the program, builds its module and has the checker alone check that the module's bytes keep the promise. `pool/acts.mjs` makes random acts with the right answers, for `wasm/answers/engines.mjs`.

## What a module's proof says, and what it doesn't

`Wasm.Promise.FileKeeps Passes FILE`: for every input, every answer that this file gives, at any moment of any run, keeps the promise `Passes`. Somebody who has only the module, the promise and the proof still has to trust

- **the promise itself**, as they read it: `specs/Promise.antt` and what it names;
- **what WebAssembly means**: `wasm/model/src`, with the encoding of the file's bytes, and `Promise.antt` there, which describes the host. A host has to do as it says: fresh memory is zero, and each input gets a fresh instance (`wasm/answers/host.mjs`);
- **the engine** that runs the module, that it does what WebAssembly says;
- **the checker** `antt-core` with its own arithmetic on numbers and texts, and that AnTT's rules prove nothing false;
- **the kept library**, if they didn't check it themselves: its theorems come without their proofs then.

Not the compiler, the backend, the tactics, or whoever wrote the program.

**It doesn't say that there is an answer.** A module that runs forever, or breaks off, keeps every promise. So silence is never a refusal: a refusal is an answer, and gives its reason. Rattle does show of the source that these programs always come to an answer, but only somebody who builds the module can see that. What somebody gets who leaves follows from the input alone, so any other module with the same proved promise gives the same numbers.
