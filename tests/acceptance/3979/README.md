# Acceptance tests for #3979: synchronous in-step physics queries (physics.query_sync@1)

Written first and blind, from issue #3979 (Scope, Fields, design line, four acceptance criteria and Proof line), the
design sections it names, the owner's surface brief and base commit `ec3024330e` ("Merge pull request #5111 …"), by a
job that never saw an implementation; none existed, and no other worktree, branch, stash or pull request was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- The issue, live with `gh issue view 3979 --repo windoliver/deepbuild`; AGENTS.md; `node scripts/design-section.mjs
  --issue 3979` (canvas primitives: Logic: between-step services; technical design: The physics module).
- At the base, for surfaces only: `tests/acceptance/213/` (README, helpers, fixtures, programs, ac1, ac3, ac8, twins),
  `213-redraft-ac3/`, `3978/` (README, helpers, lane.json, twins), `2012/` (ac1 and helpers: the wasm32 leg and the
  linux/amd64 lane image), `2009/helpers.ts`, `2010/helpers.ts`, `212/helpers.ts` (a call line's `threads` and
  `item_order`); `crates/deep-physics-rapier/src/cast.rs` (the request and result layouts, handles, `Caster`),
  `crates/deep-physics-rapier/src/runner.rs` (calls, planted names), `crates/deep-logic/src/lane.rs`,
  `crates/deep-logic/src/world/step_blocks.rs` (`Host`, `ItemOrder::Concurrent`), `crates/deep-canvas-sandbox/src/check.rs`
  (the import refusal), `scripts/physics-wasm32.mjs`, `scripts/lane-x86.mjs`, `scripts/proof-change.mjs` (`criterionId`).

