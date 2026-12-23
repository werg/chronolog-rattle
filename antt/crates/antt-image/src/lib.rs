// SPDX-License-Identifier: Apache-2.0

//! The entries of `antt_core::image`. The host calls `_initialize`, then `room` and `load`; from a memory kept there it
//! calls `room` and `check`. It puts the archive into the room, whose bytes the entry then takes.
#![cfg(target_family = "wasm")]

use std::cell::RefCell;

thread_local! {
    static ROOM: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

/// The address of so many bytes.
#[unsafe(no_mangle)]
pub extern "C" fn room(size: usize) -> *mut u8 {
    ROOM.with_borrow_mut(|it| {
        *it = vec![0; size];
        it.as_mut_ptr()
    })
}

/// The status that the command `antt-core` would end with.
#[unsafe(no_mangle)]
pub extern "C" fn load() -> i32 {
    let mut archive = ROOM.take();
    let status = antt_core::image::load(&archive);
    // (what is freed stays in the memory that the host keeps; so leave zeros)
    archive.fill(0);
    std::hint::black_box(&archive);
    status.into()
}

#[unsafe(no_mangle)]
pub extern "C" fn check() -> i32 {
    antt_core::image::check(&ROOM.take()).into()
}
