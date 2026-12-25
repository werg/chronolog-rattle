// SPDX-License-Identifier: Apache-2.0

//! antt-cut OUT.a --from PATH... --for PATH... [--all NAME.|NAME,...]: what checks over a library ask of it, and no more. A theorem of the library that
//! nothing opens stays as a statement; what nobody names is left out. The library has to have passed as a whole before; this shows nothing.
//!
//! antt-cut OUT.a --from PATH... --over PATH... --whole NAME,...: what these rest on, with every proof, but for the modules that `--over` has.
//!
//! antt-cut OUT.a --pack MODULE=ITEMS...: an archive of modules whose items `antt-core --write` has written.
//!
//! A PATH is a folder of checked files or an archive. What stays: all that `--for` names or `--all` lists (a name with a dot behind it: what a text may use of a module
//! and of those below), and all that this names. A seal's body stays if the seal does and a symbol that opens it, and one symbol may open several (`unfolding` in the source).

use antt_bytes::checksum::Xxh64;
use antt_bytes::cut::Keeps;
use antt_bytes::straight::{Declared, File, Told};
use antt_bytes::items::{itag, rtag};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::PathBuf;

struct Module<'a> {
    name: &'a str,
    lines: &'a str,
    file: File<'a>,
    size: usize,
}

/// The members of an archive, by the names that their files would have.
fn archive(bytes: Vec<u8>) -> Vec<(String, Vec<u8>)> {
    assert!(bytes.starts_with(b"!<arch>\n"), "no archive");
    let (mut at, mut names, mut all) = (8, &b""[..], Vec::new());
    while at < bytes.len() {
        let head = &bytes[at..at + 60];
        let size: usize = std::str::from_utf8(&head[48..58]).unwrap().trim().parse().unwrap();
        let body = &bytes[at + 60..at + 60 + size];
        at += 60 + size.next_multiple_of(2);
        let short = std::str::from_utf8(&head[..16]).unwrap().trim();
        if short == "//" {
            names = body;
            continue;
        }
        let name = match short.strip_prefix('/').and_then(|it| it.parse::<usize>().ok()) {
            Some(k) => names[k..].split(|b| *b == b'\n').next().unwrap(),
            None => short.as_bytes(),
        };
        all.push((String::from_utf8_lossy(name).trim_end_matches('/').to_string(), body.to_vec()));
    }
    all
}

/// The checked files at these paths, each module once; without those that `over` has if it is told, and without bytes if only the names count.
fn files_at(paths: &[String], over: &HashSet<String>, names_only: bool) -> Vec<(String, Vec<u8>)> {
    let (mut met, mut found, mut at) = (over.clone(), Vec::new(), Vec::<PathBuf>::new());
    for path in paths {
        let path = PathBuf::from(path);
        if !path.is_dir() {
            let its = archive(std::fs::read(&path).unwrap());
            found.extend(its.into_iter().filter(|it| met.insert(it.0.clone())));
            continue;
        }
        for folder in [path.clone(), path.join("long")].iter().filter(|it| it.is_dir()) {
            for it in std::fs::read_dir(folder).unwrap() {
                let it = it.unwrap().path();
                let name = it.file_name().unwrap().to_str().unwrap().to_string();
                if name.ends_with(".oantt") && met.insert(name.clone()) {
                    match names_only {
                        true => found.push((name, Vec::new())),
                        false => at.push(it),
                    }
                }
            }
        }
    }
    let read = in_parallel(&at, |it| (it.file_name().unwrap().to_str().unwrap().to_string(), std::fs::read(it).unwrap()));
    found.extend(read);
    found.sort_by(|a, b| a.0.cmp(&b.0));
    found
}

fn in_parallel<'a, A: Sync, B: Send>(all: &'a [A], one: impl Fn(&'a A) -> B + Sync) -> Vec<B> {
    let threads = std::thread::available_parallelism().map_or(1, |it| it.get());
    let parts = Vec::from_iter(all.chunks(all.len().div_ceil(8 * threads).max(1)));
    let next = std::sync::atomic::AtomicUsize::new(0);
    let work = || {
        let mut got = Vec::new();
        loop {
            let k = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let Some(its) = parts.get(k) else { return got };
            got.push((k, Vec::from_iter(its.iter().map(&one))));
        }
    };
    let mut got = std::thread::scope(|s| {
        let hands = Vec::from_iter((0..threads).map(|_| s.spawn(work)));
        Vec::from_iter(hands.into_iter().flat_map(|it| it.join().unwrap()))
    });
    got.sort_by_key(|it| it.0);
    got.into_iter().flat_map(|it| it.1).collect()
}

