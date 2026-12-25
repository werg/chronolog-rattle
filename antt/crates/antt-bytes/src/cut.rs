// SPDX-License-Identifier: Apache-2.0
// Not part of upstream AnTT.

//! A file with only some of its items, and of some definitions the statement alone. What is left out is what no later check asks for: the proof of
//! a theorem that nothing opens. Whoever cuts a file has to know that the whole one was checked.

use crate::items::{MAGIC, itag, rtag, tag::*};
use crate::straight::{Below, File, Item, Meets, Met, Met::*, Told, node, signature};
use crate::wire::{Bytes, put};
use std::collections::BTreeMap;

/// How much of an item stays.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub enum Keeps {
    /// of a definition or a seal: the type of a reference to it
    Statement,
    Whole,
}

/// The references that some nodes hold, as in [`File::named`].
struct Names<'t>(&'t mut Vec<u32>, usize);

impl Meets for Names<'_> {
    fn met(&mut self, it: Met) -> Option<()> {
        match it {
            Reference(_, it) => self.0.push(it),
            Literal(extension, _) => self.0.push((self.1 + extension as usize) as u32),
            _ => {}
        }
        Some(())
    }
}

#[derive(Default)]
struct Table(BTreeMap<u32, u32>, Vec<u32>);

impl Table {
    fn place(&mut self, it: u32) -> u32 {
        let next = self.1.len() as u32;
        *self.0.entry(it).or_insert_with(|| {
            self.1.push(it);
            next
        })
    }
}

struct Cuts<'t> {
    out: &'t mut Vec<u8>,
    /// strings, levels and references by their numbers in the whole file
    tables: &'t mut [Table; 3],
    /// each node's place plus one
    places: &'t [u32],
    here: u32,
}

impl Meets for Cuts<'_> {
    fn met(&mut self, it: Met) -> Option<()> {
        let place = |k: u32| self.places[k as usize];
        let n = match it {
            Tag(tag) => return Some(self.out.push(tag)),
            Number(n) => return Some(put(self.out, n)),
            Child(back) => place(self.here) - place(self.here - back),
            Term(it) => place(it) - 1,
            Binder(it) | Label(it) | Text(it) => self.tables[0].place(it),
            Level(it) | Universe(it) => self.tables[1].place(it),
            Reference(_, it) => self.tables[2].place(it),
            Literal(extension, payload) => {
                let n = self.tables[0].place(extension);
                put(self.out, n);
                put(self.out, payload.len() as u64);
                return Some(self.out.extend(payload));
            }
            Declares(it, _) => self.tables[0].place(it),
        };
        Some(put(self.out, n))
    }
}

impl<'a> File<'a> {
    /// What opens seal `k`, `A [ψ ↦ u]`: the references that `ψ` holds.
    pub fn opens(&self, k: usize, told: &mut Told) -> Option<Vec<u32>> {
        let it = &self.items[k];
        self.lay_out(it, told)?;
        let (at, children) = told.begins[it.roots[0] as usize];
        (it.kind == itag::SEALED && self.bytes[at] & !OWN == SUBTY).then_some(())?;
        let (mut all, mut work) = (Vec::new(), vec![told.children[children + 1]]);
        while let Some(k) = work.pop() {
            let (at, children) = told.begins[k as usize];
            node(&mut Bytes(&self.bytes[at..]), &mut Names(&mut all, self.refs.len()))?;
            work.extend(&told.children[children..told.begins[k as usize + 1].1]);
        }
        Some(all)
    }

    /// The nodes to keep, each after its children, and the one that the type is.
    fn kept(&self, it: &Item, keeps: Keeps, told: &mut Told) -> Option<(Vec<u32>, u32)> {
        self.lay_out(it, told)?;
        let mut roots = Vec::new();
        let mut ty = it.roots[0];
        match (keeps, it.kind) {
            (_, itag::DATA | itag::RECORD) => {
                signature(&mut Bytes(&self.bytes[it.levels..]), &mut Below(&mut roots, 0), it.kind)?;
            }
            (Keeps::Statement, kind) => {
                // (of a sealed `A [ψ ↦ u]`: `A`)
                let (at, children) = told.begins[ty as usize];
                if kind == itag::SEALED {
                    (self.bytes[at] & !OWN == SUBTY).then_some(())?;
                    ty = told.children[children];
                }
                roots.push(ty);
            }
            _ => roots.extend(it.roots),
        }
        let (mut order, mut met) = (Vec::new(), vec![false; told.begins.len()]);
        let mut work = Vec::from_iter(roots.iter().rev().map(|&it| (it, false)));
        while let Some((k, below_it_done)) = work.pop() {
            if below_it_done {
                order.push(k);
            } else if !std::mem::replace(met.get_mut(k as usize)?, true) {
                work.push((k, true));
                let its = told.begins[k as usize].1..told.begins[k as usize + 1].1;
                work.extend(told.children[its].iter().map(|&it| (it, false)));
            }
        }
        Some((order, ty))
    }

    /// The references that stay with item `k`.
    pub fn named_in(&self, k: usize, keeps: Keeps, told: &mut Told) -> Option<Vec<u32>> {
        let it = &self.items[k];
        if keeps == Keeps::Whole {
            return Some(self.named[it.named.clone()].to_vec());
        }
        let (order, _) = self.kept(it, keeps, told)?;
        let mut all = Vec::new();
        for k in order {
            let b = &mut Bytes(&self.bytes[told.begins[k as usize].0..]);
            node(b, &mut Names(&mut all, self.refs.len()))?;
        }
        all.sort_unstable();
        all.dedup();
        Some(all)
    }

