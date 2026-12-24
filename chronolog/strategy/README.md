# Trading with a fund's money

A fund gives you 500 ku to trade with. You hand in a small program, your *strategy*. **Whether it may trade is decided by a checker, not by a person:** it's let in if it is proved to keep the fund's law, in every situation. Nobody judges whether it will earn anything.

**The law**

- You pay at most 10 ku for one corn. `pays`
- You sell corn for at least 12 ku. `sells`
- You answer whatever is brought, and never stop with an error. The compiler sees to it.
- Everybody gets the same for the same, you deal only in ku and corn, and nobody else gets anything. You needn't do anything for that: your program isn't told who asks, and its answer has no place for more.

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

The language is Rattle. It reads like Rust, and has its own proofs. Arithmetic that goes beyond the numbers is an error, and the law doesn't allow that: look first whether it fits. Functions of your own are fine. Each has to end; a loop needs a proof of your own for that.

**Checking:** one command says ADMITTED or NOT ADMITTED.

```
wasm/answers/admit.sh chronolog/strategy YOUR-FOLDER
```

Mistakes show after some 10 seconds, and it takes about two minutes to be admitted. If something isn't proved, the message names the *goal*, with all that is known there under `this-call`, `args` and so on. If it says `The hypotheses hold, and the goal fails`, the numbers after it break the law. If it says that it finds no proof, your program may still be right. Then either

- write it more simply, or
- prove that goal yourself: copy [`proofs/Theirs.antt`](proofs/Theirs.antt) into your folder and add what the message proposes at its end, beginning with `from Rattle.strategy.crate.needs`. `omega` and `grind` are stronger than `grind_qf`. What must hold in each round of a loop goes into a file `Invariants.antt`; the message for a loop says so.

These three files are yours (`theirs` lists them). The law, the rest of the program and the tools belong to the fund.
