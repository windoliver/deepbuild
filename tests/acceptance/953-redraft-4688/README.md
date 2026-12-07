# #953, criterion `#953.7fa9a285`: the timed half, redrafted blind under the timing rule of #4609

Written blind from issue #953's saved body, issue #4609's body (the timing rule on main), the design and the base
commit `98d8c9d0e`. No implementation branch, pull request or earlier draft of #953's tests was read; the tests of #953
are not in the export this was written in.

The criterion has two halves. This suite proves only the one judged by time: "2,000 total reads a step over a 500-node
tree stay under the casual class's step ceiling, measured in the scheduled budget window on a reference Mac". The
planted library half ("fails one of its fixtures, or the pack is refused, naming the interface") is tested elsewhere.

## What was read

- Issue #953 (whole) and issue #4609 (whole); then, on the coordinator's follow-up, issue #546's body (whole), the
  issue whose ceiling the criterion names.
- `docs/technical-design.md`: How we know version 0 works; the budget rows of the verdict table.
- `docs/canvas-primitives.md`: Budget classes (the class table), Logic: work across steps (the step ceiling and its
  formula), Logic: library interfaces.
- `docs/parallel-proof.md` section 12a, `AGENTS.md`, `GLOSSARY.md`.
- For call shapes only: `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`,
  `references`), `scripts/modslib-pack.mjs` (the driver program's script format and the catalog layout),
  `packs/modslib-1.0.0/pack.json`, `crates/deep-logic/src/{main,lib,live,budget,first_party,links}.rs`,
  `crates/deep-show/src/kinds/replies.rs`, `crates/deep-logic/metering.json`, `crates/deep-logic/src/piece/checks.rs` (the default class), and the suites
  `tests/acceptance/{190,1255,546-redraft-3442-table,959-redraft-3442,1832,4609}` (nothing imported from them).

## What the test does

`step-ceiling.test.ts`, one test, `#953.7fa9a285`:

1. **The ceiling.** `deep-show run` answers `deep_kinds` op `step_ceilings` (#546's table); the test reads the
   `figure` class's 60 Hz ceiling on `app` (see the reading of "the casual class" below). The time limit is that
   ceiling in fuel × the app's ns per fuel unit that `deep-logic`'s `about` reports (the slowest reading in the
   metering record, the one the ceiling itself divides by), in ms. With the record's one reading (0.25 ns per fuel
   unit) the figure ceiling is the fuel budget's cap, 10,000,000, so the limit is 2.5 ms. A table without that entry
   fails the test: before #546's ceiling exists it is never PASS.
2. **The work.** `deep-logic`'s `first_party` gives the first-party pack declaring `mods.lib@1`, its one reference
   library (`mods.tree@1.0.0`), and that library's own fixture, whose program is the pack's script driver and whose
   assets include the catalog table (`table.layout@1`). The test builds one piece, seed 953, class `figure`, one logic
   item `mods` at the default 60 Hz linking the reference library by its own name, its `budget.fuel` the ceiling itself
   (the item's default is 1,000,000, which the first step's 500 attaches and 2,000 reads pass), so a step past the
   ceiling traps `fuel` and fails the test, with a script of its own:
   - step 0 attaches 500 nodes, nodes 0 and 1 as the two sides, every other node under an earlier one (xorshift seed
     953), each with a row of the catalog;
   - steps 1 to 20 add 100 modifiers each, 2,000 in all: ops add, percent, set and cap, reach down, side and all, 40%
     with one filter on `kind`, `level` or `attack`;
   - every later step makes one edit, a move of one of nodes 2 to 41 (its subtree with it) under a node outside that
     subtree, or every eighth step an add of ±1 to one stat with reach `all`, so each step's reads follow a change;
   - every step then reads `total(node, stat)` for each of the 500 nodes and the 4 stats `attack`, `defense`, `level`
     and `morale` (`morale` is no catalog column, so its base is 0): 2,000 total reads a step.
   A bake of the first 27 steps must trap nothing, and every one of the 2,000 totals of each step must equal this
   suite's own recompute from the whole tree by the issue's rule ((base + Σ add) × (1 + Σ percent ÷ 100), then the
   last set by source node then row, then the lowest cap, rounded toward zero once). This is asserted on any machine;
   it makes sure the timed steps really read 2,000 live totals.
3. **The time.** A live `view` of the same piece in a release `deep-logic`, one `frame` a step: each frame's
   `eval_ns` is the logic module's thread CPU time for that frame's step. After 120 frames of warm-up (they run the
   setup steps), five runs of at least 200 frames each, going on to 250 ms or 600 frames, so a run outlasts the 100 ms
   `idleSince` needs to read the cores; a run's reading is the median of its one-step frames' `eval_ns`, in ms, and
   needs at least 100 one-step frames. Each run takes `idleMark()` before and `idleSince(mark)` after, and the
   one-minute load at its start and end. `judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle })`
   judges the five.

### The load is pinned

Before the runs the test replaces `os.loadavg` with a reading of 2 × the cores + 1 and calls
`syncBuiltinESMExports()`, so every `loads` reading the judge is given is above the machine's core count, while
`os.cpus()` stays real, so `idle` is real. Both are restored after the test.

- PASS passes the test; FAIL fails it; BLOCKED fails it.
- On a fit reference Mac (one of `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build)
  with every run's `idle` at 1,000 or more, INCONCLUSIVE fails the test: the judge read the load.
- Any other INCONCLUSIVE (not a reference Mac, battery, thermal state, a run under one core idle, a run under 100 ms)
  is a skip whose message starts `INCONCLUSIVE`, never a pass.

## Twin

`twins/judge-reads-load/lines.json` replaces the three lines in `judgeLimit` that read `idle` with three that read
`loads`: INCONCLUSIVE when any run's start or end load is at or above `cpus().length`, `idle` ignored. Its `find`
matches one place in `scripts/benchmark.mjs` at the base. Under it, on a fit reference Mac with a core or more idle
over every run, the judge reads INCONCLUSIVE and the test fails at `expect(result.status).toBe('PASS')`.

## Running it

Node 24, from the repository root, after `npm ci`:

```
npx vitest run tests/acceptance/953-redraft-4688/
```

The test builds `cargo build --locked --release --bin deep-logic --bin deep-show` itself (in `CARGO_TARGET_DIR` or
`target/`); a cold build takes a long while, so the build's limit is 90 minutes and the test's 40. It runs alone
(`lane.json`): the timed file is `step-ceiling.test.ts`.

## Expected values

- 500 nodes, 2,000 total reads a step (500 × 4 stats), 2,000 modifiers.
- The limit: the `figure` class's 60 Hz `app` step ceiling from `deep_kinds`, as time on the slowest metered Mac
  (10,000,000 fuel × 0.25 ns = 2.5 ms with the record at the base).
- Without that table entry the test fails, never passes.

## Readings where the issue leaves a choice

- **"The casual class".** No budget class has that name: #546's table, which the criterion names, and the design's
  Budget classes publish `core_view`, `data_view`, `figure`, `work_product`, `showpiece` and `export`, and #546's body
  names no casual class either. #953 is a library for strategy, tactics, role-playing and card games, pieces played
  on the canvas in a panel. Read as the class such a game is held to: `figure` ("figures and film previews in a
  panel", 4 ms of frame CPU), which is also the class a logic piece gets when it names none (`piece/checks.rs`) and the
  one #546's Fields give game numbers for. `work_product` and `showpiece` have the same 4 ms and so the same ceiling;
  the 2 ms view classes are for the line, charts and terminals, not games. The test asks `deep_kinds` for `figure`
  and runs the piece in that class.
- **Step rate and host.** The issue names neither; the logic module's default, 60 Hz, and the app, where the reference
  Mac runs the piece, are used.
- **Ceiling as time.** The ceiling is in fuel; "measured on a reference Mac" is read as the step's CPU time against
  the time the ceiling stands for, ceiling × ns per fuel unit.
- **"A step".** The reading per run is the median one-step frame, the typical step after an edit; one-off spikes
  are not what a run's reading is.
- **2,000 modifiers.** This criterion names none; criterion 1's large trees (500 nodes, 2,000 modifiers) are used.
- **Merge base.** The window compares the merged commit against its merge base; this test judges the absolute limit
  on the checkout it runs in, as the window runs it.

## What this suite does not prove

- The planted-library half of the criterion.
- The web host's ceiling and pipelined items.
- Timing outside the scheduled budget window: the window itself (when it runs, on which Mac) is the lane's, not this
  file's.
