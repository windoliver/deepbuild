# Redraft of #5129's AC3 planted twin

A blind redraft of one test of `tests/acceptance/5129/` (commit `16235e82b`, base `b95a8599e6`): test 7, "a planted
codec that drops the warm-start impulses fails the same judge on the pile and the moving pile". Written from issue
#5129, the design section `node scripts/design-section.mjs --issue 5129` prints (Physics), AGENTS.md and the first
draft, by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## The dispute

The first draft's pile is `stack(5, 8, 5)` as `tests/acceptance/522/helpers.ts` writes it, with sleep on, the
default. The implementer reported, as a fact of the base, that its bodies sleep by the checkpoint at step 120, so in
the 120 steps after a restore no contact is solved and no warm-start impulse is read: the planted build's pile restore
stepped on bit for bit, while its moving-pile restore differed at the first step after the restore. This job didn't
rerun the sleeping pile; its own test 1 records that no body of either redrafted scene sleeps at the checkpoint. The
judge can only fail a plant on a scene whose contacts are solved after the restore.

## The scenes

- `awake-pile`: the same 200-box pile `stack(5, 8, 5)` (0.5 m boxes 2 mm apart on a floor, seed 2009, 120 Hz,
  4 substeps, `parallel_islands: false`, checkpointed after 120 steps), with `solver: {sleep: {on: false}}`. Sleep off
  rather than an earlier checkpoint: when a resting stack falls asleep depends on the sleep thresholds and on the
  change, so an early checkpoint could land after it sleeps on some build, while with sleep off every contact of the
  pile is solved at every step after the restore whatever the build. The resting pile carries its weight on every
  contact, so its warm-start impulses are far from zero.
- `moving`: #4379's moving pile as the first draft builds it (200 boxes in layers 0.7 m apart, sleep off),
  checkpointed at step 120 while still moving.

`probe.rs` builds each scene on `deep_physics_rapier::Rapier` through the `Backend` trait, steps it 120 steps, reads
how many bodies sleep, takes `checkpoint()`, steps the straight run 120 more steps, then restores the checkpoint into
the backend that stepped on (a rollback) and into a freshly built one, steps each 120 steps and names the first f32 of
`canonical()` that differs from the straight run by bits, or none. That is the first draft's judge.

## The plant contract

Unchanged from the first draft: the implementation provides a cargo feature `test-drops-warmstart-impulses` of
`deep-physics-rapier`. With it on, the rigid checkpoint codec writes every contact point's warm-start impulses, normal
and tangent, as zero and is otherwise the real codec; restore still accepts what it writes. At the base the feature
doesn't exist, so that build fails.

## The tests (`checkpoint.test.ts`)

1. The change (HEAD with the worktree's uncommitted and untracked files laid over it) passes the judge on both scenes,
   fresh and rolled back, and no body sleeps at either checkpoint. This keeps the twin from being met by a change that
   breaks every restore, and shows the scenes solve contacts after the restore.
2. The same tree built with `--features test-drops-warmstart-impulses` fails the judge on both scenes.

Each side is its own `git archive` of HEAD without `docs/`, with the worktree laid over it and `probe.rs` written in as
`crates/deep-physics-rapier/examples/acceptance_5129_redraft_ac3.rs`, built in release with `--locked` through
`scripts/lease` into its own `CARGO_TARGET_DIR`: `target/acceptance-5129-redraft-ac3/head` and `.../plant`.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5129-redraft-ac3 --no-file-parallelism
npx tsc -p tests/acceptance/5129-redraft-ac3/tsconfig.json
```

`lane.json` runs it alone. `BASE-FAILURE.txt` is the run at the base.
