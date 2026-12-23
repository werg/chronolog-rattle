// SPDX-License-Identifier: Apache-2.0
// Not part of upstream AnTT: added for the WebAssembly port.

//! The parts of libc that AnTT calls and that WebAssembly lacks: anonymous memory mappings, the
//! address-space limit and signals. A crate that needs them writes
//! `#[cfg(target_family = "wasm")] use antt_wasm_sys as libc;` and keeps its calls as they are.
//!
//! A WebAssembly module has one linear memory, which only grows. So a mapping here is a fresh run of
//! pages at the end of that memory. They read as zero and cost no real memory until they are
//! written, which is what AnTT expects of a reservation. Nothing is ever given back to the host, but
//! pages that AnTT gives back serve its next mapping.

#![cfg(target_family = "wasm")]
#![allow(non_camel_case_types, clippy::missing_safety_doc)]

pub use libc::*;

pub const PROT_NONE: c_int = 0;
pub const PROT_READ: c_int = 1;
pub const PROT_WRITE: c_int = 2;

pub const MAP_PRIVATE: c_int = 0x02;
pub const MAP_ANON: c_int = 0x20;
pub const MAP_ANONYMOUS: c_int = MAP_ANON;
pub const MAP_NORESERVE: c_int = 0x4000;
pub const MAP_FAILED: *mut c_void = !0 as *mut c_void;

pub const MADV_FREE: c_int = 8;

pub type rlim_t = u64;
pub const RLIM_INFINITY: rlim_t = !0;
pub const RLIMIT_DATA: c_int = 2;
pub const RLIMIT_AS: c_int = 9;

#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct rlimit {
    pub rlim_cur: rlim_t,
    pub rlim_max: rlim_t,
}

pub type sighandler_t = usize;
pub const SIG_DFL: sighandler_t = 0;
pub const SIG_ERR: sighandler_t = !0;
pub const SIGABRT: c_int = 6;

/// The size of a page of linear memory.
const PAGE: usize = 1 << 16;

/// What the mappings are sized for when the host names nothing else, in bytes. A 32-bit linear
/// memory holds four times this, but hosts written in JavaScript read an address above 2 GiB as
/// a negative number, and many devices refuse much more than this.
const MEMORY: u64 = 1 << 30;

/// The memory that AnTT is to size its reservations for: `ANTT_WASM_MEMORY` (in MiB) if the host
/// sets it, and [`MEMORY`] otherwise. It is a figure to plan with, not a cap: a mapping past it still succeeds while the linear memory can grow. (The
/// cap is the linker's: the build gives the module a maximum of 2 GiB.)
fn planned() -> u64 {
    static PLANNED: std::sync::OnceLock<u64> = std::sync::OnceLock::new();
    *PLANNED.get_or_init(|| {
        let asked = std::env::var("ANTT_WASM_MEMORY").ok().and_then(|it| it.parse::<u64>().ok());
        asked.map_or(MEMORY, |mib| mib.clamp(64, 4096) << 20)
    })
}

/// How many bytes the linear memory has now, which is also the address at which it grows.
fn end() -> u64 {
    core::arch::wasm32::memory_size(0) as u64 * PAGE as u64
}

/// Says why a call was refused, where libc's own function would: in `errno`.
fn refused(why: c_int) {
    // SAFETY: wasi-libc's `errno` is always there to write, and this target has one thread.
    unsafe { *__errno_location() = why };
}

/// An anonymous private mapping of `len` bytes, as fresh pages at the end of the linear memory.
/// The protection and the flags are not used: the pages are always readable and writable. A
/// mapping asked for at an address is made there or refused, never made elsewhere: it is made
/// when the address is the end of the memory, which is how a mapping that lies last grows in place.
pub unsafe fn mmap(addr: *mut c_void, len: size_t, _prot: c_int, _flags: c_int, fd: c_int, _offset: off_t) -> *mut c_void {
    if fd != -1 || len == 0 {
        refused(EINVAL);
        return MAP_FAILED;
    }
    if !addr.is_null() && addr.addr() as u64 != end() {
        refused(ENOMEM);
        return MAP_FAILED;
    }
    if addr.is_null()
        && let Some(at) = FREE.with_borrow_mut(|free| free.take(len.div_ceil(PAGE)))
    {
        let at = (at * PAGE) as *mut u8;
        // SAFETY: these pages were given back whole, and no one else has them. A new mapping reads as zero.
        unsafe { at.write_bytes(0, len.div_ceil(PAGE) * PAGE) };
        return at.cast();
    }
    let before = core::arch::wasm32::memory_grow(0, len.div_ceil(PAGE));
    if before == usize::MAX {
        refused(ENOMEM);
        return MAP_FAILED;
    }
    // (in range: the memory grew, so it began below 4 GiB)
    (before * PAGE) as *mut c_void
}

