# deep-panel-runtime

## What it is for

The runtime for agent-built panels (issue #4375). A panel's `main.js` runs in quickjs-ng v0.18.0, which is compiled once to WebAssembly with wasi-sdk 27 and translated ahead of time to C by wabt 1.0.42's wasm2c (`scripts/panel-guest.mjs`), so the app links it as signed code and maps no JIT page. The guest imports nothing. It reaches no network, file or program. Memory is bounds-checked, call depth is counted, and a fuel count on QuickJS's interrupt handler stops a loop. Each render comes back as `panel.tree@1`, a typed binary tree that `decode` reads and refuses when it is malformed. A focus move is granted only on a press serial newer than the last one granted.

`deep-panel-runtime bench` times a panel's updates for `tests/acceptance/4375/`, the panel fed #337's recorded quotes (`crates/deep-app/fixtures/quotes.json`) as the old host's `run` was.

## panel.tree@1

All numbers are little-endian. A tree is the magic `PTT1` (u32), the node count (u32), then the root node.

A node is a kind byte, which indexes `KINDS` in `src/lib.rs`, with the same order as `guest/prelude.js`:
- Kind 0 is text: a u32 byte length, then that many bytes of UTF-8.
- Any other kind is followed by a u16 op count. Each op is an op byte (an index into `OPS`), a tag byte, then a value: tag 0 is an f64, 1 is text, 2 is a byte flag, and 3 is a u32 handler index. A u16 child count and the children come last.

The guest refuses a tree over 1 MiB, more than 65,535 ops or children on one node, or deeper than 64. `decode` refuses any of these:
- an unknown kind, op or tag;
- a field cut short;
- bytes after the root;
- a node count that doesn't match.

## Where new code goes

- The guest's C entry points and the wire writer go in `guest/panel.c`; the `@deepbuild/panel` module goes in `guest/prelude.js`. After either changes, run `node scripts/panel-guest.mjs`, which regenerates `guest/panel.wasm2c.c.gz` and `guest/panel.wasm2c.h`. Never edit those two by hand.
- The trap boundary between Rust and the guest goes in `guest/host.c`.
- The safe API and the `panel.tree@1` decoder go in `src/lib.rs`; the command line in `src/main.rs`.

## What it may import

`deep-canvas-marks` for the look and contrast checks, `serde_json` for the bench's report, plus `cc` and `flate2` in the build script. It links wasm2c's runtime from `vendor/wasm2c` (Apache-2.0, `vendor/wasm2c/LICENSE`); QuickJS's MIT notice is `guest/LICENSE-quickjs`. It imports no GPUI crate.

## Deviations

- `guest/panel.wasm2c.c.gz` is checked in, gzipped from wasm2c's 16.9 MB of C, so a build needs neither wasi-sdk nor wabt.
- `guest/wasi.c` gives the guest's libc the five WASI calls it links, answering each in the guest itself, so the module imports nothing.
