# Blind redraft of #5129's AC1 time clause: the pile's checkpoint + restore within 2x the merge base's

Written blind from issue #5129 and its comments, the design section `node scripts/design-section.mjs --issue 5129`
prints (Physics), AGENTS.md and the first-draft suite `tests/acceptance/5129/` at commit `16235e82b` (on base
`b95a8599e6`), by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof).

## The criterion

The owner's call of 2026-12-09 ("Amend to measured", in the issue's comments) changes AC1's time clause: on the
200-box pile the checkpoint + restore roundtrip p50 is at most 2x #4379's merge base's, where it was a fifth. The bytes
clause is unchanged, and the first draft's size test (`tests/acceptance/5129/`, test 1) still judges it. This suite
replaces only the first draft's test 2.

## The surface

The first draft's: `deep-canvas-physics`'s `Backend` trait on the physics engine's backend (`crates/deep-physics-rapier`), through
`check::check(doc, caps, &roles::TABLE)`, `build`, `step`, `checkpoint` and `restore`.

`probe.rs` builds the pile as the first draft does, `stack(5, 8, 5)` (0.5 m boxes on a floor, 120 Hz, 4 substeps,
`parallel_islands: false`), steps it 120 steps, and `probe time <k>` prints the median of 50 timed rounds of k
`checkpoint()` + `restore()` roundtrips after 5 warm-up rounds.

The test unpacks two trees into their own temp folders, without `docs/`: `git archive` of #4379's merge base
`9162d8f7b1` and of `HEAD` with the worktree's uncommitted and untracked files laid over it (the change). It writes
`probe.rs` into each as `crates/deep-physics-rapier/examples/acceptance_5129_redraft_ac1.rs` and builds it in release
through `scripts/lease` with `--locked`, each tree into its own `CARGO_TARGET_DIR`
(`target/acceptance-5129-redraft-ac1/{mergebase,head}`).

## The test (`checkpoint.test.ts`)

Under a timed grant (`scripts/throttle.mjs timed --wait 40`), `measure.ts` warms each side once, then takes five
interleaved runs each of the merge base's roundtrip, the change's, and the twin's. The limit is 2x the median of the
merge base's five; `judgeLimit` from `scripts/benchmark.mjs` judges the change's five and the twin's against it
(a reference Mac from `scripts/benchmark.mjs`'s `references`, mains power, Low Power Mode off, thermal state nominal, at least one idle
core over each run).

The twin is the merge base's probe doing each roundtrip three times (`probe time 3`), which the same judge must fail.
Three times sits at about 1.5x the 2x limit, so `judgeLimit` fails it whenever the spread of its five runs is under
half the limit, a whole merge-base roundtrip, far wider than a quiet reference Mac spreads; twice would sit on the
limit and decide nothing, and more would prove less about how close a wrong program can come.

FAIL fails. Anything but PASS, a loaded merge-base run (the limit comes from it), or a twin the judge doesn't fail
reads INCONCLUSIVE, never a pass; so does no build or timed grant within 40 minutes.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5129-redraft-ac1 --no-file-parallelism
npx tsc -p tests/acceptance/5129-redraft-ac1/tsconfig.json
```

`lane.json` runs it alone, timed and slow. `BASE-FAILURE.txt` is the run at the base.
