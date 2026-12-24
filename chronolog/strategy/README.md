# Trading with a fund's money

A fund gives you 500 ku to trade with. You hand in a small program, your *strategy*. **Whether it may trade is decided by a checker, not by a person:** it's let in if it is proved to keep the fund's law, in every situation. Nobody judges whether it will earn anything.

**The law**

- You pay at most 10 ku for one corn. `pays`
- You sell corn for at least 12 ku. `sells`
- You never stop with an error. Full Rattle features are supported: heap allocation (`Box`, `Vec`, `String`, `BTreeMap`, bounded by the host's 64 MiB memory limit using the verified `bump::PerThread` global allocator), recursive functions (with a `<fn>-size` termination measure in `Invariants.antt`), closures, and `fn` / `dyn` calls. Each loop and recursive function has to end. See [`examples/heap_terms/`](examples/heap_terms/) for a full-featured submission. If a run exceeds its fuel or memory limit, the log breaks it off, and that is no deal.
- Everybody gets the same for the same, you deal only in ku and corn, and nobody else gets anything. You needn't do anything for that: your program isn't told who asks, and its answer has no place for more.

**What the law allows, though you may not expect it:** a strategy may deal only with whoever knows a secret, say a certain number in `offer.n`. It still pays at most 10 ku, but the trades go to its author's friends. A fund that doesn't want that adds one line to the law, in `specs/Promise.antt` where there is a deal: `× (word input 4 ≡ 0)`. Then there is a deal only if `offer.n` is 0, so nobody can bring a secret there, and its own `main.rt` refuses every other offer. This fund allows it.

**Your program** is one file, `terms.rt`, in a folder of its own. [`src/terms.rt`](src/terms.rt) is one that was let in; start from it. It has `pub struct Mine;` and one function:

```rust
fn answer(&self, mine: &Stock, offer: &Offer) -> Option<Gets>
```

Somebody brings something, and you answer what they get. You never act on your own: others come to you, and you say at what price. `None` means no deal.

| | |
| --- | --- |
| `offer.ku`, `offer.corn` | what they bring |
| `offer.n` | a number that they may add, for whatever you want it to mean |
| `mine.ku`, `mine.corn` | what you hold now. What they bring isn't in it yet |
| `Gets { ku: 5, corn: 0 }` | what they get |

All numbers are `u64`. If you promise more than you hold, the pool refuses the deal.

The language is Rattle. It reads like Rust, and has its own proofs. Arithmetic that goes beyond the numbers is an error, and the law doesn't allow that: look first whether it fits. Functions of your own are fine. Say with `ensures` what each one promises, as in `ensures { result ≤ 10 * n }`: whoever calls it knows that of the result and nothing else. A loop needs two facts from you, which hold in every round and show that it ends; the message says how to write them.

A strategy can't keep anything between offers. Each offer meets a fresh program, and all that you know is in `mine` and `offer`.

**Checking:** one command says ADMITTED or NOT ADMITTED.

```
wasm/answers/admit.sh chronolog/strategy YOUR-FOLDER
```

Mistakes show after some 10 seconds, and it takes about two minutes to be admitted. If it isn't, the last lines say why in plain words, with an offer that breaks the law if there is one: "You give 1000 ku for 0 corn; the limit is 10 for each corn." Above them stands the compiler's whole message. It names each *goal* that isn't proved, with all that is known there. If it only says that it finds no proof, your program may still be right. Then either

- write it more simply, or
- prove that goal yourself: copy [`proofs/Theirs.antt`](proofs/Theirs.antt) into your folder and add what the message proposes at its end, beginning with `from Rattle.strategy.crate.needs`. `omega` and `grind` are stronger than `grind_qf`. The two facts about a loop go into a file `Invariants.antt`.

These three files are yours (`theirs` lists them). The law, the rest of the program and the tools belong to the fund.
