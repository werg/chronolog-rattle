# Checking a submitted proof

The checker loads a library once, which holds what a resource's owner wrote and what it needs. Then it answers one question about one submission: **does it prove this statement?**

```
antt-core --kernel new --allow-native-ext nat,char,string --offer std.,Bank.pay,Bank.Coin --proves Sub.fair=HASH library.a submission.a
```

| Status | Meaning |
| --- | --- |
| 0 | Yes: the submission has a definition of that name, its statement has that hash, and its proof rests on no axiom |
| 1 | No |
| 2 | Called wrongly |
| 3 | No verdict: a limit was met. A module that traps gave no verdict either |

## The owner says

- **What is to be proved: a name and a hash** (`--proves`). The hash covers the statement and the content of everything it mentions, but not its own name or its proof. `--show NAME --hashes` prints it. "Passed" without this says only that the files hold together.
- **What a submission may name** (`--offer`): single names, or a module with a dot behind it for all in it and below. The kernel itself knows neither private names nor closed definitions: any item may name any other. Only this list keeps a submission away from them. As a module the checker offers nothing until the list says so, and a refusal says which name was missing.

Nobody has to keep the list by hand. `offered.py ANTT CACHE MODULE...` makes it out of what the modules mark `pub`. It belongs to what is pinned with the law, like the library itself: `/inputs/options` of the derivation that makes the image.

So a type that nobody else can make values of is one of these, and is safe only with such a list:

- a data type whose constructors are not on the list;
- a definition that isn't an `abbrev`, if its symbol (`Bank.@{Coin}`) and body (`Bank.Coin.@unfolding`) are not on the list. Naming `Bank.Coin` offers neither; `Bank.` offers both.

In a source that is a private `data Kept` with its constructor, and `pub Coin : Type 0`, `Coin = Kept` beside it.

**A record can't be such a type.** A record's value names no record, so there is nothing to refuse: whoever has the fields can write it. The same goes for an operation on the list that hands out what it shouldn't.

## As a module

`antt/crates/antt-image` is the same checker for a device (`module.sh` builds it): `_start` loads `/inputs/library` with the words of `/inputs/options` and writes itself out with the library in its memory; `check` answers as above, and refuses to answer without `--proves`. An instance serves one check. `--offer` and the limits are fixed when the library is loaded, so whoever calls `check` can't change them.

An engine's own stack ends at another depth in each engine. So a device gets Chronolog's deep build of the image (`compileDeepCalls`), which ends at the same place everywhere. `image-test/run.sh` holds images to the native checker's verdicts.

The last step is Chronolog's metering (`instrumentWasmModule`). What a device loads, and what is pinned, is the metered image, made with `params: {}`: the parameters lie in the image's memory, so others give other bytes. The caller sets the global `__chronolog_fuel` before `check`; the same check takes the same fuel in every engine. How much there may be is for whoever sets the rules to say, not for the caller. The same goes for memory: metering takes `memoryMaxBytes` (128 MiB by default, of which the frames have 16), and there is no limit on how many names or items a file has, since memory is what they use up.

`judge` in `image.mjs` makes one of three verdicts out of a run. `passed` and `refused` are the same on every device; a file that takes more fuel, memory or stack than the rules allow is refused. A device that has less memory than they allow, or whose engine breaks a run off, has **not judged**. It says so, and that never counts as a refusal.

**Go by the status alone.** The module never says that a file passed, since any run could still break off after it said so; only the command does, whose last act that is.
