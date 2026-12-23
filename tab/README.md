# rattle-tab

Rattle's proof checker, in your browser.

**Try it: https://yacinealloul.github.io/rattle-tab/**

![The page after a 4 was changed into a 5: AnTT rejects the proof and says why](docs/rejected.jpg)

[Rattle](https://github.com/anthropics/rattle) is Anthropic's Rust-like, dependently typed language
for programs that are verified end to end, released as a research preview. Its contracts and proofs
are written in AnTT, a proof assistant written in Rust that ships in the same repository. rattle-tab
is AnTT compiled to WebAssembly, behind a page with an editor: you paste a proof, and AnTT accepts
or rejects it on your machine. The page is a set of static files. No server takes part.

This is an unofficial port. It is not affiliated with Anthropic.

## What it is, and what it is not

- It is a port of upstream's `antt` command-line program: its parser, its elaborator, its tactics
  and the kernel that `antt check` uses. It is built from `anthropics/rattle` at commit `3237c14`
  with [one patch](patches/antt-wasm32.patch) that adds 351 lines and removes 16.
- The page runs `antt check --no-cache -j 1 FILE` over an in-memory copy of AnTT's standard library
  (`antt/lib`) and of upstream's primer. It lays out what antt prints, and keeps the text as antt
  printed it one click away.
- Upstream has two kernels. `antt check` trusts the fast one, and so does this page. The slow one,
  which upstream verified with Aeneas, is what `antt-core` rechecks with; that recheck is not part
  of the page.
- It carries one part of Rattle and leaves the rest out. It does not compile Rattle programs: the
  Rattle compiler, its program logic and the x86 model are not part of the page.
- It is not audited. Upstream says of itself that it is a research preview and "not security
  audited". A port adds its own risk: read [What the port changes](#what-the-port-changes) before you
  rely on a verdict from it.

## Does it give the same answers as the native build?

This is the claim that matters, so it is tested, and you can rerun the test yourself.

AnTT ships with fixtures whose verdict is pinned: files that must be accepted, and files that must be
rejected, each for a stated reason. Each one is checked by a native build and by the WebAssembly
build of the same sources. "Identical" means the same exit status, the same standard output and the
same standard error, byte for byte.

| Where the WebAssembly build ran | Files | Identical to native |
| --- | ---: | ---: |
| Node 26, with Node's own WASI: core-language fixtures | 2,293 | 2,293 |
| Node 26, with Node's own WASI: surface-language fixtures | 2,074 | 2,069 |
| Chrome 159, with the page's own system layer: core-language fixtures and the 30 modules of AnTT's library | 2,323 | 2,323 |
| Chrome 159, with the page's own system layer: surface-language fixtures | 2,074 | 2,068 |

Of the 2,293 core fixtures, 1,177 must be rejected. Both builds reject every one of them, each for
the reason its header pins. Of the 1,116 that must be accepted, both builds accept 1,014. The other
102 declare or rest on axioms, which `antt check` refuses unless they are named on the command line
or in a project file, and both builds refuse them in the same words.

The surface fixtures that are not identical (5 under Node, 6 in Chrome) did not get a different
verdict: they got none. They nest deeper than the engine's call stack allows, the engine stops the
module, and the page reports that as "Could not run" (see [Limits](#limits)). Wherever both builds
reached a verdict, it was the same verdict, in the same words.

The native side is a build for arm64 macOS, on an Apple M3 Pro. The browser runs were made on the
same machine. Other browsers and other systems have not been tested.

To repeat the browser test, open
[verify.html](https://yacinealloul.github.io/rattle-tab/verify.html) and press "Run the
comparison". It checks every file on your machine against the recorded native answers. With the
surface fixtures included, the whole run took 41 seconds on that M3 Pro, four checks at a time. To
make your own native answers, run `scripts/verify.sh`.

## Build it yourself

You need git, [rustup](https://rustup.rs), Node, bash and about 4 GB of disk, in a path without
spaces. The build has been run with Node 26 on macOS (arm64) only.

```sh
git clone https://github.com/yacinealloul/rattle-tab
cd rattle-tab
./scripts/build.sh     # about 5 minutes on an M3 Pro
python3 -m http.server 8377 --bind 127.0.0.1 --directory site
```

Then open http://127.0.0.1:8377/.

`scripts/build.sh` fetches `anthropics/rattle` at the pinned commit, checks it out without its
compiler, its x86 model and its Mathlib translation (which the checker does not need), applies the
patch, installs the Rust toolchain that upstream pins, builds `antt` for `wasm32-wasip1`, and
assembles `site/`: the page, the module, the proof sources it reads and the license notices.

The build writes the module's SHA-256 to `site/antt.wasm.sha256`, and
[verify.html](https://yacinealloul.github.io/rattle-tab/verify.html) shows the SHA-256 of the
module that the site serves:
`c5625f0f9fa450c1910dc11796171b05f846fbec2e23ddf738ab0dbcf53d3f12`. The build does not depend on
the folder it runs in: at an earlier commit, a fresh clone built in another folder of the same Mac
gave the module that the site then served, byte for byte, and the same page files. A build on
another system is not expected to match: upstream stamps the build with the compiler's host, among
other things.

```sh
./scripts/verify.sh        # about 20 minutes: native build, both comparisons, reference answers
./scripts/stack-probe.sh   # what a stack overflow does (see below)
./scripts/unit-tests.sh    # upstream's unit tests of the memory code (see below)
```

`scripts/verify.sh` builds the native `antt` from the same patched sources, runs both builds on
every fixture under Node, and writes the native answers that `verify.html` compares against.

## The page

- **Paste and it checks.** A pasted proof is checked at once, and an edited one when the typing
  pauses. From the first keystroke until the new answer arrives, the old answer is dimmed: a verdict
  is never left standing as if it were about a text it was not computed for.
- **"Accepted" fails closed.** The page shows it only when antt exits with status 0 and antt's own
  summary line for the file counts at least one declaration, none rejected and none with a hole. A
  stopped worker, a trap or a missing summary line is never shown as a verdict.
- **Each check is a fresh instance.** The page starts a worker with a new WebAssembly instance for
  every check and ends it afterwards. A running check can be stopped.
- **Links carry the proof.** "Copy link" puts the text, compressed, in the fragment of the address.
  A browser does not send a fragment to the server, so this site never sees a shared proof;
  whoever carries the link can read it. A page opened from such a link says so.
- **Characters that hide.** Zero-width characters and those that change the direction of writing can
  make a text read as something other than what it says. The editor marks them and the page says
  where they are. (antt refuses some of them by itself.)
- **No network.** The checker's system layer, `web/wasi.js`, gives the module files in memory and
  nothing else: no network call and no access to real files.

## How the port works

AnTT is a Unix program: it maps memory, starts threads and runs its kernel on a thread with a 1 GiB
stack. The patch teaches it to live in one WebAssembly instance instead.

- **One thread.** Two of upstream's threads carry the check itself: the one with the large stack,
  and the one that the work runs on while a watchdog looks at memory. The port runs that work in
  place. Every other thread is a helper that upstream already does without when the system refuses
  to start one, and this target always refuses. `-j 1` asks for none.
- **Memory.** A small crate (`antt-wasm-sys`) stands in for the libc calls that WebAssembly lacks.
  `mmap` hands out fresh pages at the end of the linear memory, which arrive zeroed. `munmap`,
  `mprotect` and `madvise` do nothing: memory is never given back within a run. Ending the worker
  after each check gives it all back.
- **Address space.** AnTT sizes its stores from the address-space limit that the system reports. The
  port reports what is left of 1 GiB, and never less than 64 MiB, so the stores fit a 32-bit
  address space.
- **Panics unwind.** The kernel refuses to be built with `panic=abort`, because it reports a limit
  by unwinding. The standard library is rebuilt with unwinding panics (`-Z build-std`), which
  compile to WebAssembly exception handling.
- **Stack.** The module gets a 64 MiB stack, placed first in its memory, so that running off its end
  runs off the memory itself and traps, where the default layout would let it write over the
  module's data. The memory is capped at 2 GiB, so the addresses just below 4 GiB, where such a
  pointer would land, never exist.
- **System calls.** `web/wasi.js` is a small WASI preview 1 host over an in-memory file tree.
- **Overflow checks stay on**, as upstream requires of anyone who embeds AnTT.

## What the port changes

A proof checker is only worth what its verdicts are worth, so here is every change in the port that
I know could bear on one.

- **Guard pages are gone.** Upstream reserves address space with no access rights and opens it as
  it grows, so a write past the end of a store faults. In WebAssembly every page of the memory is
  readable and writable. AnTT's own bounds checks still run; the fault that backed them up does not.
- **Mappings at a chosen address.** On 64-bit systems upstream places its stores at chosen addresses
  so that they can grow where they are. At 32 bits it does not ask: each store is mapped whole, and
  smaller. The shim grants such a request only at the very end of the memory and refuses it
  anywhere else, never placing a mapping somewhere other than where it was asked for.
- **The kernel's stack budget is 60 MiB**, where upstream has 1 GiB: the linker's 64 MiB less room
  for the frames above the kernel.
- **Stack overflow ends the run.** The checker catches panics, so a stack overflow must never look
  like one. `tests/stack-probe` tests that on three cases, built with the checker's flags: an
  ordinary panic is caught, while running out of the engine's call stack or of the module's own
  stack ends the run without reaching the code after it and without running the destructor of a
  value it cuts through. It was run under Node 26 and in Chrome 159. It is a test of those cases in
  those engines, not a proof for every way a stack can run out.
- **No watchdog thread.** Upstream watches the whole process's memory from a second thread. Here
  the work runs alone. The step limit is unchanged. Memory limits are met sooner than natively,
  because a 32-bit target gets smaller stores (see [Limits](#limits)).
- **No signal handlers.** Natively, antt turns an abort for want of memory into a message and an
  exit status. There are no signals here, so such an abort is a trap, which the page reports as
  "Could not run".
- **The allocator** is wasi-libc's, where upstream links mimalloc.
- **Exit unwinds.** Leaving the program is an exception thrown through the module by the page's
  system layer, so destructors that a native exit skips may run.
- **Folder identity.** Where upstream tells that a folder is still the same one by its device and
  inode numbers, the port compares the times at which it was made and changed, because Rust's
  standard library offers no inode number on this target.
- **Reads at a position in a file** are done by moving the file's cursor and putting it back, since
  the target has no positional read.
- **Constants for what a browser does not have.** The process id is the constant 1; antt uses it
  only in the names of temporary files.
- **The cache is off.** `--no-cache` makes antt elaborate and check everything in the run, so no
  verdict rests on files written earlier.
- **Two compile-time assertions on the size of a type** apply to 64-bit targets only. Upstream's
  comments give memory use and nesting depth as their purpose.
- **The source stamp leaves out path-remapping flags.** Upstream's build script hashes the compiler
  flags into a stamp that keys its cache. The stamp now skips `--remap-path-prefix`, which names
  folders of the machine that builds, so that the module does not depend on where it was built.

### Upstream's unit tests

`scripts/unit-tests.sh` builds upstream's own tests of the three crates that hold the checker's
memory code (`antt-appendvec`, `antt-judge` and `antt-values`) for WebAssembly, and runs each test
alone in a fresh instance under Node. Of 137 tests, 74 pass. 47 start threads, which this build
does not have, and 4 are `should_panic` tests that Rust's test harness skips on this target.

None of the other 12 failures is a wrong verdict. Eleven want more room than this build has. One
asks for 8 GiB of address space. Three fill the memory by opening hundreds of sessions in one run.
Four meet one of the kernel's own limits where the native build has room (long numerals and texts,
deep contexts). Three cannot create their store of 2^20 words at all at 32 bits, so their bodies
never run; one of those compares the arithmetic of `antt-values` with num-bigint, and the same
test of `antt-judge` passes. The twelfth overflows a 32-bit `usize` in the test's own arithmetic.
The script knows the 12 by name and fails if that list changes.

## Limits

- **Browsers.** The module uses WebAssembly's current exception handling, and the page uses module
  workers, `DecompressionStream` and the CSS function `light-dark()`. It has been tried in Chrome
  159 on macOS and nowhere else. In an older browser the page says which part is missing where it
  can tell.
- **Deep proofs.** Chrome gives WebAssembly about 1 MB of call stack (other engines differ); native
  AnTT runs its kernel on a 1 GiB stack. A proof that nests very deeply stops with "Could not run".
  Of upstream's 2,074 surface fixtures, 5 do under Node 26 and 6 in Chrome 159.
- **Long proofs.** With 32-bit addresses AnTT has far less room than natively, so a large proof
  meets a resource limit sooner. antt then says that it could not tell (exit status 3), and the page
  shows "Could not tell", not a verdict.
- **Memory.** A check takes about 1 to 1.5 GiB of address space on upstream's fixtures, and can
  take up to the cap of 2 GiB. Phones and 32-bit browsers may refuse it; the page has not been
  tried on a phone. With a smaller plan some checks stop at a limit sooner, so the page keeps
  1 GiB.
- **One thread.** Large projects, such as upstream's Mathlib translation, are out of reach in
  practice and have not been tried.
- **One command.** The page offers `antt check` on one file. Other subcommands have not been tried
  here, and some start threads. The file layer does what that command needs: a few of its calls
  are simpler than a real system's (lexical `..`, no waiting in `poll_oneoff`).
- **Download.** The module is 61 MB, 17 MB compressed. A visit fetches it once, and a check fetches
  nothing.
- **Not maintained upstream.** Rattle is a research preview pinned here at one commit.

## An experiment: a Rattle program compiled with AnTT alone

The page checks proofs. It does not compile Rattle, and nothing in this section is part of the
page. It records how far the rest was taken on 19 December 2026, in measurements.

Upstream bootstraps its compiler from AnTT. Its script `rattle/reference/stage0/stage0.sh` takes
Rattle source to an x86-64 Linux executable with nothing but AnTT, Bash and the GNU tools: the
front end and the backend are AnTT terms, and every step is one run of `antt`.
[`rattle-stage0.yml`](.github/workflows/rattle-stage0.yml) runs that script as it is on a GitHub
Linux runner (4 cores, 16 GB), for the two programs in [`experiments/stage0`](experiments/stage0),
and then runs what it built:

| Program | Library | Runs of `antt` | Time | Largest run | Executable | Exit status |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| `gcd`, Euclid's algorithm in ten lines | upstream's `core` | 721 | 13 min 11 s | 4.05 GiB | 106,496 bytes | 21, as it should be |
| `twenty-one`, a `main` that returns 21 | a `core` with nothing in it | 33 | 1 min 56 s | 1.22 GiB | 28,672 bytes | 21, as it should be |

What that says about doing it in a tab:

- **With upstream's `core`, not in this build.** One run takes 4.05 GiB, and resolving the names
  of the ten-line program itself takes 3.4 GiB, because it loads all of `core`'s. A 32-bit
  WebAssembly memory ends at 4 GiB, and this build's at 2.
- **Without a library, most of it runs, and not all of it.** No run for `twenty-one` takes more than
  1.3 GiB natively. The module that the page serves still cannot make them: it never gives memory
  back within a run, and loading Rattle's front end, 385 modules of AnTT, uses it up (7,211 of its
  7,289 declarations are admitted before it does). With an experimental change that reuses freed
  memory ([`memory-reuse.diff`](experiments/stage0/memory-reuse.diff), which is not in the patch
  and not on the page), the module loads the whole front end. Under Node 26 it was then given the
  32 runs of that compile, with the proof check skipped: 22 gave the native output byte for byte
  and 3 checks passed. Of the other 7, 5 ran out of memory (the module's limit is 2 GiB), the check
  of the compiled program nested deeper than the engine's call stack, and one has no native output
  kept to compare with. So a tab does not compile even this program today.
- **What is missing for a tab:** the seven runs above, which means memory and stack that this
  32-bit build does not have; the memory change itself, checked as the rest of the port is; the
  script's own work between the runs (Bash and awk), written again for the page; and a way to run
  the result, which is an x86-64 Linux executable. A tab cannot run one without an emulator.
- **On a Mac.** With bash, gawk, sed, findutils, grep and diffutils built from GNU's sources, and
  Homebrew's coreutils, upstream's script, with its proof check skipped, built `twenty-one` on an
  arm64 Mac in 2 min 22 s. The
  executable is the one from the Linux runner, byte for byte
  (SHA-256 `4658efcc4496e3ff6872c3230ad7e811faf738ff0c8f285a91c918ffd993e71c`). macOS cannot
  run it.

Stage 0 proves nothing about the program: it has to be called with `--unproved`, and upstream's
README for it lists what it does not check.

## Layout

```
patches/antt-wasm32.patch   the port, as one patch against anthropics/rattle
web/                        the page: the editor, the verdict, the worker and the WASI host
examples/play/              the proof the page opens on
scripts/                    build.sh, verify.sh, stack-probe.sh, unit-tests.sh, deploy.sh
tools/                      what the scripts call: packing, comparison, license collection
tests/stack-probe/          the stack-overflow test
.github/workflows/          verify.yml and rattle-stage0.yml, both started by hand, on Linux
experiments/stage0/         the experiment below
docs/                       the picture above
```

## License

Apache-2.0, like Rattle. The patch is a derivative work of Rattle, Copyright 2026 Anthropic PBC; see
[NOTICE](NOTICE). The built site carries, under `licenses/`, the licenses and notices of Rattle, of
the projects that AnTT follows, of the crates that antt depends on, and of the Rust standard library
with the crates it is built from. wasi-libc is linked too; the site names it and links to its
repository without carrying a copy of its notices.
