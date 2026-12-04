# Acceptance test for #293.bf4f3590, a blind redraft

A first draft written blind for one criterion of issue #293:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: quantized planning adds no work
> per block, where a planted Spawn that recomputes its grid line each block adds work and fails, naming the Spawn; the
> time 48 voices with `air` add at 48 kHz is recorded as a reading against 2% of one core (estimate)

## What was read

- Issue #293's body and issue #4609's body (how a timing run's load is judged: by the cores left idle over it, never by
  the one-minute load).
- At the base commit `98d8c9d0e`: `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works:
  Dogfooding, Wrong programs, Failing on an assertion, Criteria to tests), `docs/parallel-proof.md` (12a),
  `docs/canvas-primitives.md` (Spawn, Emitter, Spawn: tempo grid and air), `scripts/benchmark.mjs` (`judgeLimit`,
  `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`, `parseCpuMs`), `scripts/lanes-lists.mjs` (the
  lane file's shape), `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, `benchmarks/spawn.mjs`,
  `benchmarks/tasks/0210-spawn-quantized.json`, deep-show's `media_mix` (`crates/deep-show/src/mixdown.rs`,
  `spawn.rs`, `spawn/quantize.rs`, `spawn/twins.rs`, `main.rs`'s `planted`), and the conventions of
  `tests/acceptance/1832/README.md` (line twins), `1015-redraft-4644a/`, `204/` and `500/spawn/`.

## The surfaces

- `deep-show run` with one `media_mix` call, built with `cargo build --locked --release -p deep-show --bin deep-show`
  and copied out of the target folder. Its reply's `mix.spawns.<ID>.grid_lines` is the design's count of grid lines a
  Spawn computed ("one for each occurrence a quantized Spawn plans, however long it plays"), and `mix.voices` its
  voices.
- The planted Spawn is the scenario's `planted: "spawn_requantizes_each_block"`, deep-show's own wrong program that
  computes each voice's grid line again for every block it renders.
- `scripts/benchmark.mjs`, imported from the repo: `measureOnce` (CPU time of one run, `follow` off), `idleMark` and
  `idleSince` (cores left idle over a run), `fingerprint`, `references` and `judgeLimit`.

## What the one test does

`budgets.test.ts`, test name starting `#293.bf4f3590`:

1. Work per block. A Spawn `sting` with `quantize: {tempo: 120, grid: beat}` on four occurrences (0.3, 1.1, 2.6, 4.2 s)
   is mixed for 7 s (2,625 blocks of 128 samples) and for 8 s (3,000 blocks). Expected: four voices and
   `grid_lines` 4 both times, one per voice, so no count grows with the blocks played. The planted Spawn is mixed the
   same way, and the same check must report a failure that names `spawn sting`.
2. The air reading. A 3D document (camera at the origin, facing −z) with one Spawn `shot` of 48 voices, each a 20 s
   440 Hz tone heard from its occurrence's point 5 m to 63.75 m away, `distance: {model: inverse}`, mixed for 20 s at
   48 kHz, once with `air: {send: {bus: room}}` (low-pass at its defaults and a send to a bus `room`) and once without.
   Each of six rounds (a warm-up and five) runs both, order swapped each round, each a `deep-show run` timed by
   `measureOnce`. A run's figure is the CPU time the air run took over the plain run, in ms per second of audio,
   floored at 0; the limit is 20 ms a second, 2% of one core. Each round also checks both mixes play 48 voices and
   that air changes the PCM's hash, so a run where air did nothing can't pass.
3. The judge. Each run's `idle` is `idleSince` over its round, and its `loads` the one-minute load at the round's start
   and end. The test plants the load: it replaces `os.loadavg` with one reading 2 × cores + 1 and calls
   `module.syncBuiltinESMExports()`, while `os.cpus()` stays real, and asserts every load it passes reads above the
   cores. `judgeLimit({ limit, runs, fingerprint, loads, idle })` then decides:
   - PASS passes; FAIL fails at an assertion whose message starts `FAIL`; BLOCKED fails.
   - INCONCLUSIVE on a fit reference Mac (one of `references` by model, chip and memory, mains power, Low Power Mode
     off, thermal state nominal, a macOS build) whose five runs each left 1,000 thousandths of a core or more idle, and
     whose runs are decisive, fails at an assertion saying the judge read the load. Any other INCONCLUSIVE is a skip
     whose message starts `INCONCLUSIVE`.

The reading is printed on one line starting `#293.bf4f3590 reading:`, with each run's two CPU times and idle cores.

## The twin

`twins/judge-reads-load/lines.json`, named under `#293.bf4f3590` in `twins.json`, replaces `judgeLimit`'s three lines
that judge `idle` with one that calls a run loaded when its `loads` start or end is at or above `cpus().length`, or
missing, and ignores `idle`. With the planted load every run reads loaded, so the verdict is INCONCLUSIVE and, on a fit
reference Mac with idle cores, the test fails at its assertion. Off a fit reference Mac it skips there, as the real
judge does.

## Readings where the issue leaves a choice

- "Adds no work per block" is read as the grid lines a quantized Spawn computes staying one per voice whether it plays
  7 s or 8 s. The merge base has no grid, so it computes none per block; the change may compute none per block either.
  The merge-base timing comparison itself is the perf lane's task, not this test's.
- "The time 48 voices with `air` add" is read as CPU time (user plus system, from `/usr/bin/time` through
  `measureOnce`) of the air run over the same run without `air`, per second of audio, against 2% of one core, 20 ms a
  second. "Recorded as a reading" is met by the printed line; as the job requires, the five runs still go through
  `judgeLimit`, so a FAIL on a fit reference Mac fails.
- `air` carries a send as well as the default low-pass, since the design costs `air` at one biquad and one send a
  voice. The 48 voices sit at fixed points spread across `near` to past `far`, start 10 ms apart, and play the whole
  20 s.
- A "decisive" set of runs is all within the limit, or all over it by more than `judgeLimit`'s margin (the larger of 5%
  and the runs' spread as a fraction of the limit). Five runs that are neither stay an honest INCONCLUSIVE skip.
- `lane.json` lists the timed file by its name inside this folder, as `scripts/lanes-lists.mjs` reads it
  (`${folder}${name}`); a repo path there would not name a file and the lane file would be refused.

## How to run

```sh
npm ci                     # once, if node_modules is missing
npx vitest run tests/acceptance/293-redraft-4688/
```

The test builds deep-show in release itself. Expected time: the release build (minutes when cold, seconds when warm),
then about one to three minutes: four short mixes and twelve 20 s mixes of 48 voices.

## Checks made while drafting

- `node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/293-redraft-4688/tsconfig.json`: exit 0.
- The twin's `find` matches one place in `scripts/benchmark.mjs`, and the file with its wrong line passes
  `node --check`.
- Nothing was built or run: no cargo, no vitest, no deep-show.
