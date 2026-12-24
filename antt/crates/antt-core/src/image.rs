// SPDX-License-Identifier: Apache-2.0
// Not part of upstream AnTT.

//! The same checker with two entries, for a module whose memory is kept in between. [`load`] checks a library and
//! leaves it in memory. Whoever runs that once can keep the module with that memory, and begin every [`check`] there.
//!
//! In between nothing is open and no time is kept: both take an archive's bytes, and options in the command's words.
//! A session serves one check, whether it passes or not, so that no check sees what another one brought. A refusal has
//! no words here: the command `antt-core`, given both archives, finds them.

use crate::direct::{self, All, Fell, Here};
use crate::{Asked, Begun, Failed, asked_in, before, begin, built_in, files, one_line, only_offered, only_the_librarys, say, tell};
use antt_terms::store::{ResourceLimitExceeded, catch_resource_limit};
use antt_terms::{Globals, StackBudget};
use antt_text::door;
use antt_text::door::client::Client;
use antt_text::words::in_words;
use std::cell::RefCell;
use std::collections::BTreeSet;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;

struct Loaded {
    asked: Asked,
    g: Globals,
    kernel: Box<dyn door::Kernel>,
    all: All<'static>,
    here: Here,
    missing: files::Missing,
}

thread_local! {
    static LOADED: RefCell<Option<Loaded>> = const { RefCell::new(None) };
}

fn why(fell: Fell) -> Failed {
    match fell {
        Fell::Said((1, _)) | Fell::Opened => (1, "refused".into()),
        Fell::Said(why) | Fell::Crowded(why) | Fell::Full(why) => why,
    }
}

/// Has the kernel check all that came since it last did. No proof is held back: a later input may open it.
fn check_new(it: &mut Loaded) -> Result<(), Failed> {
    let how = direct::How {
        busy: &it.asked.busy,
        kernel: &*it.kernel,
        whole: false,
        limits: it.g.limits(),
        threads: 1,
        later: false,
        last: false,
    };
    let (met, _) = it.all.check(&how).map_err(why)?;
    match met.first() {
        None => Ok(()),
        Some((_, said)) => Err((3, format!("not checked: {}", one_line(said)))),
    }
}

/// Reads an archive, drops its raw bytes before running the kernel, and has its modules checked.
fn take(it: &mut Loaded, name: &str, number: usize, mut bytes: Vec<u8>) -> Result<(), Failed> {
    let name: &'static str = name.to_string().leak();
    let input = {
        let read = |take: &mut dyn FnMut(_, _) -> _| files::members(Path::new(name), bytes.as_slice(), take);
        Box::leak(Box::new(files::input_of(name, 1, &mut it.missing, read)?))
    };
    // Free the raw archive buffer before the kernel allocates verification tables (zeroed so image snapshots stay clean).
    bytes.fill(0);
    std::hint::black_box(&bytes);
    drop(bytes);
    (it.all.add(1, number, &input.wholes())).ok_or((1, "refused".into()))?;
    only_offered(&it.asked, &it.all, number)?;
    check_new(it)?;
    say(input.line(false, 0))
}

fn begin_with(asked: Asked, bytes: Vec<u8>) -> Result<Loaded, Failed> {
    let stack = StackBudget::at_thread_entry(antt_terms::STACK_BYTES);
    let (g, _, kernel, _): Begun = begin(&asked, stack, "new", &[])?;
    let g = before(g, Client::of(Box::new(crate::Yes)));
    let (all, here, missing) = Default::default();
    let mut it = Loaded { asked, g, kernel, all, here, missing };
    let how = direct::How {
        busy: &it.asked.busy,
        kernel: &*it.kernel,
        whole: false,
        limits: it.g.limits(),
        threads: 1,
        later: false,
        last: false,
    };
    All::begin(&how).map_err(why)?;
    let (all, here) = (&mut it.all, &mut it.here);
    built_in::steps(&mut it.g, |g, step| match step {
        built_in::Step::Text(text) => {
            let (items, count) = all.encoded(g, here, text).ok_or_else(Fell::unread)?;
            let whole = [(String::new(), &*items.leak(), count, Vec::new())];
            all.add(1, 0, &whole).ok_or_else(Fell::unread)
        }
        built_in::Step::Bound(ext, op, to) => all.bind(&how, ext, op, to),
    })
    .map_err(why)?;
    all.check(&how).map_err(why)?;
    (all.inputs_begin(&mut it.g, here)).ok_or((1, "refused".into()))?;
    let name = it.asked.files[0].clone();
    take(&mut it, &name, 0, bytes)?;
    it.all.vouch(&std::mem::take(&mut it.asked.allowed));
    Ok(it)
}