    /// The bytes of a file with these items, in the file's order. They may name none that is left out.
    pub fn cut(&self, keep: &[(usize, Keeps)], told: &mut Told) -> Option<Vec<u8>> {
        let mut tables = <[Table; 3]>::default();
        let mut body = Vec::new();
        for &(k, keeps) in keep {
            let it = &self.items[k];
            let is_def = !matches!(it.kind, itag::DATA | itag::RECORD);
            let whole = keeps == Keeps::Whole || !is_def;
            let (order, ty) = self.kept(it, keeps, told)?;
            let mut places = vec![0; told.begins.len()];
            (order.iter().zip(1..)).for_each(|(&it, place)| places[it as usize] = place);
            body.push(if whole { it.kind } else { itag::ASSUMED });
            let string = |name: &str| self.strings.iter().position(|it| *it == name);
            if is_def {
                let name = string(self.names[it.names.start].0)? as u32;
                put(&mut body, tables[0].place(name));
                let b = &mut Bytes(&self.bytes[it.levels..]);
                let n = b.small()?;
                put(&mut body, n);
                for _ in 0..n {
                    let at = tables[0].place(b.small()?);
                    put(&mut body, at);
                }
                put(&mut body, places[ty as usize]);
            }
            put(&mut body, order.len() as u64);
            let mut m = Cuts {
                out: &mut body,
                tables: &mut tables,
                places: &places,
                here: 0,
            };
            for &at in &order {
                m.here = at;
                node_as_written(&self.bytes[told.begins[at as usize].0..], &mut m)?;
            }
            if is_def {
                m.met(Term(ty))?;
                if whole && matches!(it.kind, itag::DEF | itag::SYMBOL) {
                    m.met(Term(it.roots[1]))?;
                }
            } else {
                signature_as_written(&self.bytes[it.levels..], &mut m, it.kind)?;
            }
        }
        // the references name items by their places, or by strings
        let mut refs = Vec::new();
        for &at in &tables[2].1.clone() {
            let (tag, a, b) = self.refs[at as usize];
            refs.push(tag);
            match tag {
                rtag::LOCAL_DEF.. => {
                    let place = keep.binary_search_by_key(&(a as usize), |it| it.0).ok()?;
                    put(&mut refs, place as u64);
                    if matches!(tag, rtag::LOCAL_SORT | rtag::LOCAL_CON) {
                        put(&mut refs, b);
                    }
                }
                _ => {
                    let at = tables[0].place(a);
                    put(&mut refs, at);
                    if tag == rtag::EXT_CON {
                        let at = tables[0].place(b);
                        put(&mut refs, at);
                    }
                }
            }
        }
        let mut out = MAGIC.to_vec();
        put(&mut out, tables[0].1.len() as u64);
        for &it in &tables[0].1 {
            let it = self.strings[it as usize].as_bytes();
            put(&mut out, it.len() as u64);
            out.extend(it);
        }
        put(&mut out, tables[1].1.len() as u64);
        for &it in &tables[1].1 {
            out.extend(self.levels[it as usize]);
        }
        put(&mut out, tables[2].1.len() as u64);
        out.extend(refs);
        put(&mut out, keep.len() as u64);
        out.extend(body);
        Some(out)
    }
}

/// A node with the tag that it has, [`OWN`] included.
fn node_as_written(bytes: &[u8], m: &mut Cuts) -> Option<()> {
    let at = m.out.len();
    node(&mut Bytes(bytes), m)?;
    m.out[at] = bytes[0];
    Some(())
}

/// A declaration in the order of the file. (The reader of a signature tells of it in the order of the wire.)
fn signature_as_written(bytes: &[u8], m: &mut Cuts, kind: u8) -> Option<()> {
    type Part = fn(&mut Bytes, &mut Cuts) -> Option<()>;
    fn list(b: &mut Bytes, m: &mut Cuts, one: Part) -> Option<()> {
        let n = b.small()?;
        m.met(Number(n.into()))?;
        (0..n).try_for_each(|_| one(b, m))
    }
    const TEXT: Part = |b, m| m.met(Text(b.small()?));
    const TERM: Part = |b, m| m.met(Term(b.small()?));
    const NUMBER: Part = |b, m| m.met(Number(b.small()?.into()));
    const TELE: Part = |b, m| list(b, m, |b, m| TEXT(b, m).and_then(|()| TERM(b, m)));
    let b = &mut Bytes(bytes);
    if kind == itag::RECORD {
        TEXT(b, m)?;
    }
    list(b, m, TEXT)?;
    m.met(Universe(b.small()?))?;
    TELE(b, m)?;
    if kind == itag::RECORD {
        return TELE(b, m);
    }
    list(b, m, |b, m| TEXT(b, m).and_then(|()| TELE(b, m)))?;
    list(b, m, |b, m| {
        TEXT(b, m)?;
        list(b, m, |b, m| {
            let kind = b.byte()?;
            m.met(Tag(kind))?;
            TEXT(b, m)?;
            if kind == itag::FIELD_EXT {
                return TERM(b, m);
            }
            TELE(b, m)?;
            NUMBER(b, m)?;
            list(b, m, TERM)
        })?;
        NUMBER(b, m)?;
        list(b, m, TERM)?;
        list(b, m, TEXT)?;
        list(b, m, |b, m| TERM(b, m).and_then(|()| TERM(b, m)))
    })
}