fn number(lines: &str, key: &str) -> usize {
    let its = lines.lines().find_map(|it| it.strip_prefix("--@ ")?.strip_prefix(key)?.strip_prefix(' '));
    its.unwrap_or_else(|| panic!("no {key}")).split(' ').next().unwrap().parse().unwrap()
}

fn module<'a>(bytes: &'a [u8]) -> Module<'a> {
    let end = bytes.windows(9).position(|it| it == b"\n--@ body").unwrap() + 1;
    let end = end + bytes[end..].iter().position(|b| *b == b'\n').unwrap() + 1;
    let lines = std::str::from_utf8(&bytes[..end]).unwrap();
    let body = &bytes[end..];
    let reads = lines.lines().find_map(|it| it.strip_prefix("--@ reads complete ")).map_or(0, |it| it.split(' ').nth(1).unwrap().parse().unwrap());
    let items = &body[..body.len() - reads - number(lines, "shows") - number(lines, "directory")];
    let name = lines.lines().find_map(|it| it.strip_prefix("--@ module ")).unwrap();
    Module { name, lines, file: File::read(items).expect(name), size: bytes.len() }
}

/// What other modules may unfold of this one, by its interface.
fn unfoldable<'a>(it: &Module<'a>) -> HashSet<&'a str> {
    let exports = it.lines.lines().find_map(|it| it.strip_prefix("--@ interface ")).unwrap_or_default();
    let each = exports.split("\"spelling\":\"").skip(1).filter_map(|it| it.split_once('"'));
    each.filter(|it| it.1.starts_with(",\"unfoldable\":true")).map(|it| it.0).collect()
}

/// A checked file: these lines of its head, and its items.
fn file(head: &str, count: usize, items: &[u8]) -> Vec<u8> {
    let mut lines = format!("{head}--@ items {count}\n--@ directory 0\n--@ shows 0\n--@ reads incomplete\n");
    let last = format!("--@ body {}\n", items.len());
    let mut sum = Xxh64::new();
    [lines.as_bytes(), last.as_bytes(), items].iter().for_each(|it| sum.update(it));
    lines += &format!("--@ digest xxh64:{:016x}\n{last}", sum.finish());
    [lines.as_bytes(), items].concat()
}

fn write(out: &str, files: &[(String, Vec<u8>)]) {
    let member = |name: String, it: &[u8]| {
        let head = format!("{name:<16}{:<12}{:<6}{:<6}{:<8}{:<10}`\n", 0, 0, 0, 644, it.len());
        [head.as_bytes(), it, if it.len() % 2 == 1 { b"\n" } else { b"" }].concat()
    };
    let (mut names, mut members) = (String::new(), Vec::new());
    for (name, it) in files {
        members.extend(member(format!("/{}", names.len()), it));
        names += &format!("{name}.oantt/\n");
    }
    let whole = [b"!<arch>\n", &*member("//".into(), names.as_bytes()), &members].concat();
    println!("{out}: {} bytes", whole.len());
    std::fs::write(out, whole).unwrap();
}

