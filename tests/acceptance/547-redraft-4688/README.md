# Blind redraft of #547's fourth criterion: seeks into a recorded match, judged with idle cores

Criterion `#547.636c1d36`: "A recorded 72,000-step, 300-unit match at 30 Hz lands each of 20 seeded seeks within 2 s
on the reference Mac with keyframes under a 512 MiB cache budget; and a planted ring held to 64 MiB misses 2 s, naming
the seek". The whole criterion is in scope. Written blind (design: Dogfooding) for the #4688 batch, under the timing
rule of #4609 now on main: a run counts by the cores it left idle, and the one-minute load decides nothing.

## What was read

- Issue #547's body (saved verbatim), and #4609's body.
- In the export of main `98d8c9d0e`: `docs/technical-design.md` (How we know version 0 works, Dogfooding, the reference
  Macs), `docs/parallel-proof.md` 12a, `AGENTS.md`, `GLOSSARY.md`, `docs/canvas-primitives.md` (Logic: checkpoints and
  bake), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`), the
  `deep-logic` crate's surfaces (`src/main.rs`, `src/lib.rs` calls `check`, `open` with `cache: {dir, budget}`, `step`,
  `seek`; `src/keyframes.rs`; `src/planted.rs`; `src/piece/checks.rs` for `budget` and `checkpoint` defaults;
  `deep-canvas-sandbox`'s memory rule), `tests/acceptance/1832/README.md` (the line form), and the conventions of the
  suites `532`, `211`, `546-redraft-3442-pipelined`, `1406-redraft-4689`, `262-redraft-1830`. Nothing is imported from
  another suite.

## Run

Node 24, macOS (the timing verdicts count only on a reference Mac; elsewhere they skip as `INCONCLUSIVE`).

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 npx vitest run --root tests/acceptance/547-redraft-4688 --no-file-parallelism
npx tsc -p tests/acceptance/547-redraft-4688/tsconfig.json
```

The suite builds `deep-logic` itself in `beforeAll`: `cargo build --locked --release --bin deep-logic` in the checkout
(honoring `CARGO_TARGET_DIR`), then copies the binary to a temporary folder so a later build can't change it under the
timed runs. Release, because the criterion is a wall-clock limit on the reference Mac. No other build is needed: the
program is WebAssembly bytes encoded in `helpers.ts`, with no assembler. Each test opens its own `deep-logic` process
and stops it by its PID. The cache folders and the binary copy are deleted after the run. Expect roughly 1 to 3 minutes
for each 72,000-step recording and 1 to 3 minutes of timed seeks per test, after the build.

## The fixture

- One `logic@1` item, `match`, at `step_rate` 30, with 8 MiB of memory (`budget.memory` 8), fuel budget 10,000,000, a
  checkpoint every 60 steps in a ring of 64 MiB (`checkpoint: {every: 60, budget: 67108864}`, the default made
  explicit). It reads one slider, `order`, and writes `pos` (vec2 × 300) and `hp` (i32 × 300): each step it moves
  each of the 300 units from the step number and the last `order` value, and then runs a fixed 400,000-round
  integer loop, so each step costs a fixed and real amount of work and a seek's time grows with the steps it re-runs.
  The offsets of the read and the writes are read from `check`'s layout first, with a probe program.
- Recorded: the input track carries an `order` entry every 1,800 steps (one minute of play), seeded values in
  [-50, 50]; `open` gets it with `cache: {dir: <temp folder>, budget: 536870912}` and the session is played to step
  71,999 with `step` calls. My reading of "recorded match" is this: an input track recorded in advance and played whole
  before any seek, so every seek goes back into steps already played.
- The 20 seeks: distinct steps in [1, 71,999] from a mulberry32 generator seeded 547, in the order drawn. The straight
  run stops at each of them, so the full-state hash a straight run reaches there is known.

## What each test asserts

`#547.636c1d36 a recorded 72,000-step, 300-unit match at 30 Hz lands each of 20 seeded seeks within 2 s on the reference
Mac with keyframes under a 512 MiB cache budget`:

- On any machine: the cache folder holds keyframe files and at most 536,870,912 bytes after the recording; each seek
  answers `ok` with the straight run's `deep_hash` at its step; each seek's `from` is within 10 s of play (300 steps)
  of the step after its target, which is what keyframes are for (the issue's Scope: "a seek re-runs at most 10 s of
  steps").
- Timed, per seek: one warm-up seek (the one above), then five runs. A run is the seek repeated `n` times, `n` chosen
  from the warm-up so a run lasts at least 250 ms (the idle counters need over 100 ms), and its reading is the mean
  seek time. Each run has `idle` from `idleMark()` before and `idleSince()` after it, and `loads` `{start, end}`
  from `os.loadavg()[0]`. `judgeLimit({limit: 2000, runs, fingerprint: fingerprint(), loads, idle})` decides each seek.
- A FAIL on any seek fails the test, naming it. On a fit reference Mac (model, chip and memory one of `references`,
  mains, Low Power Mode off, thermal nominal, a macOS build) an INCONCLUSIVE seek whose five runs each left a core or
  more idle fails the test. Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`. Twenty PASS pass.

`#547.636c1d36 a planted ring held to 64 MiB, keyframes kept in it, misses 2 s on a seek of the recorded match, naming
the seek`:

- `deep-logic --planted keyframes_held_in_ring`, the plant this checkout names for the criterion: `open` ignores the
  cache, so the only states a seek can restore are the 64 MiB ring's. With 8 MiB whole checkpoints, the ring can hold
  under eight, so by step 72,000 its spacing has doubled many times and a seek re-runs thousands of steps.
- On any machine: each seek still lands on the straight run's `deep_hash` (the plant is slow, not wrong).
- Timed: the seeks are read in order of the steps they re-run, most first, each as above. The first FAIL passes the
  test and is named (`seek i of 20 (to step k, restored from step j)`). An INCONCLUSIVE on a fit reference Mac with every
  run a core or more idle fails it; off a fit Mac it skips as `INCONCLUSIVE` at once; one with a run under a core idle
  moves on to the next seek, and if no seek fails, the test skips as `INCONCLUSIVE`. If every seek reads PASS the test
  fails: the plant did not miss.

## The load is pinned

`helpers.ts` replaces `os.loadavg` with one that answers the core count plus 64 and calls
`module.syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported, so every `loads` reading is above the
cores. `os.cpus()` stays real, so `idle` is the machine's own. On main the load decides nothing and the verdicts are the
idle rule's.

## The twin

`twins/judge-reads-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: the three lines that turn `idle`
into reasons (missing idle, a run under one core) become a check on `loads`: INCONCLUSIVE when any run's start or end
load is at or above `cpus().length`, `idle` ignored. Under it, with the pinned load, every seek reads INCONCLUSIVE, so on
a fit reference Mac with idle cores both tests fail at their `expect` on the INCONCLUSIVE reading. Off a fit Mac they
skip, as on main.

## Choices the issue leaves open

- The program, its memory (8 MiB) and its per-step work are mine: the criterion fixes steps, units, rate, cache and
  ring budgets, not the step's cost. The work is sized so a keyframe seek (at most 300 steps) is far under 2 s and a
  seek from the thinned 64 MiB ring (thousands of steps) far over it; 30 whole keyframes of 8 MiB plus small page
  keyframes stay well under 512 MiB.
- "Within 2 s" is per seek, as the time from sending `seek` to its reply, judged with `judgeLimit` on five runs.
- "Naming the seek" is the test's output and failure text naming the seek's number, target step and restore step.
