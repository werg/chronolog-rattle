# Checking a submitted proof

The checker loads a library once, which holds what a resource's owner wrote and what it needs. Then it answers one question about one submission: **does it prove this statement?**

```
antt-core --kernel new --allow-native-ext nat,char,string --offer std.,Bank.pay,Bank.Coin --proves 'Sub.fair : TYPE' library.a submission.a
```

| Status | Meaning |
| --- | --- |
| 0 | Yes: the submission has a proof of that name, it proves that statement, and it rests on no axiom |
| 1 | No |
| 2 | Called wrongly |
| 3 | No verdict: a limit was met. A module that traps gave no verdict either |

## The owner says

- **What is to be proved: a name and the statement** (`--proves`), as a core term. The kernel compares it with what the submission proves, so a submission may write the same in other words. The statement may name only what the library declares: a submission could give any other name another meaning. A number or a file of its own stands in the statement itself. "Passed" without `--proves` says only that the files hold together. `--show NAME` prints a statement; the hash that `--hashes` prints for it goes by the names in it, and says nothing of what those stand for.
- **What a submission may name** (`--offer`): single names, or a module with a dot behind it for all in it and below. The kernel itself knows neither private names nor closed definitions: any item may name any other. Only this list keeps a submission away from them. As a module the checker offers nothing until the list says so, and a refusal says which name was missing.

Nobody has to keep the list by hand. `offered.py ANTT CACHE MODULE...` makes it out of what the modules mark `pub`. It belongs to what is pinned with the law, like the library itself: `/inputs/options` of the derivation that makes the image.

So a type that nobody else can make values of is one of these, and is safe only with such a list:

- a data type whose constructors are not on the list;
- a definition that isn't an `abbrev`, if its symbol (`Bank.@{Coin}`) and body (`Bank.Coin.@unfolding`) are not on the list. Naming `Bank.Coin` offers neither; `Bank.` offers both.

In a source that is a private `data Kept` with its constructor, and `pub Coin : Type 0`, `Coin = Kept` beside it.

**A record can't be such a type.** A record's value names no record, so there is nothing to refuse: whoever has the fields can write it. The same goes for an operation on the list that hands out what it shouldn't.

## As a module

`antt/crates/antt-image` is the same checker for a device (`module.sh` builds it): `_start` loads `/inputs/library` with the words of `/inputs/options` and writes itself out with the library in its memory; `check` answers as above, and refuses to answer without `--proves`. An instance serves one check. `--offer` and the limits are fixed when the library is loaded, so whoever calls `check` can't change them.

An engine's own stack ends at another depth in each engine. So a device gets Chronolog's deep build of the image (`compileDeepCalls`), which ends at the same place everywhere. `test/run.sh` holds images to the native checker's verdicts.

The last step is Chronolog's metering (`instrumentWasmModule`). What a device loads, and what is pinned, is the metered image, made with `params: {}`: the parameters lie in the image's memory, so others give other bytes. The caller sets the global `__chronolog_fuel` before `check`; the same check takes the same fuel in every engine. How much there may be is for whoever sets the rules to say, not for the caller. The same goes for memory: metering takes `memoryMaxBytes` (128 MiB by default, of which the frames have 16), and there is no limit on how many names or items a file has, since memory is what they use up.

`judge` in `image.mjs` makes one of three verdicts out of a run. `passed` and `refused` are the same on every device; a file that takes more fuel, memory or stack than the rules allow is refused. A device that has less memory than they allow, or whose engine breaks a run off, has **not judged**. It says so, and that never counts as a refusal.

**Go by the status alone.** The module never says that a file passed, since any run could still break off after it said so; only the command does, whose last act that is.

## A library that fits

The whole library of a program's proof has several gigabytes. A checker needs little of it: `antt-cut library.a --from FOLDER... --for submission.a` keeps the definitions that the submission reaches, and theorems as statements alone. It writes their names down (`library.a.statements`), and whoever loads the library vouches for them with `--allow-axioms`. So **somebody has to have checked the whole of it first**, from nothing, with the same checker; `wasm/tools/kept.sh` does that and cuts both parts right after. A library that is cut for one submission doesn't fit every other: a submission that needs more is refused, since a name is missing. One for all programs of a kind is cut with all the submissions that it should serve. It then serves others too, if they need no more: one that was cut for three strategies served three others. But a crate of the library is not always the same for every program: `core` has a declaration for each size of tuple that a program uses, so a program with a tuple of three has another `core`, and is refused over a library that was cut for programs without one.

For 128 MiB (112 MiB usable after 16 MiB frames): `MEMORY=128 node image.mjs MODULE library.a OUT.wasm --kernel new --step-limit 400000000000 --arena-nodes 20000 --allow-native-ext nat,char,string --offer … --allow-axioms …`. For larger modules (such as programs linking the full `heap::Heap` Mimalloc allocator instead of `bump::PerThread`), raise `MEMORY` (up to `4096`, default `1024` in `image.mjs`) and `--arena-nodes`. As a module the checker has one room for its computations from the start, and tables that forget instead of growing; so it takes the same memory for every file, but for what the file itself holds.

Full-featured programs with heap (`Box`, `Vec`, `String`, `BTreeMap`), recursion, and indirect calls (`call_indirect`) are admitted under `Wasm.Room.HasRoom` (`wasm/model/src/Room.antt`), with dynamic memory bounded by the host (`most_pages = 1024`, 64 MiB). Using the verified `bump::PerThread` global allocator (`rattle/library/bump`, ~8 functions instead of Mimalloc's 293) keeps heap-using programs compact enough to check even within 128 MiB; programs using `heap::Heap` check cleanly with higher `MEMORY` (e.g. `MEMORY=512`). Pass `KEEP_ALL=...` to `wasm/tools/kept.sh` when cutting a shared `library.a` so tuple declarations and standard library crates (`core`, `bump`, `alloc`, `std`) are available to arbitrary submissions.
