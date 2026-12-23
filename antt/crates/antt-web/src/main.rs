// SPDX-License-Identifier: Apache-2.0
// Not part of upstream AnTT: added for the WebAssembly port.

//! The `antt` command, as `crates/antt` builds it, without mimalloc: a WebAssembly module takes
//! its memory from the host through the standard allocator.

#![forbid(unsafe_code)]

fn main() -> std::process::ExitCode {
    antt_cli::run(None)
}
