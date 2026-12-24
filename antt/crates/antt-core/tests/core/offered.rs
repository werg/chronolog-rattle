// SPDX-License-Identifier: Apache-2.0
// Not part of upstream AnTT.

//! What a later input may name of an earlier one (`--offer`).

use super::*;

/// A module with a coin that it alone may make, and a sealed type.
const BANK: &str = "\
data \"Bank.Nat\" : Type 0 where
  \"Bank.zero\" : \"Bank.Nat\"
  \"Bank.suc\" : \"Bank.Nat\" → \"Bank.Nat\"

data \"Bank.Coin\" : Type 0 where
  \"Bank.mint\" : \"Bank.Nat\" → \"Bank.Coin\"

\"Bank.one\" : \"Bank.Coin\"
\"Bank.one\" = \"Bank.mint\" \"Bank.zero\"

symbol \"Bank.@{Note}\" ≤ ⊤

sealed \"Bank.Note\" : Sub (Type 0) [Υ \"Bank.@{Note}\" ↦ \"Bank.Nat\"]
";

#[test]
fn a_later_input_names_only_what_is_offered() {
    let dir = Scratch::new("offered");
    let bank = dir.put("bank.core.antt", BANK);
    let all = "Bank.Nat,Bank.zero,Bank.suc,Bank.Coin,Bank.one,Bank.Note";
    let ends = |offered: &[&str], text: &str, status, words: &[&str]| {
        let sub = dir.put("sub.core.antt", text);
        for kernel in ["proved", "new", "both"] {
            super::ends(&[&["--kernel", kernel], offered, &[&bank, &sub]].concat(), status, words);
        }
    };
    let good = "\"S.pay\" : \"Bank.Coin\"\n\"S.pay\" = \"Bank.one\"\n\n\"S.again\" : \"Bank.Coin\"\n\"S.again\" = \"S.pay\"\n";
    let mints = "\"S.pay\" : \"Bank.Coin\"\n\"S.pay\" = \"Bank.mint\" (\"Bank.suc\" \"Bank.zero\")\n";
    let opens = "\"S.note\" : [Υ \"Bank.@{Note}\"] → \"Bank.Note\"\n\"S.note\" = λ [Υ \"Bank.@{Note}\"]. \"Bank.zero\"\n";
    let hides = "\"S.id\" : \"Bank.Coin\" → \"Bank.Coin\"\n\"S.id\" = λ c. let d : \"Bank.Coin\" = \"Bank.mint\" \"Bank.zero\" in c\n";
    for text in [good, mints, opens, hides] {
        ends(&[], text, 0, &["passed"]);
        ends(&["--offer", "Bank."], text, 0, &["passed"]);
        ends(&["--offer", "Ban"], text, 1, &["does not offer (--offer): \"Bank."]);
    }
    ends(&["--offer", all], good, 0, &["passed"]);
    ends(&["--offer", all], mints, 1, &["does not offer (--offer): \"Bank.mint\""]);
    ends(&["--offer", all], hides, 1, &["does not offer (--offer): \"Bank.mint\""]);
    ends(&["--offer", all], opens, 1, &["does not offer (--offer): \"Bank.@{Note}\""]);
}

