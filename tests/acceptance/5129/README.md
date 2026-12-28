# Acceptance tests for #5129: rigid checkpoints, a narrow-phase codec for a 5x faster roundtrip

Written blind from issue #5129, the design section `node scripts/design-section.mjs --issue 5129` prints (Physics),
AGENTS.md and base commit `b95a8599e6` (the head of #4379's branch, with its deflated postcard frame), by a job that
never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## The surface

`deep-canvas-physics`'s `Backend` trait on `deep_physics_rapier::Rapier`: `check::check(doc, caps, &roles::TABLE)`,
`build`, `step`, `canonical`, `checkpoint` and `restore`, and `Checkpoint { step, state, .. }`.

`probe.rs` is a program over that surface. The test unpacks two trees into their own temp folders, without `docs/`:
`git archive` of #4379's merge base `9162d8f7b1` (whole world through bincode 1) and of `HEAD` with the worktree's
uncommitted and untracked files laid over it (the change). It writes `probe.rs` into each as
`crates/deep-physics-rapier/examples/acceptance_5129.rs` and builds it in release through `scripts/lease` with
`--locked`, each into its own `CARGO_TARGET_DIR` under `target/acceptance-5129/` (`mergebase`, `head`, `plant`).

Scenes, each a `physics.world@1` document:

- `pile`: `stack(5, 8, 5)` as `tests/acceptance/522/helpers.ts` writes it (0.5 m boxes on a floor, `parallel_islands:
  false` as #4379's suite builds it), checkpointed after 120 steps.
- `moving`: #4379's moving pile as `tests/acceptance/4379-redraft-ac4/probe.rs` builds it (200 boxes in layers 0.7 m
  apart, sleep off), checkpointed at step 120.
- `portability`: #2012's portability scene (`crates/deep-physics-rapier/tests/snapshot_portability.rs`) written as a
  world document: the 6 × 3 × 6 jittered unit cubes on a ground box, a 4-link ball-joint chain hung from the world,
  a 6-link articulated ball-joint arm, a sensor box and a CCD bullet at 90 m/s, at 60 Hz, checkpointed after its 60
  steps. The arm's links start where their joints put them, since the check refuses an articulated gap.

`probe facts <scene>` prints the checkpoint's step and state byte count, then restores it into the backend that
stepped on (a rollback) and into a freshly built one, steps each 120 steps and names the first f32 of `canonical()`
that differs from the straight run by bits, or none. `probe time <scene> <k>` prints the median of 50 timed rounds of
k `checkpoint()` + `restore()` roundtrips after 5 warm-up rounds.

The merge base's bytes are its checkpoint as base64 JSON, `4 * ceil(n / 3) + 2` over its `n` bincode bytes, the
measure the issue's 2,234,566 and 1,176,880 are.

## The plant contract (criterion 3)

The implementation provides a cargo feature `test-drops-warmstart-impulses` of `deep-physics-rapier`. With it on, the
rigid checkpoint codec writes every contact point's warm-start impulses (normal and tangent) as zero and is otherwise
the real codec; restore still accepts what it writes. The suite builds the change with
`--features test-drops-warmstart-impulses` and expects the same bit-for-bit judge to fail on the pile and on the moving
pile. At the base the feature doesn't exist, so that build fails.

## The tests (`checkpoint.test.ts`)

1. AC1: the pile's checkpoint is at most a fifth of the merge base's bincode 1 world as base64 JSON.
2. AC1: under a timed grant (`scripts/throttle.mjs timed --wait 40`), the pile's roundtrip, five interleaved runs, is
   at most a fifth of the merge base's median by `judgeLimit` (reference Mac from `reference-macs.json`, at rest). Its
   twin is the merge base's own five runs, which the same judge must fail.
3. AC2: the moving pile's checkpoint is at least 5x smaller than the merge base's bincode 1 world as base64 JSON.
4. AC1/AC2 size twin: the size judge fails the merge base's own checkpoint of each pile.
5. AC2: in the same timed run, the moving pile's roundtrip is at most 2x the merge base's median. Its twin is the merge
   base's probe doing each roundtrip four times, which the same judge must fail.
6. AC3: the pile, the moving pile and the portability scene restore into a fresh and a rolled-back backend and step
   120 steps bit for bit as the straight run.
7. AC3 twin: the planted build fails that judge on the pile and on the moving pile.

A timed test reads FAIL when `judgeLimit` fails the change; off the reference Macs, loaded, a twin the judge doesn't
fail, or no grant in 40 minutes reads INCONCLUSIVE, never a pass.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5129 --no-file-parallelism
npx tsc -p tests/acceptance/5129/tsconfig.json
```

`lane.json` runs it alone, timed and slow. `BASE-FAILURE.txt` is the run at the base.