/// The pages stay part of the linear memory, which cannot shrink. A later mapping gets them, filled with zeros.
pub unsafe fn munmap(addr: *mut c_void, len: size_t) -> c_int {
    FREE.with_borrow_mut(|free| free.give(addr.addr() / PAGE, len.div_ceil(PAGE)));
    0
}

/// Runs of pages that were given back: where each begins, and how long it is. No two touch.
struct Free(std::collections::BTreeMap<usize, usize>);

thread_local! {
    static FREE: std::cell::RefCell<Free> = const { std::cell::RefCell::new(Free(std::collections::BTreeMap::new())) };
}

impl Free {
    /// So many pages of the shortest run that has them.
    fn take(&mut self, pages: usize) -> Option<usize> {
        let fits = self.0.iter().filter(|it| *it.1 >= pages);
        let (&at, &len) = fits.min_by_key(|it| *it.1)?;
        self.0.remove(&at);
        if len > pages {
            self.0.insert(at + pages, len - pages);
        }
        Some(at)
    }

    fn give(&mut self, mut at: usize, mut pages: usize) {
        if let Some((&before, &len)) = self.0.range(..at).next_back()
            && before + len == at
        {
            self.0.remove(&before);
            (at, pages) = (before, len + pages);
        }
        if let Some(after) = self.0.remove(&(at + pages)) {
            pages += after;
        }
        self.0.insert(at, pages);
    }
}

/// Every page of the linear memory is readable and writable, so there is nothing to change.
pub unsafe fn mprotect(_addr: *mut c_void, _len: size_t, _prot: c_int) -> c_int {
    0
}

/// Advice may be ignored. The pages keep what they hold, as `MADV_FREE` allows.
pub unsafe fn madvise(_addr: *mut c_void, _len: size_t, _advice: c_int) -> c_int {
    0
}

/// The limit that both resources report: what is left of the memory planned for ([`planned`]),
/// and never less than a sixteenth of it. AnTT sizes its reservations to fit a part of it.
pub unsafe fn getrlimit(_resource: c_int, limit: *mut rlimit) -> c_int {
    let left = planned().saturating_sub(end()).max(planned() / 16);
    // SAFETY: the caller passes a struct to write to, as for libc's function.
    unsafe { *limit = rlimit { rlim_cur: left, rlim_max: left } };
    0
}

/// There are no signals: nothing is installed, and the handler that was there is the default one.
pub unsafe fn signal(_signal: c_int, _handler: sighandler_t) -> sighandler_t {
    SIG_DFL
}

/// With no signals to deliver, raising one ends the module as an abort does.
pub unsafe fn raise(_signal: c_int) -> c_int {
    std::process::abort()
}

/// There are no other processes.
pub unsafe fn kill(_pid: pid_t, _signal: c_int) -> c_int {
    refused(ESRCH);
    -1
}

/// There are no process groups, so no terminal has one in front.
pub unsafe fn tcgetpgrp(_fd: c_int) -> pid_t {
    refused(ENOTTY);
    -1
}

pub unsafe fn getpgrp() -> pid_t {
    0
}

/// `std`'s hasher with a seed that is always the same: on a log a run must do the same everywhere, and has no random
/// numbers. So whoever writes a text can choose names that fall on one place of a table. What that costs
/// is bounded by the limit on the run's work, which counts it as any other.
pub type RandomState = std::hash::BuildHasherDefault<std::hash::DefaultHasher>;
pub type HashMap<K, V, S = RandomState> = std::collections::HashMap<K, V, S>;
pub type HashSet<T, S = RandomState> = std::collections::HashSet<T, S>;
