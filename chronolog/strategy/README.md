# Trading with a fund's money

A fund gives you 500 ku to trade with. You hand in a small program, your *strategy*. **Whether it may trade is decided by a checker, not by a person:** it's let in if it is proved to keep the fund's law, in every situation. Nobody judges whether it will earn anything.

**The law**

- You pay at most 10 ku for one corn. `pays`
- You sell corn for at least 12 ku. `sells`
- Nothing else goes wrong without you seeing it: arithmetic that leaves the numbers, or an index beyond a list, is an error, and a program that could make one isn't let in. *Running out of memory, stack or time is not covered.* Then there is no answer, so no deal, and nobody loses anything. On a ledger a run has 16 MiB for everything.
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

The language is Rattle. It reads like Rust, and has its own proofs. Arithmetic that goes beyond the numbers is an error, and the law doesn't allow that: look first whether it fits. A heap (`Box`, `Vec`), closures and recursive functions are fine too; [`examples/heap_terms/`](examples/heap_terms/) uses them, and shows how to say that a recursive function ends (`<fn>-size` in `Invariants.antt`). **Of Rattle's library you may use what the fund's own strategy and those in [`examples/`](examples/) use:** `Vec` of numbers, bytes and rows of your own, `Box`, slices, `BTreeMap`, numbers that are checked or stop at their end. For something else ask the fund's owner for an example with it. All of the library would be 250 MB for each member who checks. Functions of your own are fine. Say with `ensures` what each one promises, as in `ensures { result ≤ 10 * n }`: whoever calls it knows that of the result and nothing else. A loop needs two facts from you, which hold in every round and show that it ends; the message says how to write them.

A strategy can't keep anything between offers. Each offer meets a fresh program, and all that you know is in `mine` and `offer`.

**Checking:** one command says ADMITTED or NOT ADMITTED.

```
LAW=what-the-fund-gives-you wasm/answers/admit.sh chronolog/strategy YOUR-FOLDER
```

`LAW` is the folder that the fund made with `law.sh`. Without it you hear whether your program keeps the law, and not yet whether the fund's checker knows all that your proof cites: **you can use those functions of Rattle's library that this program or an example here uses.** If one is missing, the last line names it, and the fund can add it by an example.

Mistakes show after some 10 seconds, and it takes about two minutes to be admitted. If it isn't, the last lines say why in plain words, with an offer that breaks the law if there is one: "You give 1000 ku for 0 corn; the limit is 10 for each corn." Above them stands the compiler's whole message. It names each *goal* that isn't proved, with all that is known there. If it only says that it finds no proof, your program may still be right. Then either

- write it more simply, or
- prove that goal yourself: copy [`proofs/Theirs.antt`](proofs/Theirs.antt) into your folder and add what the message proposes at its end, beginning with `from Rattle.strategy.crate.needs`. `omega` and `grind` are stronger than `grind_qf`. The two facts about a loop go into a file `Invariants.antt`.

These three files are yours (`theirs` lists them). The law, the rest of the program and the tools belong to the fund.

[`tests/`](tests/) has strategies that get in and ones that don't, each with the reason that has to be given (`wasm/answers/admit.test.sh`). One of the first kind trades only with whoever knows a number, and one has no answer for most people: the law allows both.
