# Blind redraft of #5179's timed AC1: judgeLimit gets each run's idle cores

Written blind, from issue #5179 (#3979's criterion 3 carried on), issue #3979 and commit `b8ee0ebba8` (base
`dc81762393`, "Merge pull request #5245 …", plus the original blind suite `tests/acceptance/5179/`), by a job that never
saw an implementation: no other worktree, branch, stash, commit or pull request was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof).

## The dispute

`tests/acceptance/5179/ac1-query-time-timed.test.ts` calls `scripts/benchmark.mjs`' `judgeLimit` without `idle`, the
per-run idle-core readings it requires since #4609. On the reference Mac (Mac18,1, mains power, thermal state nominal)
it read `INCONCLUSIVE` on base and head alike, "the cores weren't read: each run's idle cores over it are null, not 5
readings", so no machine can read it. That file stays as it is; this folder measures the same criterion.

## The redraft

`ac1-query-time-timed.test.ts` (the lane's timed file) carries criterion `#5179.4db98600` with the original's level,
items, queries, steps, median and limit, imported from `../5179/helpers.ts`, `../3979/helpers.ts` and
`../213/helpers.ts`: two concurrent items on 2 threads each make 500 horizontal rays of length 100 through
`physics.query_sync@1` every step on the 2,000-shape level; every step each item makes 500 queries, hits, pays their
fuel and reads a `query_ns`, and the level's world hashes equal deep-physics' bake without queries (0 state bits
changed). Then, after a warm-up, five release runs each give the two items' summed `query_ns`, median over steps 1 to 29,
and `judgeLimit` judges them against 1.0 ms with the machine's `fingerprint()`, each run's `{ start, end }` load and each
run's idle cores: `idleMark()` taken just before the run and `idleSince()` just after it (`helpers.ts`, `measuredRun`).
Before the release build `offReferenceMac` reads the fingerprint against `references`, mains power, Low Power Mode off,
thermal state nominal and a macOS build, so a machine off the reference Macs reads `INCONCLUSIVE` after the checks above
without building release; a loaded run reads `INCONCLUSIVE` at `judgeLimit`. Neither is ever a pass.

Twin (`twins.json`): `sync_query_spins` spins 20 µs inside `crates/deep-logic/src/services.rs`' synchronous answer,
before `frozen.query` and inside the time `query_ns` counts. Answers don't change; the two items' 1,000 queries take at
least 20 ms a step on any machine, so all five runs are over 1.0 ms by more than the margin and the timed file reads
`FAIL` on a reference Mac at rest. Its line is written against the base; a change that rewrites it makes the twin
stale, which goes to a blind redraft of the twin.

## What was read

- Issues #5179 and #3979 (`gh issue view`), AGENTS.md; `node scripts/design-section.mjs --issue 5179` (it links no
  section).
- At `b8ee0ebba8`, for surfaces only: `tests/acceptance/5179/` (README, helpers, both tests, lane.json, twins.json and
  its twin), `tests/acceptance/3979/helpers.ts`, `tests/acceptance/213/helpers.ts` (`bench`, `load`, builds),
  `tests/acceptance/3978-redraft-6dbf5b22/` (its idle readings), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
  `idleSince`, `fingerprint`, `references`), `scripts/proof-runs.mjs` (`twinOverlay`), `scripts/twins-lint.mjs`,
  `crates/deep-logic/src/services.rs` (the synchronous answer and `query_ns`) and `crates/deep-physics-rapier/src/cast.rs`
  (`frozen`, `answered`, `query_sync`).

## What the base shows

Not run here (builds on this machine wait for a grant). Off a reference Mac at rest it reads `INCONCLUSIVE`; on one,
`FAIL` at the base (the issue's reading: about 6.4 ms a step).

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/5179-redraft-timed --testTimeout=7200000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/5179-redraft-timed/tsconfig.json
```
