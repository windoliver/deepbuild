# Blind redraft of #4393's speed tests for the owner's Dec 7 calls on AC2 and AC3

Written blind at base `578ef4044` (main) for two criteria of issue #4393 ("Deterministic multi-core CPU parallelism +
bytecode/SIMD deep-canvas::expr compiler"). No implementation was read or existed here. The implementing agent doesn't
edit these files (AGENTS.md, Proof). A person approves the swap.

The criteria as the issue now states them:

> `#4393.25f94f3b` Compiled bytecode `expr` evaluation is >= 1.8x faster scalar and >= 6x faster in `eval_batch` over
> 100k vertices than the `Box<Node>` AST walker, with identical `libm` point values and identical interval bounds across
> all 10,000 seeded expression cases (owner call, Dec 7: lowered from 4x and 10x to the measured speed)

> `#4393.9031447c` On the reference Macs, 10k-item scene3d build and `#1436` `chrome-fx@1` CPU interpreter checks speed
> up by >= 4x p50 on 8+ cores while respecting the core cap under machine leases (owner call, Dec 7: 10k-node graph
> layout left out of the 4x set; it stays in the thread-count invariance criterion)

## What replaces what

| First draft (`../4393/`) | Here |
|---|---|
| `ac2-bytecode.test.mjs`: "scalar bytecode is at least 4x and eval_batch at least 10x faster than the AST walker over 100,000 vertices" | `ac2-speed.test.mjs`: "scalar bytecode is at least 1.8x and eval_batch at least 6x faster than the AST walker over 100,000 vertices" |
| `ac2-bytecode.test.mjs`: "the merge base's AST walker timed against itself misses the 4x and 10x speedups in all five runs" | `ac2-speed.test.mjs`: "the merge base's AST walker timed against itself misses the 1.8x and 6x speedups in all five runs" |
| `ac3-speedup.test.mjs`, all three tests, and `measure.mjs`'s `TIMED_STAGES` with the graph layout | `ac3-speedup.test.mjs` and `measure.mjs` here: scene3d and chrome-fx only, plus a speed twin |

Stays where it is: `../4393/ac2-bytecode.test.mjs`'s equivalence test and its `rounds_to_nearest` twin (AC2's
unchanged half), `ac1-threads.test.mjs` (which keeps the graph layout) and `ac4-suites.test.mjs`. `../4393/` is not
modified. `scripts/lanes-lists.mjs` `redrafted` maps whole files, so until the person's swap the first draft's AC2
equivalence pair runs alone with

```sh
node --test --test-reporter=spec --test-name-pattern "seeded expression cases|rounding to nearest" tests/acceptance/4393/ac2-bytecode.test.mjs
```

Imported from `../4393/` unchanged: `helpers.mjs` (`ID`, `CORES`, `BINARIES`, `granted`, `builtProbe`, `ran`,
`threadEnv`, `FIELDS`, `VERTICES`, `scratch`, `writtenLines`, `lastJson`, `tail`), `stages.mjs` (`STAGES`,
`withBuilds`) and, through `builtProbe`, `probe/main.rs`. `../4393/measure.mjs` is a command, not a module (it exits
on import), so `measure.mjs` here is its copy cut to the two timed stages; `timing.mjs` runs it under a `timed` grant
and judges.

## What was read

AGENTS.md; issue #4393's body as it stands after the Dec 7 calls; the whole first draft at `fb15beef9` (README,
BASE-FAILURE.txt, TWINS-RUN.txt, every test, helper, stage and the probe); `scripts/benchmark.mjs` (`judgeLimit`,
`idleMark`, `idleSince`, `fingerprint`); `scripts/loads-lint.mjs`, `scripts/twins-lint.mjs`, `scripts/alone-lint.mjs`;
`../1015-redraft-4609/` for shape.

## Decisions where the first draft or the issue left a choice

- **loads and idle.** Every `judgeLimit` call gives `loads` (one `{ start, end }` per run, `os.loadavg()[0]` at the
  run's start and end) and `idle` (one reading per run, `idleMark()` before it, `idleSince(mark)` after). The first
  draft gave no `loads`; `node scripts/loads-lint.mjs` fails both of its calls.
- **AC3's idle counts the stage's own CPU as idle.** `idleSince` counts every busy core, the stage's own included. A
  run of ac3 times the stage on every core by design, so a correct pool leaves under one core idle and `judgeLimit`
  would call every run loaded: INCONCLUSIVE on every machine. Here a run's idle is `idleSince(mark)` plus the
  stage's own CPU time over the run (user + sys of both halves, from `/usr/bin/time -p`) divided by the run's wall
  time, capped at the cores: the cores the rest of the machine left idle. AC2's probe runs one thread, so its idle is
  `idleSince` as read.
- **AC2 times one thread.** The speedups are the compiler's against the walker, so both probes run at
  `DEEP_THREADS = 1`; the first draft ran them at every core, where a parallel `eval_batch` would pass on cores, not
  on bytecode. The owner's reading (1.95x and 6.4x, with pinned `libm` calls about 80% of `eval_batch` time) reads as
  one core's.
- **AC2's twin runs at the base.** The base probe builds in `before`, the change probe inside the speed test, so the
  walker-against-itself twin runs without the change; the first draft built both in `before` and the twin was
  cancelled at the base.
- **AC3's speed twin** is each stage at `DEEP_THREADS = 1` timed against itself (`measure.mjs stages against=1`): a
  pool held to one thread whatever `DEEP_THREADS` says, which is what the base does. It must read over a quarter in
  all five runs; it runs on any build.
- Unchanged from the first draft: five runs after a warm-up, the change's time at `DEEP_THREADS` = every core over its
  time at 1, whole process time, judged against 1/4; INCONCLUSIVE under 8 cores; the core cap read at
  `DEEP_THREADS = 4`, CPU over wall within 4 x 1.1, three runs a stage; `DEEP_THREADS_PLANT=ignores_core_cap` must
  break it; seven rounds after one of eight fields over 100,000 vertices for AC2; the criterion IDs.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:~/.cargo/bin:$PATH CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4393-redraft-speed/ac2-speed.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:~/.cargo/bin:$PATH CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4393-redraft-speed/ac3-speedup.test.mjs
```

Both need `../4393/` beside them. Builds go through the throttle with `--wait 60` (the imported `granted`); readings
through a `timed` grant. `lane.json` runs the folder alone.

## Outcomes

Only `judgeLimit`'s PASS passes a speed test; FAIL, INCONCLUSIVE (off a reference Mac, unfit, or a loaded run) and
BLOCKED fail it, each starting with its status. A binary that doesn't build blocks only its stage.

## At the base

`BASE-FAILURE.txt` holds one run of each file at `578ef4044`. The AC2 speed test is BLOCKED (no `eval_batch`); its
twin passes, the walker against itself reading about 1.0. The AC3 speed test reads FAIL on scene3d (about 1.0 against
0.25, on a machine `judgeLimit` read as fit); the chrome-fx stage is BLOCKED by main's own breakage in
`crates/deep-replica/src/chrome.rs`, as the first draft found, which also fails the AC3 speed twin and cap test,
whose scene3d readings hold (about 1.0 over a quarter; 1.0 core busy). The cap twin fails: the base has no plant.