What the base already does, which these tests don't credit: physics.cast@1 answers between steps; `deep-show run`'s
`logic` call gives `handles`, `steps[k].fuel`, `service_ns` and `traps`; `deep-logic`'s `bake` steps items concurrently
on threads with `item_order: "concurrent"`. At the base the sandbox refuses every import ("a program imports nothing"),
so every program here, which imports `physics.query_sync@1`'s `query`, is refused; that is criteria 1 to 4's base failure.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/3979 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/3979/tsconfig.json
```

Each file builds `deep-show` (`../213/helpers.ts`' `useBuilds`); ac1 and ac3 also build `deep-physics`
(`../2009/helpers.ts`). ac1's second test runs `node scripts/physics-wasm32.mjs` and builds and runs `deep-physics` in
the lane's pinned image (`scripts/lane-x86.json`) as linux/amd64 through `../2012/helpers.ts`' `onLane`; Docker or that
image missing reads `BLOCKED` with the ask, a host other than an arm64 Mac `BLOCKED`, never a pass. ac3's timing builds
`deep-show` in release only where `scripts/benchmark.mjs`' `judgeLimit` says the machine can judge; elsewhere it reads
`INCONCLUSIVE` after every reading that doesn't depend on the machine, never a pass, and is never retried.

## The surface under test (this job's invention, marked)

From the owner's brief, used as given: the `services` field `{"physics.query_sync@1": {"max_per_step": m}}`, m 1 to
1,024, with no `services_at` for an item that asks only it; the import `"physics.query_sync@1" "query"` of type
`(param i32 i32)`, a request's address and its result's address, in physics.cast@1's 160-byte request and 520-byte result
layouts (`tests/acceptance/213/README.md`); the answer against each world as its last step before step k's time left
it; 2,000 fuel a call in `steps[k].fuel`; the (m + 1)-th call trapping `services` with `service` and `count`, the item
keeping its last good step's arrays; `steps[k].query_ns: {<logic ID>: ns}`; scenario `planted: "query_sync_reads_live"`.

**Invented here**, the smallest the criteria need:

| Surface | Meaning |
|---|---|
| `deep-show run`'s `logic` call takes `threads` and `item_order` | as `deep-logic`'s `bake` takes them (`Host::of`): `{"call": "logic", …, "threads": 2, "item_order": "concurrent"}` steps the document's logic items of one step concurrently on 2 threads |
| `steps[k].world_hashes: {<world ID>: hex}` in the `logic` reply | each world's state hash as step k read it: `deep-physics`' step hash after the world steps before step k's time, so a 60 Hz item beside a 120 Hz world reads `bake`'s `step_hashes[2k]` at step k |
| `deep-physics` call `query_sync` | `{"call": "query_sync", "world", "state": {"step": s}, "requests": base64}` answers `{"ok": true, "results": base64}`: each 160-byte request against the world after s steps, one 520-byte result each, by the code physics.query_sync@1 answers with; a request's world handle is 0, the handle a document's only world is interned to. The same call runs natively, on wasm32 (`scripts/physics-wasm32.mjs`) and on x86_64 (the lane's linux/amd64 image) |

## Fixtures and programs (`helpers.ts`)

- **The gallery** (ac1, ac2, ac4): a 120 Hz world beside 60 Hz items: a static 1 × 4 × 4 m wall whose face is at x = 10 m,
  a static 1 m post at (5, 5, 0) and a dynamic 0.5 m ball falling from (6, 20, 0). Six requests: a ray from the origin
  along +x (the wall), a ray down from (6, 50, 0) (the ball), a 0.25 m sphere swept along +x (the wall), a capsule
  (half height 0.5, radius 0.2) swept down onto the ball, a 0.3 m box swept up into the post, and a box overlap holding
  all three bodies.
- **The level** (ac3): 2,000 shapes: a floor, 1,971 seeded pillars, 4 closing walls, 24 dynamic balls falling.
- Programs in WebAssembly text, assembled by #544's assembler (`../213/helpers.ts`): `syncAndCast` (calls `query` for
  each request at step 30, results straight into its `sync` array, and asks physics.cast@1 the same requests at step 30,
  copying its results into `cast` every step), `everyStep` (the same queries every step into `seen`), `flooder` (m calls a
  step, m + 1 at step 20, `n` = k and `calls` written first), `volley` (500 rays around the circle every step, `calls` and
  the summed `hits`).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s, from the live issue.

| ID | Criterion | File (tests) | What it asserts |
|---|---|---|---|
| `#3979.3bff3d80` | 1: same-step hits matching physics.cast@1, identical on arm64, x86_64, wasm32 | `ac1-same-step-hits.test.ts` (2) | Step 30's six synchronous results are byte for byte physics.cast@1's answers to the same requests of step 30 (read at step 31), each with a hit, naming the wall, the post and the ball as expected; step 29 holds none; the ray onto the ball hits at the ball's top as world step 60 left it in `deep-physics`' bake within 1e-6 m. Then `query_sync` at state 60 on arm64, x86_64 and wasm32 each give those same bytes |
| `#3979.80feba23` | 2: the (max_per_step + 1)-th call traps, last good step kept | `ac2-trap-past-max.test.ts` (1) | Items at m = 3 and 1,024 calling m times a step and m + 1 at step 20: one trap each, `{step: 20, kind: services, service: physics.query_sync@1, count: m + 1}`; `n` is k to step 19 and 19 after, `calls` m throughout |
| `#3979.3b1d1d7a` | 3: two concurrent items, 500 queries each, within 1.0 ms on 2,000 shapes, 0 state bits | `ac3-two-items-level.test.ts` (1) | On any machine: both items, concurrent on 2 threads, make 500 queries every step with at least 500 hits, pay at least 1,000,000 fuel and read a positive `query_ns`; each step's `world_hashes.level` equals `deep-physics`' bake of the level without logic at 2k. Gated: release, a warm-up and five runs, the median over steps 1 to 29 of both items' `query_ns` summed, by `judgeLimit` at 1.0 ms |
| `#3979.8acbe17d` | 4: planted live read fails determinism with two concurrent items | `ac4-planted-live-read.test.ts` (2) | Two items, the same program asking the ball-dependent ray and capsule sweep every step, concurrent on 2 threads: identical bytes at every step with the real service; under `query_sync_reads_live` the same judge fails naming a step |

"Fails determinism when two logic items run concurrently" is read as: two items asking identical queries in the same
step must read identical bytes. `twins.json` maps criterion 4 to its switch.

## Not tested, because no criterion reaches it

Fuel per call beyond ac3's floor; a `max_per_step` over 1,024 refused; collision groups; more than 8 hits; seeks and
checkpoints of an item using the service; the registry entry (`logic.service@1` listing physics.query_sync@1); the
web player.

`BASE-FAILURE.txt` is the run at the base.
