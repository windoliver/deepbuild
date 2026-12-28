# Acceptance tests for #5179: two items' 1,000 synchronous queries within 1.0 ms

Written first and blind, from issue #5179 (#3979's criterion 3 carried on), issue #3979 and base commit `dc81762393`
("Merge pull request #5245 …"), by a job that never saw an implementation; none existed, and no other worktree, branch,
stash or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft (design: Dogfooding).

The one criterion, `#5179.4db98600` (`scripts/proof-change.mjs`' `criterionId` of its text), is carried by both files:

- `ac1-cast-bytes-kept.test.ts`: the level of #3979's AC3 (1,999 static boxes plus 24 balls), two concurrent items on
  2 threads each asking its 500 horizontal rays of length 100 through `physics.query_sync@1` in step 5 and through
  `physics.cast@1` in the same step. The synchronous bytes must equal cast@1's answers read in step 6, and deep-physics'
  `query_sync` call for the level as world step 10 left it; every ray hits, and some ray holds more than one hit, so
  hits past the nearest are compared.
- `ac1-query-time-timed.test.ts` (the lane's timed file): #3979's AC3 reading under this criterion's ID. Every step each
  item makes 500 queries, hits, pays their fuel and reads a `query_ns`; the level's world hashes equal deep-physics' bake
  without queries (0 state bits changed). Then the two items' summed `query_ns`, median over steps 1 to 29 of a release
  run, five runs after a warm-up, must be at most 1.0 ms by `scripts/benchmark.mjs`' `judgeLimit`: on any machine it
  can't judge it reads `INCONCLUSIVE` after the checks above, never a pass.

Twin (`twins.json`): `sync_keeps_nearest_only` lays a fast path over `crates/deep-physics-rapier/src/cast.rs`'
`answered` that keeps only each request's nearest hit. Synchronous answers then lose the hits past the nearest that
cast@1 keeps, and `ac1-cast-bytes-kept` fails at its assertion. Its lines are written against the base; a change that
rewrites those two lines makes the twin stale, which goes to a blind redraft of the twin.

## What was read

- Issues #5179 and #3979 (`gh issue view`), AGENTS.md.
- At the base, for surfaces only: `tests/acceptance/3979/` (helpers, ac1, ac3, lane.json, twins.json, README),
  `tests/acceptance/213/helpers.ts` (layouts, `assemble`, `bench`), `crates/deep-physics-rapier/src/cast.rs`
  (`answered`, `query_sync`, `Caster::answer`), `crates/deep-physics-rapier/src/hits.rs`,
  `crates/deep-physics-rapier/src/runner.rs` (the `query_sync` call), `crates/deep-logic/src/services.rs` (the services
  region), `crates/deep-play/src/cast.rs` (sync answers through `frozen`), `scripts/proof-change.mjs` (`criterionId`),
  `scripts/proof-runs.mjs` and `scripts/twins-lint.mjs` (a twin's `lines.json`).

The level and its rays repeat #3979's AC3 test's, which that test file doesn't export.

## What the base shows

At the base query_sync and cast@1 share `Live::cast`, so `ac1-cast-bytes-kept` is expected to pass there: it guards the
bytes a faster path must keep, and its proof is the twin. `ac1-query-time-timed` reads `INCONCLUSIVE` off a reference
Mac at rest, and `FAIL` on one (the issue's reading: about 6.4 ms a step).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/5179 --testTimeout=7200000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/5179/tsconfig.json
```

Each file builds `deep-show` and `deep-physics`; the timed file also builds `deep-show` in release where `judgeLimit`
can judge.
