// SPDX-License-Identifier: Apache-2.0

//! The entries of `antt_core::image`. The host calls `_initialize`, then `room` and `load`; from a memory kept there it
//! calls `room` and `check`. It puts the archive into the room, whose bytes the entry then takes.
//!
//! Chronolog makes the image by a derivation: `_start` loads `/inputs/library` and writes `/out/output`, which is
//! `/inputs/module` (this very module) with the library in its memory. The options are the words of `/inputs/options`,
//! since such a run has no others: `NAME=VALUE` goes into the environment, as `ANTT_WASM_MEMORY=128`. Only a pinned derivation's image is worth anything.
#![cfg(target_family = "wasm")]

use std::cell::RefCell;
use std::ffi::OsString;

thread_local! {
    static ROOM: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

// (`C-unwind`, because a host may end the run by an exception of its own, which has to get through)

/// The address of so many bytes.
#[unsafe(no_mangle)]
pub extern "C-unwind" fn room(size: usize) -> *mut u8 {
    ROOM.with_borrow_mut(|it| {
        *it = vec![0; size];
        it.as_mut_ptr()
    })
}

/// The status that the command `antt-core` would end with.
#[unsafe(no_mangle)]
pub extern "C-unwind" fn load() -> i32 {
    loaded(std::env::args_os().skip(1), ROOM.take()).into()
}

fn loaded(options: impl Iterator<Item = OsString>, mut archive: Vec<u8>) -> u8 {
    let status = antt_core::image::load(options, &archive);
    // (what is freed stays in the memory that the host keeps; so leave zeros)
    archive.fill(0);
    std::hint::black_box(&archive);
    status
}

#[unsafe(no_mangle)]
pub extern "C-unwind" fn check() -> i32 {
    antt_core::image::check(std::env::args_os().skip(1), &ROOM.take()).into()
}

unsafe extern "C" {
    fn __wasm_call_ctors();
}

/// The run that makes the image.
#[unsafe(no_mangle)]
pub extern "C-unwind" fn _start() {
    // SAFETY: a host that calls this one doesn't call `_initialize`.
    unsafe { __wasm_call_ctors() };
    let options = std::fs::read_to_string("/inputs/options").unwrap_or_else(|why| ended("/inputs/options", why));
    let library = std::fs::read("/inputs/library").unwrap_or_else(|why| ended("/inputs/library", why));
    let (settings, words): (Vec<&str>, _) = (options.split_whitespace())
        .partition(|it| !it.starts_with('-') && it.contains('='));
    for (name, value) in settings.iter().filter_map(|it| it.split_once('=')) {
        // SAFETY: there is one thread.
        unsafe { std::env::set_var(name, value) };
    }
    let words: Vec<&str> = words;
    let status = loaded(words.into_iter().chain(["library"]).map(OsString::from), library);
    if status != 0 {
        std::process::exit(status.into())
    }
    if let Err(why) = chronolog_self_image::write("inputs/module", "out/output") {
        ended("the image", why)
    }
}

fn ended(at: &str, why: impl std::fmt::Display) -> ! {
    eprintln!("antt-image: {at}: {why}");
    std::process::exit(2)
}
