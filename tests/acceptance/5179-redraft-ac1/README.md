# Blind redraft of #5179's `ac1-cast-bytes-kept` (criterion `#5179.4db98600`)

## The dispute

`tests/acceptance/5179/ac1-cast-bytes-kept.test.ts` declares `physics.cast@1` with `max_per_step: 500`, past that
service's cap of 256 (`crates/deep-physics-rapier/src/cast.rs`, `MAX_PER_STEP`). deep-show refuses the document
(`physics.cast@1: max_per_step 500 is past the service's 256`, rule `services`) on every tree, base included, so the test
never compares bytes and its planted twin proves nothing. That file is left as it is; this folder replaces it.

## The redraft

Same level, rays, step and threads as the original: #3979's AC3 level (1,999 static boxes plus 24 balls), two concurrent
items on 2 threads (`item_order: concurrent`), each asking all 500 horizontal rays of length 100 through
`physics.query_sync@1` in step 5. To stay within cast@1's cap, each item also asks `physics.cast@1` for its own 250 of
those rays in the same step 5 (the first item rays 0-249, the second 250-499, `max_per_step: 250`), so the two cast@1
answers, read in step 6, cover all 500 rays against the one world state of step 5. Each item's 500 synchronous results
must equal those 500 cast@1 results byte for byte, and deep-physics' `query_sync` call for the level at world step 10.
Every cast@1 ray must hit, and some ray must hold more than one hit, so hits past the nearest are compared.

Twin (`twins.json`): `sync_answers_nearest_hit_only` lays a fast path over `cast.rs`' `answered` (the path of
synchronous answers and of deep-physics' `query_sync`, not of cast@1's `Caster::answer`) that keeps only each request's
nearest hit. The synchronous results then lose the hits cast@1 keeps past the nearest, and the test fails at its
cast@1 comparison. Its lines are written against the base.

## What was read

Issues #5179 and #3979, AGENTS.md, and at base `b8ee0ebba8` (base `dc81762393` plus the original blind suite):
`tests/acceptance/5179/` (helpers, the disputed test, its twin), `tests/acceptance/3979/helpers.ts` and `lane.json`,
`tests/acceptance/213/helpers.ts` (layouts, `assemble`), `crates/deep-physics-rapier/src/cast.rs` (caps, `answered`,
`query_sync`, `Caster::answer`, `frozen`) and `crates/deep-logic/src/services.rs` (the services region layout and the
cap refusal). No other worktree, branch, stash or pull request was read; no implementation was seen.

## What the base shows

At the base synchronous answers, deep-physics' `query_sync` and cast@1 all reach `Live::cast`, so the test is expected
to pass there: it guards the bytes a faster path must keep, and its proof is the twin, which must fail. A correct head
passes too. Neither was run by this job (the machine rule forbade builds and tests).

## Run it

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/5179-redraft-ac1 --testTimeout=7200000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/5179-redraft-ac1/tsconfig.json
```
