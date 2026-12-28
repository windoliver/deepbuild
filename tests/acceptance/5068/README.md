# Acceptance tests for #5068: the ribbon operator's applies, linear instead of O(n²)

Written first, blind, by a job that saw only issue #5068's body and the base commit `8afde86fe` (main). No
implementation existed, and no other worktree or branch was read. The issue links no design sections
(`node scripts/design-section.mjs --issue 5068` prints none). The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `crates/deep-canvas-scene3d/src/flow3d.rs` (`hangs_a_ribbon`, `ribbon_of`, the
`ribbon` operator's `.applies`, `KIND = mesh.ribbon@1`); `crates/deep-show/src/answer.rs` and `main.rs` (`run` and its
`calls`); `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, the reference Macs); the #4393 suite
(`stages.mjs`, `helpers.mjs`, `suites.mjs`, `ac3-speedup.test.mjs`, `ac4-suites.test.mjs`), whose `sceneOf10k`, stage,
build and suite helpers these tests import; and the #1051 suite's README (it is the flow3d ribbon suite).

## Run them

```sh
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/5068/ac1-scaling.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/5068/ac1-one-second.test.mjs
npm ci && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/5068/ac2-ribbons.test.mjs
```

The ac1 files build `deep-show` in release (`cargo build --locked --release -p deep-show --bin deep-show`, under a
build grant through #4393's `granted`, honoring `CARGO_TARGET_DIR`). `ac2-ribbons.test.mjs` runs `tests/acceptance/1051`
through #4393's `runFolder` (vitest, so it needs `node_modules`). `lane.json` runs the folder alone.

## Criteria to tests

Each ID is `#5068.` and the first 8 hex of the SHA-256 of the criterion's text, trimmed, white space collapsed.

| ID | Criterion | Tests | Wrong program each fails on |
|---|---|---|---|
| `#5068.5e61acf0` | 10,000-item scene, no ribbons: linear `applies`; the #4393 `sceneOf10k` `deep_show` call under 1 s on one thread on a reference Mac | `ac1-scaling.test.mjs`: the `deep_show` call at 1,250 and 10,000 items, `DEEP_THREADS=1`, medians of five; the ratio must be at most 16 (twice linear for 8x the items). `ac1-one-second.test.mjs` (timed): the #4393 stage `deep-show scene3d build, 10,000 items`, imported, at `DEEP_THREADS=1`, five runs after a warm-up judged by `judgeLimit` against 1,000 ms | The base itself, one `ribbon_of` walk per item: about 4.5 s of compile at 10,000 items by the issue's profile, so its ratio reads far over 16 (a quadratic part grows 64x) and its call far over 1 s |
| `#5068.34f8378f` | Ribbons still hang from the same items: the existing flow3d tests pass unchanged | `ac2-ribbons.test.mjs`: `tests/acceptance/1051/` is the merge base's byte for byte, then every test the lanes run from it passes | An edited suite fails the unchanged check (the second test shows the check finds a changed folder); a ribbon that hangs elsewhere fails #1051's own ribbon tests, with its planted twins |

## Readings where the issue leaves a choice

- **The `deep_show` call's time.** `deep-show run` reports no time per call, so a call's time is the run's time less
  an empty run's (`calls: []`, same scenario shape: the process's start). In `ac1-one-second` the stage's run also holds
  its one `frames` call, so the reading is an upper bound on the `deep_show` call.
- **One thread** is `DEEP_THREADS=1`, set as #4393's `threadEnv` sets it.
- **Off a reference Mac** `judgeLimit` makes `ac1-one-second` INCONCLUSIVE with its five readings, load and idle cores
  logged: on this Linux host it is a reading, never a pass. `ac1-scaling` is the machine-independent half: a ratio, read
  on any host.
- **Existing flow3d tests.** The scene3d crate has no unit test that names flow3d or ribbons
  (`cargo test -p deep-canvas-scene3d flow3d` matches none at the base); the flow3d tests are the #1051 suite.

## At the base

Not run in this job except the git-only twin of ac2 (passes) and the unchanged check of `tests/acceptance/1051` (no
edits). At the base `ac1-scaling` and `ac1-one-second` are expected to fail (the base is the wrong program);
`ac2-ribbons` is expected to pass.

## Not asserted

- How the parent's ribbon is found (an index, a map built once per compile): the criterion's how, not a reading.
- A mutant `hangs_a_ribbon` built into a second `deep-show`: #1051's ribbon tests stand for it.