/// The options that `check` takes: the others are settled once a library is there.
fn of_a_check(it: Asked) -> Result<Asked, Failed> {
    let numbers = [it.jobs, it.steps, it.bytes, it.stack, it.nodes, it.memory];
    if it.kernel.is_some() || it.natives.is_some() || it.offered.is_some() || numbers.iter().any(Option::is_some) || it.files.len() != 1 {
        let why = "a check takes a name, --proves, --show, --hashes and --allow-axioms; the rest is given with the library";
        return Err((2, why.into()));
    }
    if it.proves.is_empty() {
        let why = "a check has to say what is to be proved: --proves 'NAME : TYPE'";
        return Err((2, why.into()));
    }
    Ok(it)
}

fn finish(mut it: Loaded, asked: Asked, bytes: Vec<u8>) -> Result<(), Failed> {
    let offered = it.asked.offered.take();
    it.asked = Asked { offered, ..asked };
    let name = it.asked.files[0].clone();
    take(&mut it, &name, 1, bytes)?;
    let questions = it.all.encoded(&mut it.g, &mut it.here, &it.asked.questions());
    let (items, count) = questions.ok_or((1, "refused".into()))?;
    (it.all.add(1, 2, &[(String::new(), &*items.leak(), count, Vec::new())])).ok_or((1, "refused".into()))?;
    only_the_librarys(&it.asked, &it.all, 2)?;
    check_new(&mut it)?;
    let shown = Vec::from_iter(it.asked.shown.iter().filter_map(|name| it.all.definition(&it.g, name)));
    let axioms = it.all.axioms(&shown);
    (it.all.for_print(&mut it.g, &mut it.here, &axioms, &shown)).ok_or((1, "refused".into()))?;
    let found = (it.missing, [axioms, shown], BTreeSet::new());
    tell(&it.asked, (&it.g, &it.all, &it.here), found, None)
}

/// The exit status that the command would have, once `work` has ended.
fn ended(work: impl FnOnce() -> Result<(), Failed>) -> u8 {
    let limit = |it: &ResourceLimitExceeded| (3, in_words(it).to_string());
    let said = catch_unwind(AssertUnwindSafe(|| catch_resource_limit(work)));
    let said = match said {
        Ok(Ok(said)) => said,
        Ok(Err(it)) => Err(limit(&it)),
        Err(it) => Err(it.downcast_ref().map_or((1, "refused".into()), limit)),
    };
    match said {
        Ok(()) => 0,
        Err((status, why)) => {
            eprintln!("antt-core: {}", one_line(&why));
            status
        }
    }
}

/// Checks the library, and keeps it. What is missing or has no proof is told by the check.
///
/// The options are the command's words, with the library's name last. What `--allow-axioms` names here is the library's to answer for: theorems whose
/// proofs were checked before and left out. A check doesn't tell of them. Without `--offer` a check may name nothing of the library.
pub fn load(options: impl Iterator<Item = std::ffi::OsString>, bytes: &[u8]) -> u8 {
    load_owned(options, bytes.to_vec())
}

/// Same as [`load`], taking ownership of `bytes` so the raw archive buffer is zeroed and freed before kernel checking.
pub fn load_owned(options: impl Iterator<Item = std::ffi::OsString>, bytes: Vec<u8>) -> u8 {
    std::panic::set_hook(Box::new(|_| ()));
    LOADED.take();
    ended(|| {
        let mut asked = asked_in(&[], options)?;
        asked.offered.get_or_insert_default();
        LOADED.set(Some(begin_with(asked, bytes)?));
        say("loaded".into())
    })
}

/// Checks one archive over the library, and tells of both. The options are the command's words, with the archive's name last.
pub fn check(options: impl Iterator<Item = std::ffi::OsString>, bytes: &[u8]) -> u8 {
    check_owned(options, bytes.to_vec())
}

/// Same as [`check`], taking ownership of `bytes` so the raw archive buffer is zeroed and freed before kernel checking.
pub fn check_owned(options: impl Iterator<Item = std::ffi::OsString>, bytes: Vec<u8>) -> u8 {
    ended(|| {
        let nothing = (2, "no library is loaded, or it has served a check".into());
        let it = LOADED.take().ok_or(nothing)?;
        finish(it, of_a_check(asked_in(&[], options)?)?, bytes)
    })
}
