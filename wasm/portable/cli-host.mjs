#!/usr/bin/env node
// Portable POSIX/CLI host for running Rattle-compiled WebAssembly compiler and CLI binaries
// (such as `rattle-bootstrap.wasm` built via `BACKEND=wasm stage0.sh`) on any CPU architecture
// (x86-64, ARM64, macOS, Linux) without requiring an x86-64 Linux host binary.
//
// Translates Rattle's Linux x86-64 `host.2` system calls to Node's `node:fs` / `process` APIs
// while keeping `host.3`..`host.5` (`maps`/`unmaps`/`moves`) bounded and unsigned-u64 normalized.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const PAGE = 65536;
const MAX_PAGES = 32768; // 2 GiB cap for compiler workloads
const MAX_BYTES = BigInt(MAX_PAGES) * BigInt(PAGE);

const u64 = (n) => BigInt.asUintN(64, n);

// Linux x86-64 errno constants (negated on return)
const ENOENT = -2n;
const EBADF = -9n;
const EACCES = -13n;
const EFAULT = -14n;
const EEXIST = -17n;
const ENOTDIR = -20n;
const EISDIR = -21n;
const EINVAL = -22n;
const ENOTTY = -25n;
const ENOSYS = -38n;

const ERRNO_MAP = {
  ENOENT, EBADF, EACCES, EFAULT, EEXIST, ENOTDIR, EISDIR, EINVAL, ENOTTY, ENOSYS,
  EPERM: -1n, ENOMEM: -12n, ENOTEMPTY: -39n, ELOOP: -40n,
};

function mapErrno(err) {
  return ERRNO_MAP[err?.code] ?? EINVAL;
}

// Linux x86-64 open(2) flags
const O_WRONLY = 0o1;
const O_RDWR = 0o2;
const O_CREAT = 0o100;
const O_EXCL = 0o200;
const O_TRUNC = 0o1000;
const O_APPEND = 0o2000;
const AT_FDCWD = 0xffffff9cn; // -100 as u32/i64 low 32 bits

function linuxOpenFlags(flags) {
  const f = Number(flags & 0xffffffffn);
  let out = 0;
  const acc = f & 3;
  if (acc === O_WRONLY) out |= fs.constants.O_WRONLY;
  else if (acc === O_RDWR) out |= fs.constants.O_RDWR;
  else out |= fs.constants.O_RDONLY;
  if (f & O_CREAT) out |= fs.constants.O_CREAT;
  if (f & O_EXCL) out |= fs.constants.O_EXCL;
  if (f & O_TRUNC) out |= fs.constants.O_TRUNC;
  if (f & O_APPEND) out |= fs.constants.O_APPEND;
  return out;
}

class HostExit extends Error {
  constructor(status, kind = 'exited') {
    super(`${kind} ${status}`);
    this.status = status;
    this.kind = kind;
  }
}

/**
 * Write Linux x86-64 `struct stat` (144 bytes) into `view` at `offset`.
 */
function writeLinuxStat(view, offset, st) {
  if (offset < 0 || offset + 144 > view.byteLength) return false;
  for (let i = 0; i < 144; i++) view.setUint8(offset + i, 0);
  view.setBigUint64(offset + 0, BigInt(st.dev ?? 0), true);      // st_dev
  view.setBigUint64(offset + 8, BigInt(st.ino ?? 0), true);      // st_ino
  view.setBigUint64(offset + 16, BigInt(st.nlink ?? 1), true);   // st_nlink
  view.setUint32(offset + 24, Number(st.mode ?? 0), true);       // st_mode
  view.setUint32(offset + 28, Number(st.uid ?? 0), true);        // st_uid
  view.setUint32(offset + 32, Number(st.gid ?? 0), true);        // st_gid
  view.setBigUint64(offset + 40, BigInt(st.rdev ?? 0), true);    // st_rdev
  view.setBigInt64(offset + 48, BigInt(st.size ?? 0), true);     // st_size
  view.setBigInt64(offset + 56, BigInt(st.blksize ?? 4096), true); // st_blksize
  view.setBigInt64(offset + 64, BigInt(st.blocks ?? 0), true);   // st_blocks
  const writeTs = (off, ms) => {
    const ns = BigInt(Math.trunc(ms)) * 1_000_000n;
    view.setBigInt64(off, ns / 1_000_000_000n, true);
    view.setBigInt64(off + 8, ns % 1_000_000_000n, true);
  };
  writeTs(offset + 72, st.atimeMs ?? 0);
  writeTs(offset + 88, st.mtimeMs ?? 0);
  writeTs(offset + 104, st.ctimeMs ?? 0);
  return true;
}

