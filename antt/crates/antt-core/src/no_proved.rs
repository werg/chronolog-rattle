// SPDX-License-Identifier: Apache-2.0
// Not part of upstream AnTT.

//! In place of the proved kernel where addresses have 32 bits: its proof and its layout are for 64. There is none, so
//! nothing here can answer for it, and whoever asks for it is told so before.

#[derive(Default)]
pub struct Census {
    pub on_trust: usize,
    pub absent: usize,
    pub without_a_body: Vec<u32>,
}

#[derive(Clone)]
pub enum Kernel {}

pub enum Door {}

impl Kernel {
    pub fn open() -> Kernel {
        unreachable!("the proved kernel needs 64-bit addresses")
    }

    pub fn connect(&self) -> Door {
        match *self {}
    }

    pub fn census(&self, _: &[(u8, u32)]) -> Census {
        match *self {}
    }
}

impl Door {
    pub fn exchange(&mut self, _: &[u8], _: usize, _: &mut Vec<u8>) -> bool {
        match *self {}
    }
}

/// The other kernel's alone count.
pub fn operations(name: &str) -> Vec<&'static str> {
    antt_judge::operations(name)
}
