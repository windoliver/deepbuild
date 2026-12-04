# Blind redraft of #4364 criterion 2's timing clause (`#4364.0162dcd4`)

Written blind: from the issue and the design alone, without seeing any implementation, any PR, or
`tests/acceptance/4364/`.

## Inputs used

- Issue #4364's body (no comments, PRs or other issues).
- The base commit `bb228c4b5`: `AGENTS.md`; `docs/technical-design.md` (The physics module, and the timing rule: a
  loaded run counts neither way); `docs/canvas-primitives.md` (World and backend `physics.world@1`);
  `crates/deep-physics-rapier` (the runner's `time` call and `--planted`); the shared harnesses
  `tests/acceptance/1921/helpers.ts` (`dropScene`, `DROP_WORLD`, `DROP_STEPS`) and the `1918`/`2010`/`2009` helpers it
  re-exports (`REPO`, `CARGO_ENV`, `TIMEOUT`, `blocked`, `inconclusive`).
- Two interface facts given as surfaces: `deep-physics --planted occurrences_rebuild_uses` is the planted wrapper that
  rebuilds the all-collider lookup (`self.uses()`) every step; the `time` call answers `ms` (each step's whole time)
  and, after the change, `solver_ms` (each step's time inside Rapier's own `world.step`). The base answers `ms` only.

## The criterion, word for word

> In `occurrences.rs::gather()`, zero `BTreeMap` of all colliders is constructed per step; a planted wrapper that
> rebuilds `self.uses()` every step is measurably slower and fails the alternated timing check

This folder drafts only the timing clause: "a planted wrapper that rebuilds `self.uses()` every step is measurably
slower and fails the alternated timing check". It reads it with criterion 4 (`#4364.e0f1071b`): "On the 800-body drop
in a release build (alternated, 5 runs a side), total per-step wrapper time outside Rapier's own `world.step()` drops
by at least 40% compared to the merge base".

## What the test measures and why

`beforeAll` builds two release binaries with `cargo build --locked --release -p deep-physics-rapier --bin
deep-physics` into one temp `CARGO_TARGET_DIR`: this checkout's, and the merge base's from `git archive bb228c4b5`
into a temp folder. The twin is this checkout's binary run with `--planted occurrences_rebuild_uses`.

Each run is one `time` call on #1921's 800-body drop (`dropScene()`, world `drop`, 600 steps). After one discarded
warm-up run of each side, five rounds run base, checkout and twin, rotating their order each round, and each run
records the 1-minute load average at its start and end.

A run's per-step wrapper time is its mean `ms` minus its mean `solver_ms`: the time a step spends outside Rapier's
own `world.step`. The base has no `solver_ms`, so its wrapper time is its mean `ms` minus the same round's checkout
mean `solver_ms`. The solver's work is the same on both, since the issue keeps the solver unchanged and every state
byte for byte.

- **Measurably slower**: the twin's fastest of five wrapper readings is slower than this checkout's slowest. Five
  against five wholly apart happens by chance 1 time in 252, so a clean separation is a measurement, not noise.
- **Fails the alternated timing check**: criterion 4's check run on the twin in the checkout's place. The twin's
  wrapper time must drop by less than 40% from the base's in every one of the five rounds. If every round drops 40%
  or more, the twin passes the check it must fail, and the test fails. If the rounds split, the test reads
  INCONCLUSIVE, the repo's five-run rule.

Either test reads INCONCLUSIVE, never a pass, when any run's load is above the core count (`availableParallelism()`)
or the base's wrapper time isn't positive. It reads BLOCKED when cargo is missing or the merge base can't be exported
or built. A missing or malformed `solver_ms`, or a step whose `solver_ms` exceeds its `ms`, fails.

## How to run

From the checkout's root, alone on the machine:

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/4364-redraft-0162dcd4/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4364-redraft-0162dcd4 --testTimeout=3600000 --hookTimeout=7200000 --no-file-parallelism --reporter=verbose --silent=false
```

The two release builds are the slow part. `--silent=false` prints each round's readings, loads and drops.