fn main() {
    let mut words = std::env::args().skip(1);
    let (out, mut told, mut key) = (words.next().unwrap(), BTreeMap::<String, Vec<String>>::new(), String::new());
    for it in words {
        match it.strip_prefix("--") {
            Some(it) => {
                assert!(["from", "for", "over", "all", "whole", "pack"].contains(&it), "no option --{it}");
                key = it.to_string();
                told.entry(key.clone()).or_default();
            }
            None => told.get_mut(&key).expect("an option first").push(it),
        }
    }
    let of = |key: &str| told.get(key).cloned().unwrap_or_default();
    if told.contains_key("pack") {
        let files = of("pack").into_iter().map(|it| {
            let (name, path) = it.split_once('=').unwrap();
            let items = std::fs::read(path).unwrap();
            let count = File::read(&items).expect(name).items.len();
            let head = format!("--@ antt-checked 98\n--@ module {name}\n--@ natives nat char string\n--@ holes []\n");
            (name.to_string(), file(&head, count, &items))
        });
        return write(&out, &Vec::from_iter(files));
    }
    let listed = Vec::from_iter(of("all").iter().flat_map(|it| it.split(',')).map(String::from));
    let whole = told.contains_key("whole").then(|| of("whole").join(","));
    let over = files_at(&of("over"), &HashSet::new(), true).into_iter().map(|it| it.0).collect();
    let all = files_at(&of("from"), &over, false);
    let modules = in_parallel(&all, |it| module(&it.1));
    // the items by name, a data declaration by each of its sorts
    let mut by_name: HashMap<&str, (u32, u32)> = HashMap::new();
    for (m, it) in modules.iter().enumerate() {
        for (k, item) in it.file.items.iter().enumerate() {
            for (name, what) in &it.file.names[item.names.clone()] {
                if !matches!(what, Declared::Con(..)) {
                    by_name.insert(name, (m as u32, k as u32));
                }
            }
        }
    }
    // the seals by each symbol that opens them, and the other way round
    let mut opened: HashMap<&str, Vec<(u32, u32)>> = HashMap::new();
    let mut openers: HashMap<(u32, u32), Vec<&str>> = HashMap::new();
    let numbered = Vec::from_iter((0u32..).zip(&modules));
    for (by, it) in in_parallel(&numbered, |(m, it)| {
        let told = &mut Told::default();
        let seals = it.file.items.iter().enumerate().filter(|(_, item)| item.kind == itag::SEALED);
        let by = seals.flat_map(|(k, _)| {
            let its = it.file.opens(k, told).expect(it.name);
            its.into_iter().filter_map(move |at| {
                let &(tag, a, _) = it.file.refs.get(at as usize)?;
                let name = if tag >= rtag::LOCAL_DEF { it.file.names[it.file.items[a as usize].names.start].0 } else { it.file.strings[a as usize] };
                Some((name, (*m, k as u32)))
            })
        });
        Vec::from_iter(by)
    })
    .into_iter()
    .flatten()
    {
        opened.entry(by).or_default().push(it);
        openers.entry(it).or_default().push(by);
    }
    let is_kept = |kept: &BTreeMap<(u32, u32), Keeps>, symbol: &&str| by_name.get(symbol).is_some_and(|it| kept.contains_key(it));
    let mut kept: BTreeMap<(u32, u32), Keeps> = BTreeMap::new();
    let mut work: Vec<((u32, u32), Keeps)> = Vec::new();
    // each path by itself: two submissions under one law have modules of the same names
    for (_, bytes) in &of("for").chunks(1).flat_map(|it| files_at(it, &HashSet::new(), false)).collect::<Vec<_>>() {
        let m = module(bytes);
        for &(tag, a, _) in &m.file.refs {
            if tag < rtag::LOCAL_DEF && let Some(it) = by_name.get(m.file.strings[a as usize]) {
                work.push((*it, Keeps::Statement));
            }
        }
    }
    let named = work.len();
    let unfoldable = in_parallel(&modules, |it| unfoldable(it));
    for (name, it) in &by_name {
        // of what antt made itself (`f.@unfolding`, `f.@where.g`, `M.@{f}`) a text can only ask for the symbol of an unfoldable `f`, and that brings the body
        let own = match name.split_once(".@") {
            None => true,
            Some((_, made)) => made.strip_prefix('{').and_then(|it| it.strip_suffix('}')).is_some_and(|own| unfoldable[it.0 as usize].contains(own)),
        };
        if own && listed.iter().any(|by| name == by || by.ends_with('.') && name.starts_with(by)) {
            work.push((*it, Keeps::Statement));
        }
    }
    for name in whole.iter().flat_map(|it| it.split(',')) {
        work.push((*by_name.get(name).unwrap_or_else(|| panic!("no {name}")), Keeps::Whole));
    }
    println!("{named} references of the submissions, {} listed names", work.len() - named);
    let told = &mut Told::default();
    while let Some((it, keeps)) = work.pop() {
        let m = &modules[it.0 as usize];
        let item = &m.file.items[it.1 as usize];
        let name = m.file.names[item.names.start].0;
        // a seal's body is in an item of its own, and so is asked for by that item's name
        let is_open = || openers.get(&it).is_some_and(|by| by.iter().any(|by| is_kept(&kept, by)));
        let keeps = if item.kind == itag::SEALED && whole.is_none() && !is_open() { keeps } else { Keeps::Whole };
        if kept.get(&it).is_some_and(|its| *its >= keeps) {
            continue;
        }
        kept.insert(it, keeps);
        for at in m.file.named_in(it.1 as usize, keeps, told).expect(name) {
            let Some(&(tag, a, _)) = m.file.refs.get(at as usize) else { continue };
            if tag >= rtag::LOCAL_DEF {
                work.push(((it.0, a), Keeps::Statement));
            } else if let Some(it) = by_name.get(m.file.strings[a as usize]) {
                work.push((*it, Keeps::Statement));
            }
        }
        // whoever can name a symbol sees what it opens
        if item.kind == itag::SYMBOL {
            work.extend(opened.get(name).into_iter().flatten().filter(|it| kept.contains_key(it)).map(|it| (*it, Keeps::Whole)));
        }
    }
    // what a cut proof rests on is seen here for the last time
    let cut = Vec::from_iter(kept.iter().filter(|it| *it.1 == Keeps::Statement).map(|it| *it.0));
    let (mut below, mut met) = (cut.clone(), HashSet::new());
    while let Some(it) = below.pop() {
        if !met.insert(it) {
            continue;
        }
        let m = &modules[it.0 as usize];
        let item = &m.file.items[it.1 as usize];
        assert!(item.kind != itag::ASSUMED, "a proof rests on the axiom {}", m.file.names[item.names.start].0);
        for &at in &m.file.named[item.named.clone()] {
            let Some(&(tag, a, _)) = m.file.refs.get(at as usize) else { continue };
            if tag >= rtag::LOCAL_DEF {
                below.push((it.0, a));
            } else if let Some(it) = by_name.get(m.file.strings[a as usize]) {
                below.push(*it);
            }
        }
    }
    println!("the statements' {} proofs rest on {} items and no axiom", cut.len(), met.len());
    let names = cut.iter().map(|it| {
        let file = &modules[it.0 as usize].file;
        file.names[file.items[it.1 as usize].names.start].0
    });
    if whole.is_none() {
        std::fs::write(format!("{out}.statements"), Vec::from_iter(names).join(",")).unwrap();
    }
    let mut each: BTreeMap<u32, Vec<(usize, Keeps)>> = BTreeMap::new();
    let mut n = [0; 3];
    for (it, keeps) in &kept {
        each.entry(it.0).or_default().push((it.1 as usize, *keeps));
        let kind = modules[it.0 as usize].file.items[it.1 as usize].kind;
        n[if *keeps == Keeps::Statement { 0 } else { 1 + usize::from(kind != itag::DEF) }] += 1;
    }
    println!("{} modules of {}, {} statements alone, {} definitions, {} others", each.len(), modules.len(), n[0], n[1], n[2]);
    let mut by_library: BTreeMap<&str, (usize, usize, usize)> = BTreeMap::new();
    let mut files = Vec::new();
    for (m, keep) in &each {
        let m = &modules[*m as usize];
        let body = m.file.cut(keep, told).expect(m.name);
        File::read(&body).expect(m.name);
        let its = by_library.entry(m.name.split('.').next().unwrap()).or_default();
        *its = (its.0 + keep.len(), its.1 + body.len(), its.2 + m.size);
        let mut head = String::new();
        for line in m.lines.lines() {
            let mut its = line.split(' ').skip(1);
            let (key, of) = (its.next().unwrap(), its.next());
            if match key {
                "antt-checked" | "module" | "natives" | "holes" => true,
                "import" | "saw" => whole.is_none() && names_kept(&modules, &each, of.unwrap()),
                _ => false,
            } {
                head += &format!("{line}\n");
            }
        }
        files.push((m.name.to_string(), file(&head, keep.len(), &body)));
    }
    let mut its = Vec::from_iter(by_library);
    its.sort_by_key(|it| std::cmp::Reverse(it.1.1));
    let all: usize = its.iter().map(|it| it.1.1).sum();
    println!("{all} bytes of items");
    for (name, (n, size, before)) in its.iter().take(40) {
        println!("{size:>10} {n:>6} {before:>11} {name}");
    }
    write(&out, &files);
}

fn names_kept(modules: &[Module], each: &BTreeMap<u32, Vec<(usize, Keeps)>>, name: &str) -> bool {
    thread_local!(static ALL: std::cell::OnceCell<HashSet<String>> = const { std::cell::OnceCell::new() });
    ALL.with(|it| it.get_or_init(|| each.keys().map(|it| modules[*it as usize].name.to_string()).collect()).contains(name))
}