/**
 * Run a compiled Rattle CLI `.wasm` module with full POSIX file I/O and CLI arguments.
 *
 * @param {WebAssembly.Module} module
 * @param {{ initialPages?: number, cwd?: string, stdin?: Uint8Array, onStdout?: (b: Uint8Array) => void, onStderr?: (b: Uint8Array) => void }} options
 * @returns {{ kind: 'exited' | 'overflowed' | 'panicked' | 'trapped', status: number, stdout: Uint8Array, stderr: Uint8Array }}
 */
export function runRattleCli(module, options = {}) {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const stdin = options.stdin ?? new Uint8Array(0);
  let stdinOff = 0;
  const stdoutChunks = [];
  const stderrChunks = [];

  const fnExports = WebAssembly.Module.exports(module)
    .filter((e) => e.kind === 'function' && /^f\d+$/.test(e.name))
    .map((e) => ({ name: e.name, index: Number(e.name.slice(1)) }));
  if (fnExports.length === 0) throw new Error('module exports no f<N> entry');
  fnExports.sort((a, b) => b.index - a.index);
  const entry = fnExports[0].name;

  const initialPages = options.initialPages ?? probePages(module);
  const memory = new WebAssembly.Memory({ initial: initialPages, maximum: MAX_PAGES });

  // File descriptor table: guest fd -> { hostFd, path, offset }
  const fds = new Map();
  let nextFd = 3;

  const mapPages = (rawSize) => {
    const size = u64(rawSize);
    if (size > MAX_BYTES) return 0;
    const old = memory.buffer.byteLength / PAGE;
    const more = Math.ceil(Number(size) / PAGE);
    if (old === 0 || old + more > MAX_PAGES) return 0;
    if (more > 0) memory.grow(more);
    return old * PAGE;
  };

  const readCString = (addr) => {
    const buf = new Uint8Array(memory.buffer);
    const start = Number(addr);
    if (start < 0 || start >= buf.length) return null;
    let end = start;
    while (end < buf.length && buf[end] !== 0) end++;
    return new TextDecoder().decode(buf.subarray(start, end));
  };

  const resolveAt = (dirfd, relPath) => {
    if (relPath === null) return null;
    if (path.isAbsolute(relPath)) return relPath;
    if ((dirfd & 0xffffffffn) === AT_FDCWD) return path.resolve(cwd, relPath);
    const dir = fds.get(Number(dirfd));
    if (!dir) return null;
    return path.resolve(dir.path, relPath);
  };

  let clockNs = 0n;
  const closeAll = () => {
    for (const entry of fds.values()) {
      try { fs.closeSync(entry.hostFd); } catch {}
    }
    fds.clear();
  };

  const host = {
    m: memory,
    0: () => { throw new HostExit(70, 'overflowed'); },
    1: () => { throw new HostExit(134, 'panicked'); },
    2: (rawNum, rawA0, rawA1, rawA2, rawA3, rawA4, rawA5) => {
      const num = u64(rawNum);
      const a0 = u64(rawA0), a1 = u64(rawA1), a2 = u64(rawA2), a3 = u64(rawA3);
      const buf = new Uint8Array(memory.buffer);
      const view = new DataView(memory.buffer);
      try {
        switch (num) {
          case 0n: { // read(fd, buf, count)
            const fd = Number(a0), addr = Number(a1), count = Number(a2);
            if (addr < 0 || addr + count > buf.length) return EFAULT;
            if (fd === 0) {
              const n = Math.min(count, stdin.length - stdinOff);
              buf.set(stdin.subarray(stdinOff, stdinOff + n), addr);
              stdinOff += n;
              return BigInt(n);
            }
            const f = fds.get(fd);
            if (!f) return EBADF;
            const n = fs.readSync(f.hostFd, buf, addr, count, f.offset);
            f.offset += n;
            return BigInt(n);
          }
          case 1n: { // write(fd, buf, count)
            const fd = Number(a0), addr = Number(a1), count = Number(a2);
            if (addr < 0 || addr + count > buf.length) return EFAULT;
            const slice = buf.subarray(addr, addr + count).slice();
            if (fd === 1) {
              stdoutChunks.push(slice);
              options.onStdout?.(slice);
              return BigInt(count);
            }
            if (fd === 2) {
              stderrChunks.push(slice);
              options.onStderr?.(slice);
              return BigInt(count);
            }
            const f = fds.get(fd);
            if (!f) return EBADF;
            const n = fs.writeSync(f.hostFd, slice, 0, slice.length, f.offset);
            f.offset += n;
            return BigInt(n);
          }
          case 2n: { // open(path, flags, mode)
            const p = resolveAt(AT_FDCWD, readCString(a0));
            if (!p) return EFAULT;
            const hostFd = fs.openSync(p, linuxOpenFlags(a1), Number(a2 & 0o777n) || 0o644);
            const fd = nextFd++;
            fds.set(fd, { hostFd, path: p, offset: 0 });
            return BigInt(fd);
          }
          case 3n: { // close(fd)
            const fd = Number(a0);
            const f = fds.get(fd);
            if (!f) return EBADF;
            fs.closeSync(f.hostFd);
            fds.delete(fd);
            return 0n;
          }
          case 4n: // stat(path, statbuf)
          case 6n: { // lstat(path, statbuf)
            const p = resolveAt(AT_FDCWD, readCString(a0));
            if (!p) return EFAULT;
            const st = num === 6n ? fs.lstatSync(p) : fs.statSync(p);
            return writeLinuxStat(view, Number(a1), st) ? 0n : EFAULT;
          }
          case 5n: { // fstat(fd, statbuf)
            const f = fds.get(Number(a0));
            if (!f) return EBADF;
            const st = fs.fstatSync(f.hostFd);
            return writeLinuxStat(view, Number(a1), st) ? 0n : EFAULT;
          }
          case 8n: { // lseek(fd, offset, whence)
            const f = fds.get(Number(a0));
            if (!f) return EBADF;
            const off = BigInt.asIntN(64, rawA1);
            const whence = Number(a2);
            const size = fs.fstatSync(f.hostFd).size;
            const next = whence === 0 ? Number(off) : whence === 1 ? f.offset + Number(off) : whence === 2 ? size + Number(off) : -1;
            if (next < 0) return EINVAL;
            f.offset = next;
            return BigInt(next);
          }
          case 16n: // ioctl
            return ENOTTY;
          case 17n: { // pread64(fd, buf, count, offset)
            const f = fds.get(Number(a0)), addr = Number(a1), count = Number(a2), off = Number(a3);
            if (!f) return EBADF;
            if (addr < 0 || addr + count > buf.length) return EFAULT;
            return BigInt(fs.readSync(f.hostFd, buf, addr, count, off));
          }
          case 18n: { // pwrite64(fd, buf, count, offset)
            const f = fds.get(Number(a0)), addr = Number(a1), count = Number(a2), off = Number(a3);
            if (!f) return EBADF;
            if (addr < 0 || addr + count > buf.length) return EFAULT;
            return BigInt(fs.writeSync(f.hostFd, buf, addr, count, off));
          }
          case 35n: { // nanosleep(req, rem)
            const sec = view.getBigInt64(Number(a0), true);
            const nsec = view.getBigInt64(Number(a0) + 8, true);
            clockNs += sec * 1_000_000_000n + nsec;
            return 0n;
          }
          case 39n: // getpid
          case 186n: // gettid
            return 1n;
          case 77n: { // ftruncate(fd, len)
            const f = fds.get(Number(a0));
            if (!f) return EBADF;
            fs.ftruncateSync(f.hostFd, Number(a1));
            return 0n;
          }
          case 79n: { // getcwd(buf, size)
            const encoded = new TextEncoder().encode(cwd + '\0');
            const addr = Number(a0), size = Number(a1);
            if (encoded.length > size || addr + encoded.length > buf.length) return EINVAL;
            buf.set(encoded, addr);
            return BigInt(encoded.length);
          }
          case 83n: { // mkdir(path, mode)
            const p = resolveAt(AT_FDCWD, readCString(a0));
            if (!p) return EFAULT;
            fs.mkdirSync(p, { mode: Number(a1 & 0o777n) || 0o755 });
            return 0n;
          }
          case 87n: { // unlink(path)
            const p = resolveAt(AT_FDCWD, readCString(a0));
            if (!p) return EFAULT;
            fs.unlinkSync(p);
            return 0n;
          }
          case 82n: { // rename(old, new)
            const oldP = resolveAt(AT_FDCWD, readCString(a0));
            const newP = resolveAt(AT_FDCWD, readCString(a1));
            if (!oldP || !newP) return EFAULT;
            fs.renameSync(oldP, newP);
            return 0n;
          }
          case 204n: { // sched_getaffinity(pid, cpusetsize, mask) -> 1 CPU
            const addr = Number(a2), size = Number(a1);
            if (size < 1 || addr + size > buf.length) return EINVAL;
            buf.fill(0, addr, addr + size);
            buf[addr] = 1;
            return BigInt(Math.min(size, 8));
          }
          case 228n: { // clock_gettime(clk, tp)
            const addr = Number(a1);
            if (addr + 16 > buf.length) return EFAULT;
            view.setBigInt64(addr, clockNs / 1_000_000_000n, true);
            view.setBigInt64(addr + 8, clockNs % 1_000_000_000n, true);
            return 0n;
          }
          case 229n: { // clock_getres
            const addr = Number(a1);
            if (addr !== 0 && addr + 16 <= buf.length) {
              view.setBigInt64(addr, 0n, true);
              view.setBigInt64(addr + 8, 1n, true);
            }
            return 0n;
          }
          case 231n: // exit_group(status)
          case 60n:  // exit(status)
            throw new HostExit(Number(a0 & 255n), 'exited');
          case 257n: { // openat(dirfd, path, flags, mode)
            const p = resolveAt(a0, readCString(a1));
            if (!p) return EFAULT;
            const hostFd = fs.openSync(p, linuxOpenFlags(a2), Number(a3 & 0o777n) || 0o644);
            const fd = nextFd++;
            fds.set(fd, { hostFd, path: p, offset: 0 });
            return BigInt(fd);
          }
          case 258n: { // mkdirat(dirfd, path, mode)
            const p = resolveAt(a0, readCString(a1));
            if (!p) return EFAULT;
            fs.mkdirSync(p, { mode: Number(a2 & 0o777n) || 0o755 });
            return 0n;
          }
          case 262n: { // newfstatat(dirfd, path, statbuf, flags)
            const p = resolveAt(a0, readCString(a1));
            if (!p) return EFAULT;
            const noFollow = Number(a3 & 0x100n) !== 0;
            const st = noFollow ? fs.lstatSync(p) : fs.statSync(p);
            return writeLinuxStat(view, Number(a2), st) ? 0n : EFAULT;
          }
          case 263n: { // unlinkat(dirfd, path, flags)
            const p = resolveAt(a0, readCString(a1));
            if (!p) return EFAULT;
            if (Number(a2 & 0x200n) !== 0) fs.rmdirSync(p);
            else fs.unlinkSync(p);
            return 0n;
          }
          case 318n: { // getrandom(buf, len, flags)
            const addr = Number(a0), len = Number(a1);
            if (addr < 0 || addr + len > buf.length) return EFAULT;
            crypto.randomFillSync(buf, addr, len);
            return BigInt(len);
          }
          case 4294967296n: { // report(addr, len) -> stderr
            const addr = Number(a0), len = Number(a1);
            if (addr < 0 || addr + len > buf.length) return EFAULT;
            const slice = buf.subarray(addr, addr + len).slice();
            stderrChunks.push(slice);
            options.onStderr?.(slice);
            return BigInt(len);
          }
          default:
            return ENOSYS;
        }
      } catch (err) {
        if (err instanceof HostExit) throw err;
        return mapErrno(err);
      }
    },
    3: (size) => BigInt(mapPages(size)),
    4: () => 0n,
    5: (rawAddr, rawSize, rawNewSize) => {
      const address = u64(rawAddr), size = u64(rawSize), newSize = u64(rawNewSize);
      const start = mapPages(newSize);
      if (start) {
        const kept = Math.min(Number(size), Number(newSize));
        const from = address >= BigInt(start) ? start : Number(address);
        const end = Math.min(from + kept, start);
        if (end > from) new Uint8Array(memory.buffer).copyWithin(start, from, end);
      }
      return BigInt(start);
    },
  };

  let kind = 'exited', status = 0;
  try {
    const instance = new WebAssembly.Instance(module, { host });
    instance.exports[entry]();
  } catch (err) {
    if (err instanceof HostExit) {
      kind = err.kind;
      status = err.status;
    } else if (err instanceof WebAssembly.RuntimeError || err instanceof RangeError) {
      kind = 'trapped';
      status = 1;
    } else {
      closeAll();
      throw err;
    }
  } finally {
    closeAll();
  }

  return {
    kind,
    status,
    stdout: Buffer.concat(stdoutChunks),
    stderr: Buffer.concat(stderrChunks),
  };
}

