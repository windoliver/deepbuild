# Blind redraft of #4379's AC4: a moving pile's rigid-body checkpoint 3.5x smaller, restored bit for bit, round-tripped within 4x the merge base's

Written blind from issue #4379 (its fourth acceptance criterion as amended a second time on 2026-12-08), the design sections
`node scripts/design-section.mjs --issue 4379` prints, AGENTS.md and base commit `9162d8f7b1`, by a job that never saw
an implementation, the issue's comments, `tests/acceptance/4379/`, any other worktree, branch or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## The criterion

> Rigid-body checkpoint size drops by >= 3.5x vs full-world `bincode@1` + base64/JSON serialization on a moving
> 200-box pile, restoring bit for bit, and its checkpoint + restore roundtrip takes at most 4x the merge base's, while
> preserving all `#2009`, `#1918`, `#1919`, `#1921` and `#4039` tests unchanged

The owner's note on that text moves 5x and 2x to #5129. The suite's first draft (d4734fc41) was written to the earlier
text, at least 5x smaller and within 2x.

ID `#4379.dd26862d` (scripts/proof-change.mjs's hash of the amended text).

## The surface

The smallest real one the base has: `deep-canvas-physics`'s `Backend` trait on `deep_physics_rapier::Rapier`, reached
through `check::check(doc, caps, &roles::TABLE)`, `Backend::build`, `step`, `canonical`, `checkpoint` and `restore`, and
`Checkpoint { step, state: Vec<u8>, .. }`. At the base `state` is the whole Rapier world as bincode 1 bytes, and the
runner's JSON carries it base64-encoded (`crates/deep-physics-rapier/src/runner.rs`, `checkpoint_of`).

`probe.rs` is a program over that surface. The test unpacks two trees into their own temp folders, `git archive` of
`git merge-base HEAD origin/main` (the base) and of `HEAD` with the worktree's uncommitted and untracked files laid over
it (the change), each without `docs/`; writes `probe.rs` into each as
`crates/deep-physics-rapier/examples/acceptance_4379_redraft_ac4.rs`; and builds it in release through `scripts/lease`
with `--locked`, each tree into its own `CARGO_TARGET_DIR` (`target/acceptance-4379-redraft-ac4/{base,head}`), since
cargo reuses stale builds across trees that share one. Nothing is written into the worktree's own crates.

The world is a 200-box pile (0.4 m boxes in 8 staggered layers of 5 × 5, 0.7 m apart, dropped on a floor with sleep off, 120 Hz, 4 substeps), stepped
120 steps before its checkpoint, the scene the amendment names for the base's roundtrip.

- `probe facts`: the checkpoint at step 120 and its state's byte count; the straight run's canonical values for the
  next 120 steps; the same checkpoint restored into the backend that stepped on (a rollback) and into a freshly built
  one, each stepped 120 steps, and the first f32 that differs from the straight run by bits, or none.
- `probe time`: after 5 warm-up roundtrips, 50 timed `checkpoint()` + `restore()` roundtrips of the settled pile; the
  median.

## The tests (`checkpoint.test.ts`)

1. **Size and bit-for-bit restore.** The change's checkpoint state is at least 3.5x smaller than the base's
   checkpoint as base64 JSON (`4 * ceil(n / 3) + 2` bytes over its `n` bincode bytes), at the same step, and both
   restores match the straight run bit for bit over 120 steps.
2. **Its twins, by the same judge.** A checkpoint that is the base's own bincode bytes fails on size; the change's
   checkpoint of the step before, restored in its place (`probe facts --plant stale`), fails bit for bit.
3. **The named suites are unchanged.** No file under `tests/acceptance/{2009,1918,1919,1921,4039}*` differs from the
   merge base, untracked files included; the same judge sees the last commit that edited `tests/acceptance/2009`.
4. **Roundtrip time.** Under a timed grant (`scripts/throttle.mjs timed --wait 40`), `measure.ts` warms each side
   once, then takes five interleaved runs each of the base, the change, and the twin (the base's probe doing each
   roundtrip six times, `--plant sixfold`, so it sits past the limit by more than any margin of its spread). The limit is 4x the median of the base's five; `judgeLimit` from
   `scripts/benchmark.mjs` judges the change's five and the twin's against it (reference Mac, mains power, Low Power
   Mode off, thermal state nominal, at least one idle core per run). FAIL fails; anything but PASS, a loaded base run,
   or a twin the judge doesn't fail reads INCONCLUSIVE, never a pass. No grant in 40 minutes is INCONCLUSIVE.

Running the #2009, #1918, #1919 and #1921 suites themselves is their own lanes' work; #4039 has no suite at the base.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4379-redraft-ac4 --no-file-parallelism
npx tsc -p tests/acceptance/4379-redraft-ac4/tsconfig.json
```

`lane.json` runs it alone, timed and slow. `BASE-FAILURE.txt` is the run at the base.
