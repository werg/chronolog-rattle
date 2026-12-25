# @chronolog/proof-checker

Somebody hands in a program, such as a strategy that trades with a fund's money, and says that it keeps the fund's law. This checks their proof, about the very bytes that will run. So nobody has to read the program, or trust its author or a compiler.

It is for members of a [Chronolog ledger](https://www.npmjs.com/package/@chronolog/ledger) who let such programs in. Whoever only uses the ledger doesn't need it.

**Not for real money yet.** The proofs are those of [Rattle](https://github.com/anthropics/rattle), an unaudited research preview; this comes from [a fork of it](https://github.com/werg/chronolog-rattle) that isn't affiliated with or endorsed by Anthropic.

```sh
npx @chronolog/proof-checker show fund.law
npx @chronolog/proof-checker check fund.law contract.wasm contract.proof --checker fund.checker
```

- **A law** is one file, which its owner gives out (some 5 MB). Compare what `show` says with what the ledger names. After that it doesn't matter where the file came from: a changed one is refused.
- **A contract** lies on the log. **Its proof** (1 to 3 MB) comes from its author.
- **The verdict** is `passed`, `refused` or `not judged`. The first two come out alike on every computer. The last means that yours couldn't do it, and says nothing about the contract: sign nothing for it.

A check takes 5 to 8 seconds and about 550 MB, a large one 42 seconds and 730 MB (measured on a laptop, for the example law). The first one takes some seconds more, to make the law's own checker; `--checker` keeps that.

## From code

```js
import { checkClaim, checkerOf, readLaw } from '@chronolog/proof-checker'
import { checkAndPrepareLawClaim, lawsSpecHash, readLawsSpec } from '@chronolog/ledger/kit'

const law = readLaw(file), spec = readLawsSpec(law.spec)
// `laws` is what the thing on the ledger names
if (!Buffer.from(lawsSpecHash(spec)).equals(Buffer.from(laws))) throw new Error('another law')
const verdict = checkClaim({ ...law, checker: checkerOf(law), contract, proof })
const mine = await checkAndPrepareLawClaim(ledger, me, spec, { module: verdict.module, proof: verdict.proof }, () => verdict)
if (mine.verdict === 'passed') { /* enter mine.commitPlan now, and show mine.claim once enough others have committed */ }
```

`marks` in a verdict are what only a run gives. Members commit to them before they show them, so nobody can pretend to have checked.

## For authors and owners of laws

An author finds a proof with Rattle's compiler, on Linux with an x86-64 processor: [the example](https://github.com/werg/chronolog-rattle/tree/main/chronolog/strategy) says how. `proof-checker join` then makes the contract and the file with its proof. An owner makes a law with `law.sh` of that repository and `proof-checker pin`.

## What it doesn't say

That a program answers at all, or that it treats everybody alike: only what the law says. And the part that the law's owner puts around each program isn't proved, nor is the small linker that joins the two.

**A version of this package belongs to its checker.** Another checker makes other bytes of the same law, so a law is pinned anew for it, and says so if it meets the wrong one.

Apache-2.0. `NOTICE` says whose work is in it.
