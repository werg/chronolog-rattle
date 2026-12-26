# Shared resources on a log

What is here is only about logs and what people share on them. Everything that any program can use lies elsewhere: numbers as bytes, reading and answering, the theorem about modules, the host, `build.sh` and `admit.sh` in [`wasm/answers`](../wasm/answers), the backend in [`wasm`](../wasm), and the checker and its image for a device in [`antt`](../antt/image/CHECKER.md).

| Folder | |
| --- | --- |
| `pool/` | One act on a pool that belongs to many. No share is ever worth less, whatever a stranger's terms answer, and whoever leaves gets their part or one of two reasons |
| `strategy/` | Somebody's program trades with a fund's money, within the fund's law. Others hand in `terms.rt`; its README is the page for them |
| `guard/` | The Spec 19 verified-UI command Guard. Checks gesture, reading, dwell, freshness, one-gesture-one-command, and exact sentence match (0 Wasm imports, 0 axioms; content hash `f946f1ae0b9995d04aca2406c75f7a78ec03727f06ac71776a81d7acd5e4a39b`) |
| `checker/` | The package `@chronolog/proof-checker`: what a ledger's members check such programs with |

`wasm/answers/build.sh chronolog/pool` proves the program, builds its module and has the checker alone check that the module's bytes keep the promise. `pool/acts.mjs` makes random acts with the right answers, for `wasm/answers/engines.mjs`.

## What a module's proof says, and what it doesn't

`Wasm.Promise.FileKeeps Passes FILE` says that for every input, every answer that this file gives, at any moment of any run, keeps the promise `Passes`. Somebody who has only the module, the promise and the proof still has to trust

- **the promise itself**, as they read it: `specs/Promise.antt` and what it names;
- **what WebAssembly means**: `wasm/model/src`, with the encoding of the file's bytes, and `Promise.antt` there, which describes the host. A host has to do as it says: fresh memory is zero, and each input gets a fresh instance (`wasm/answers/host.mjs`);
- **the engine** that runs the module, that it does what WebAssembly says;
- **the checker** `antt-core` with its own arithmetic on numbers and texts, and that AnTT's rules prove nothing false;
- **the kept library**, if they didn't check it themselves: its theorems come without their proofs then.

Not the compiler, the backend, the tactics, or whoever wrote the program.

It also says that the module stays within its bounded host contract (`HasRoom` in `wasm/model/src/Room.antt`): initial linear memory fits inside 64 MiB (`most_pages = 1024`), raw `memory.grow` is forbidden so all dynamic heap allocation goes through the host's bounded `maps`/`unmaps`/`moves` imports, only the 6 host imports (`0..5`) and defined functions are called, and the initial stack starts above `stack_end`. Full heap (`Box`, `Vec`, `String`, `BTreeMap`), recursion, and indirect calls (`call_indirect` for closures, `fn` values, and `dyn`) are all supported and verified end-to-end. Programs that want an even stronger opt-in static no-heap / acyclic stack check can additionally require `HasStaticRoom`.

**It doesn't say that there is an answer.** A module that runs forever, or breaks off, keeps every promise. So silence is never a refusal: a refusal is an answer, and gives its reason. Rattle does show of the source that these programs always come to an answer, but only somebody who builds the module can see that; and an answer that takes a year is one too. So whoever runs a program that others handed in limits its steps, and takes every way to end without an answer as "no deal". It must never stop the log. What somebody gets who leaves follows from the input alone, so any other module with the same proved promise gives the same numbers.