/// The statement decides, and what its names stand for, not that the inputs were checked.
#[test]
fn what_is_proved_is_what_was_asked() {
    let dir = Scratch::new("proves");
    let bank = dir.put("bank.core.antt", BANK);
    let of = |text: &str| dir.put("sub.core.antt", text);
    let theorem = |name: &str, stated: &str| {
        format!("\"S.{name}\" : \"Bank.Coin\" → {stated}\n\"S.{name}\" = λ c. c\n")
    };
    let coin = "\"Bank.Coin\"";
    let asks = |asked: &str, more: &[&str], text: &str, status, words: &[&str]| {
        let sub = of(text);
        for kernel in ["proved", "new", "both"] {
            let args = [&["--kernel", kernel, "--proves", asked][..], more, &[&*bank, &*sub]].concat();
            super::ends(&args, status, words);
        }
    };
    let proves = |name: &str, text: &str, status, words: &[&str]| {
        asks(&format!("\"{name}\" : {coin} → {coin}"), &[], text, status, words)
    };
    let own = "\"S.mine\" : Type 0\n\"S.mine\" = \"Bank.Coin\"\n\n";
    proves("S.t", &theorem("t", coin), 0, &["passed"]);
    proves("S.u", &theorem("u", coin), 0, &["passed"]);
    proves("S.t", &format!("{own}{}", theorem("t", coin)), 0, &["passed"]);
    // (the same in other words, as the kernel sees it)
    proves("S.t", &format!("{own}{}", theorem("t", "\"S.mine\"")), 0, &["passed"]);
    proves("S.t", &theorem("u", coin), 1, &["`S.t` is not in scope"]);
    proves("S.t", "\"S.t\" : Type 1\n\"S.t\" = Type 0\n", 1, &["TypeMismatch"]);
    let axiom = "axiom \"S.t\" : \"Bank.Coin\" → \"Bank.Coin\"\n";
    proves("S.t", axiom, 1, &["these have no proof", "\"S.t\""]);
    proves("Bank.Coin", &theorem("t", coin), 1, &["TypeMismatch"]);
    // A submission could mean anything by a name of its own, so a statement may not have one, and an axiom that is allowed is the library's.
    let named = &format!("{own}{}", theorem("t", "\"S.mine\""));
    asks("\"S.t\" : \"Bank.Coin\" → \"S.mine\"", &[], named, 1, &["what the first input doesn't declare: \"S.mine\""]);
    let asked = format!("\"S.t\" : {coin} → {coin}");
    asks(&asked, &["--allow-axioms", "S.t"], axiom, 1, &["these have no proof", "\"S.t\""]);
    // the question itself can't be answered beforehand
    let before = format!("{}\n\"asked.0\" : Type 1\n\"asked.0\" = Type 0\n", theorem("t", coin));
    proves("S.t", &before, 1, &["asked.0"]);
    super::ends(&["--proves", "S.t", &bank], 2, &["takes 'NAME : TYPE'"]);
}

/// The two entries of a module: what a check may name is settled when the library is loaded, and it has to say what is to be proved.
#[test]
fn a_check_over_a_loaded_library() {
    use std::ffi::OsString;
    const SUB: &str = "\"S.pay\" : \"Bank.Coin\"\n\"S.pay\" = \"Bank.one\"\n";
    const MINTS: &str = "\"S.pay\" : \"Bank.Coin\"\n\"S.pay\" = \"Bank.mint\" \"Bank.zero\"\n";
    let words = |it: &str| Vec::from_iter(it.split(' ').map(OsString::from)).into_iter();
    let files = |sub| {
        let mut all = written(&[["Bank", BANK, ""], ["S", sub, ""]], Written::Alone).into_iter();
        let mut next = |name| archive(&[(name, &all.next().expect("two files"))]);
        (next("Bank.oantt/"), next("S.oantt/"))
    };
    let (bank, good) = files(SUB);
    let mints = files(MINTS).1;
    let dir = Scratch::new("entries");
    let asks = |name: &str, text: &str| format!("--proves @{} s.a", dir.put(name, text));
    let proves = asks("asked", "\"S.pay\" : \"Bank.Coin\"");
    let nobody = asks("nobody", "\"S.t\" : \"Bank.Coin\"");
    let another = asks("another", "\"S.pay\" : \"Bank.Nat\"");
    let ends = |loaded: &str, asked: &str, sub: &[u8]| {
        assert_eq!(antt_core::image::load(words(loaded), &bank), 0);
        let status = antt_core::image::check(words(asked), sub);
        // (a library serves one check)
        assert_eq!(antt_core::image::check(words(asked), sub), 2);
        status
    };
    let narrow = "--kernel new --offer Bank.Coin,Bank.one bank.a";
    let found = [
        ends(narrow, &proves, &good),
        ends(narrow, &proves, &mints),
        ends("--kernel new --offer Bank. bank.a", &proves, &mints),
        // nothing is offered
        ends("--kernel new bank.a", &proves, &good),
        ends(narrow, "s.a", &good),
        ends(narrow, &nobody, &good),
        ends(narrow, &another, &good),
        // what a caller may not settle
        ends(narrow, &format!("--offer Bank. {proves}"), &mints),
        ends(narrow, &proves, &good[..good.len() / 2]),
        ends(narrow, &proves, b""),
    ];
    drop(std::panic::take_hook());
    assert_eq!(found, [0, 1, 0, 1, 2, 1, 1, 2, 1, 1]);
}