function probePages(module) {
  const imports = WebAssembly.Module.imports(module).filter((i) => i.kind === 'function');
  const stubs = Object.fromEntries(imports.map((i) => [i.name, () => 0n]));
  for (let pages = 1; pages <= MAX_PAGES; pages *= 2) {
    try {
      new WebAssembly.Instance(module, { host: { ...stubs, m: new WebAssembly.Memory({ initial: pages, maximum: MAX_PAGES }) } });
      // Binary search exact min pages in (pages/2, pages]
      let lo = pages === 1 ? 1 : pages / 2 + 1, hi = pages;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        try {
          new WebAssembly.Instance(module, { host: { ...stubs, m: new WebAssembly.Memory({ initial: mid, maximum: MAX_PAGES }) } });
          hi = mid;
        } catch {
          lo = mid + 1;
        }
      }
      return lo;
    } catch (err) {
      if (!(err instanceof WebAssembly.LinkError)) throw err;
    }
  }
  throw new Error(`module requests more than ${MAX_PAGES} pages`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , wasmPath] = process.argv;
  if (!wasmPath) {
    console.error('usage: cli-host.mjs MODULE.wasm');
    process.exit(2);
  }
  const mod = new WebAssembly.Module(fs.readFileSync(wasmPath));
  const stdin = process.stdin.isTTY ? new Uint8Array(0) : fs.readFileSync(0);
  const res = runRattleCli(mod, {
    stdin,
    onStdout: (b) => process.stdout.write(b),
    onStderr: (b) => process.stderr.write(b),
  });
  process.exit(res.status);
}
