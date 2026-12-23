// SPDX-License-Identifier: Apache-2.0
// Not part of upstream AnTT: added for the WebAssembly port.

//! Reads at a position in a file, for a target that lacks `std::os::unix::fs::FileExt`.
//! Unix's call leaves the file's cursor alone. This one moves it and puts it back, which is right
//! only where one thread reads the file. That holds on WebAssembly, where antt runs on one thread.

use std::fs::File;
use std::io::{Read as _, Seek as _, SeekFrom};

pub(crate) trait FileExt {
    fn read_exact_at(&self, to: &mut [u8], at: u64) -> std::io::Result<()>;
}

impl FileExt for File {
    fn read_exact_at(&self, to: &mut [u8], at: u64) -> std::io::Result<()> {
        let mut file = self;
        let before = file.stream_position()?;
        file.seek(SeekFrom::Start(at))?;
        let read = file.read_exact(to);
        file.seek(SeekFrom::Start(before))?;
        read
    }
}
