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

The last step is Chronolog's metering (`instrumentWasmModule`). What a device loads, and what is pinned, is the metered image, made with `params: {}`: the parameters lie in the image's memory, so others give other bytes. `metered.mts` does both, with Chronolog's own code. Metering a whole image takes minutes; metering the empty checker once (`general.sh`) and loading the library into that gives the same bytes in seconds. `chronolog/checker/checker.sha256` is the hash of the one that the package `@chronolog/proof-checker` has from 0.1.1 on: GitHub builds it from this source (`.github/workflows/release.yml`), and any other computer gets the same bytes. (0.1.0 had one from an older source.) It was metered with Chronolog at 19ac02d27, and another version of the metering may give other bytes, so other hashes of every law. The caller sets the global `__chronolog_fuel` before `check`; the same check takes the same fuel in every engine. How much there may be is for whoever sets the rules to say, not for the caller. The same goes for memory: metering takes `memoryMaxBytes` (2,048 MiB in `general.sh`, of which the frames have 16), `image.mjs` tells the checker the same number, and a law names it, and there is no limit on how many names or items a file has, since memory is what they use up.

`judge` in `image.mjs` makes one of three verdicts out of a run. `passed` and `refused` are the same on every device; a file that takes more fuel, memory or stack than the rules allow is refused. A device that has less memory than they allow, or whose engine breaks a run off, has **not judged**. It says so, and that never counts as a refusal.

**Go by the status alone.** The module never says that a file passed, since any run could still break off after it said so; only the command does, whose last act that is.

## A library that fits

The whole library of a program's proof has several gigabytes. A checker needs little of it: `antt-cut library.a --from FOLDER... --for SUBMISSION.a... --all NAME.,...` keeps the definitions that the submissions reach and all that a text may use of the named modules, and theorems as statements alone. It writes their names down (`library.a.statements`), and whoever loads the library vouches for them with `--allow-axioms @FILE`. So **somebody has to have checked the whole of it first**, from nothing, with the same checker; `wasm/tools/kept.sh` does that and cuts both parts right after.

**A submission that cites something else is refused,** since a name is missing, however right it is. What a program's proof cites is of two kinds:

- *The logic:* how Rattle's rules are applied, how calls and numbers are spoken of, what the backend shows. Another program needs other lemmas of it, and nobody can say beforehand which. `wasm/answers/offer` lists these modules, and a law's library has all of them. With one sample that makes 1,990 modules and 19 MB instead of some 930 and 6 MB; with four, 2,356 and 25 MB.
- *The functions of Rattle's own library* that the program calls. All of them would be some 250 MB. So a law offers those that its samples use (`wasm/answers/law.sh`).

What proving a program has shown of the library's crates goes with the submission: `core` has a declaration for each size of tuple that a program uses, so it isn't the same for every program.

`law.mjs` in `wasm/answers` makes the image of a law, and `claim.mjs` asks it. The library of the trading example takes 385 MiB in the checker's memory, and tables double when they grow, and a law allows 2,048. Most programs take 520 there. With a library that is cut for one program alone the checker does with 256. As a module the checker has one room for its computations from the start, and tables that forget instead of growing; so it takes the same memory for every file, but for what the file itself holds.
