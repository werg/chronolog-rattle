// SPDX-License-Identifier: Apache-2.0

//! Shows what a WebAssembly engine does when Rust code, built as antt is built for the tab, runs
//! out of stack inside `catch_unwind`. The checker catches panics to report limits, so a stack
//! overflow must not be taken for one: it has to end the run. scripts/stack-probe.sh runs this.

use std::hint::black_box;
use std::panic::catch_unwind;

/// Recursion that the compiler cannot turn into a loop. Each call keeps `PAD` bytes on the
/// module's own stack, in linear memory, beside its frame on the engine's call stack.
#[inline(never)]
fn descend<const PAD: usize>(depth: u64) -> u64 {
    let mut pad = [0u8; PAD];
    black_box(&mut pad);
    if depth == 0 {
        return 0;
    }
    black_box(descend::<PAD>(depth - 1)) + u64::from(pad[0]) + 1
}

/// Says so if it is ever dropped. An overflow must end the run without unwinding: were it to
/// arrive as something that unwinds, the destructors of the frames it cuts through would run.
struct Tell;

impl Drop for Tell {
    fn drop(&mut self) {
        println!("WENT ON: a destructor ran after the stack ran out");
    }
}

fn main() {
    match std::env::args().nth(1).as_deref() {
        // An ordinary panic is caught, as the checker needs.
        Some("panic") => {
            let caught = catch_unwind(|| panic!("an ordinary panic")).is_err();
            println!("panic caught: {caught}");
        }
        // Small frames: the engine's call stack runs out first.
        Some("engine") => {
            let outcome = catch_unwind(|| {
                let _tell = Tell;
                descend::<16>(u64::MAX)
            });
            println!("WENT ON after the engine's stack ran out (caught as a panic: {})", outcome.is_err());
        }
        // Large frames: the module's own stack runs out first.
        Some("linear") => {
            let outcome = catch_unwind(|| {
                let _tell = Tell;
                descend::<{ 1 << 20 }>(u64::MAX)
            });
            println!("WENT ON after the module's stack ran out (caught as a panic: {})", outcome.is_err());
        }
        _ => println!("usage: stack-probe panic|engine|linear"),
    }
}
