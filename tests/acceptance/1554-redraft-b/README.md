# Blind redraft b of #1554, criterion 1: a region's count holds across fresh processes at load

`#1554.ca0647f1`: "A fixed region run 200 times in each of 5 fresh processes, at load above the cores, gives medians
within 0.5%, in Rust and in Node. A planted reader backed by CPU time fails"

## What I read

- Issue #1554, as saved verbatim for this job.
- `docs/technical-design.md`: "How we know version 0 works" (Wrong programs, Dogfooding, Criteria to tests), AGENTS.md
  and GLOSSARY.md.
- The base commit `ab5d4841`, which has no region reader: `crates/deep-cpu-time` (`thread_ns`, `process_ns`, its
  README), `scripts/benchmark.mjs` (`counterBuild`, `judgeInstructions`), `scripts/perf.mjs`, `scripts/count-children.c`,
  `scripts/lanes-lists.mjs` (`lane.json`), `scripts/alone-lint.mjs`, `scripts/wait-ratchet.mjs`, and
  `tests/acceptance/1832/README.md` ("The line form"), `1015-redraft-4609/` and `1292/` for shape.

No other draft of this criterion was read.

## Surfaces, and the readings where the issue leaves a choice

The issue names "a Rust reader and a small Node-API addon that count a thread's instructions", and says a read that
fails or returns 0 is missing. It names no crate, module or function, so this draft fixes them:

1. **Rust:** `crates/deep-cpu-time` exports `pub fn thread_instructions() -> Option<u64>`, the calling thread's
   instructions so far, `None` when missing. The crate already holds the thread's and the process's CPU clocks, std
   only, so the thread's own count sits beside them. The test builds a scratch binary (outside the workspace, with
   `deep-cpu-time` by path, `cargo build --release --offline` run from the checkout so its toolchain applies) that reads
   the count before and after a fixed region.
2. **Node:** `scripts/thread-instructions.mjs` exports `threadInstructions()`, backed by the addon, returning the calling
   thread's count as a number or a bigint, and `null`, `undefined` or 0 when missing. Each fresh process is
   `node --input-type=module -e <program>` importing it by its file URL; the module builds or loads its addon itself,
   as `scripts/benchmark.mjs` builds `count-children.c`.

Further readings:

- **A fixed region:** a 64-bit xorshift run 1,500,000 times in Rust and a 32-bit one run 1,500,000 times in Node, about
  10M instructions each (the issue measured a 9.66M region in Node), same input every time, no allocation. Each run is
  `read; region; read`, the count the difference. Node warms the region 100 times before its 200 counted runs, so the
  counted ones run optimized code; Rust has no warm-up.
- **Medians within 0.5%:** the five processes' medians of their 200 counts, (largest - smallest) / smallest <= 0.005.
- **At load above the cores:** the 1-minute load average (`os.loadavg()[0]`) above `os.cpus().length` at the start and
  at the end of every one of the ten counted processes. The test makes the load itself: it starts twice the cores of
  `/bin/sh` loops (each ends when the test's process is gone) and keeps running the Rust program until the load passes
  the cores, at most five minutes, then counts. The spinners are killed by their PIDs when the test ends.
- **Fresh processes:** five of each, one after another, each a new process.
- **Platform:** the issue's reader is macOS's `thread_selfcounts`, so the test runs on macOS and is skipped elsewhere
  (a skip is not a pass).

## How to run it

On a Mac with the toolchain and `node_modules` in place, alone (it fills every core):

```sh
npx vitest run tests/acceptance/1554-redraft-b/
```

The test prints, under its ID, each side's five medians, their spread and the load at each process's start and end.

## Wrong programs

- **The merge base:** `crates/deep-cpu-time` has no `thread_instructions`, so the scratch program doesn't build and the
  test fails on that assertion before any load is made. `scripts/thread-instructions.mjs` doesn't exist either.
- **The twin `instructions-read-cpu-time`** (`twins.json`, under `#1554.ca0647f1`): one line edit of
  `crates/deep-cpu-time/src/lib.rs`. After the line `pub fn thread_instructions() -> Option<u64> {` it returns
  `Some(crate::thread_ns())` first, so the Rust reader is backed by the thread's CPU time. Every read is positive and
  rising, so the program runs, and the test fails at the spread: at load above the cores a region's CPU time follows
  the core it lands on and its clock, which is the issue's 15% wall time reading's cause too, so five processes'
  medians don't hold within 0.5%. The twin needs that line exactly once in the file as the change holds it (the
  function at the top level of the crate, one definition for all platforms); otherwise the lane reads it BLOCKED.

## What is not proven or not run

- Nothing here was run: no cargo, no suite, on this Mac by the drafting job's rules. tsc and the repo lints were run.
  The failure at the base and on the twin is argued above, not read.
- The twin covers the Rust reader only. A planted Node reader backed by CPU time would edit lines of an addon this
  draft can't see; the Node half is held by the merge base, where its module is missing.
- That the CPU-time twin's spread exceeds 0.5% at load is the issue's claim, unmeasured here; a quiet machine is
  never used, since the test makes its own load.
- Linux and Windows readers, the budget's region, the judge against the merge base and the report's columns are
  other criteria.
