# `HostContract` could be met by no host that fills a buffer

A note for the maintainers of the WebAssembly backend (`by77er/rattle-wasm`, seen at `b92c14b`). Not sent.

## What we found

`WasmBackend.Proof.Host.word_of` gave a pointer the word `pointer.address % 2 ^ 64`. MIR's addresses are natural numbers
without a bound, so the pointers at `a` and at `a + 2 ^ 64` had the same word.

`HostContract.calls_system` asks something of the host for *every* list of operands whose words are the call's
arguments. For `read(0, p, n)` that includes the pointer at `a` and the one at `a + 2 ^ 64`. For the first, the memory that the host
gives back must have the bytes read at `a` and be unchanged elsewhere; for the second it must have them at `a + 2 ^ 64` and be unchanged elsewhere, so also at `a`. The host gets the
same question in both cases and gives one answer. It can satisfy both only if it changes no byte.

So a host that answers `read` with something the buffer didn't already hold met no `HostContract`, and `module_meets_claim` and its
variants said nothing about a run with it. Hosts that refuse every such call, as `refusing` in the same file,
did meet it, so the check that some host meets the contract didn't show this. For programs that read nothing the theorem said what it seems to say.

We know of no wrong module because of this. It is a gap in what the theorem covers, not a fault in the compiled code.

## The change

A pointer's word is its address, and only an address below `2 ^ 64` has one:

    word_of (ptr pointer) = only_if (ltb pointer.address (2 ^ 64)) pointer.address

One step in `Proof/SystemCalls.antt` (`pointer_value`) changes with it: it already had that the address equals the word that the module
passes, and that this is below `2 ^ 64`. The rest of the proof is as it was.

## How we know that it is enough

`Proof/Asked.antt` in this fork proves `asked_meets`: for every input of bytes, a host that hands out that input to `read`, takes what
`write` gives it, and maps fresh memory up to a limit meets the contract. That file and all of the backend's proof pass
AnTT without holes (3,075 declarations in 104 modules, from an empty cache).

A test that would have shown it: a host that fills a buffer, proved to meet the contract, beside `refusing`.
