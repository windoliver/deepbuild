# Acceptance tests for #3978: connected-island parallel stepping inside one physics world

Written first and blind, from issue #3978 (its Scope, Fields, design line, four acceptance criteria and Proof line), the
design sections it names and base commit `e6669b4ff` ("Merge pull request #5012 …"), by a job that never saw an
implementation; none existed, and no other worktree, branch, stash or pull request was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live with `gh issue view 3978 --repo windoliver/deepbuild`; AGENTS.md; `node scripts/design-section.mjs
  --issue 3978` (technical design: The physics module; canvas primitives: Physics: behavior kit) and
  `docs/canvas-primitives.md`'s World and backend `physics.world@1` (`backend: {…, excluded: [simd8, parallel],
  threads: 1, …}`, the budget's `step_p95: ms = 2`).
- At the base, only for the surfaces these tests extend: `tests/acceptance/4364/` (README, helpers, lane.json,
  twins.json, ac1 and ac4), `1918/helpers.ts`, `1921/helpers.ts`, `2009/helpers.ts`, `2011/README.md`, `2012/helpers.ts`
  (its wasm32 leg), `3821/` (README, lane.json, ac3, helpers); `scripts/physics-wasm32.mjs`, `scripts/physics-budget.mjs`,
  `scripts/benchmark.mjs` (`references`, `fingerprint`, `idleMark`, `idleSince`, `judgeLimit`),
  `scripts/proof-change.mjs` (`criterionId`); in `crates/deep-physics-rapier`: `src/main.rs`, `src/planted.rs`,
  `src/runner.rs` (`answer`, `run`, `bake`, `record`, `checkpoint`, `Run::new`), `src/runner/time.rs`,
  `src/runner/posed.rs` (`bake_answer`), `src/runner/wasm.rs`, `Cargo.toml`; in `crates/deep-canvas-physics`:
  `src/doc.rs` (`WORLD_KEYS`, a body's fields, `unknown_field`), `src/doc/inputs.rs` (`checkpoint`), `src/check.rs`
  (`capacity`).

What the base does, which these tests don't credit: a world steps all its islands in one Rapier step on one thread;
`physics.world@1` has no `parallel_islands`, so a world that writes it is refused with `unknown_field`; `bake` and `time`
take no `threads` and answer no `threads`, `threads_used` or `islands`; `--planted` names no
`island_occurrences_in_finish_order`, so `deep-physics --planted island_occurrences_in_finish_order` answers `bad_input`
and exits 2.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/3978 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/3978/tsconfig.json
```

| File | Builds | Runs |
|---|---|---|
| `ac1-identical-bits.test.ts` | `cargo build --locked --bin deep-physics` (#2009's helper); `node scripts/physics-wasm32.mjs` builds the debug wasm32 library itself | the 10,000-body world, 600 steps, on 1, 2 and 4 threads, on wasm32, and on 4 threads under the planted twin |
| `ac2-step-time.test.ts` | `cargo build --release --locked -p deep-physics-rapier --bin deep-physics` | one warm-up `time` on 4 threads, then one on 1 thread and one on 4 |
| `ac3-merge-split.test.ts` | as ac1 | the colliding stacks, 240 steps, on 1, 2 and 4 threads |

Binaries are copied into temporary folders and deleted after each file. Every test has a 60-minute limit (#2009's
`TIMEOUT`), every `deep-physics` run 55 minutes. `lane.json` runs the folder alone: it uses up to 4 worker threads and
ac2 is timed.

## The surface under test

The issue names the field `parallel_islands`, thread counts 1, 2 and 4, wasm32, full-state hashes, checkpoints,
occurrence lists, step hashes and a planted merger. It names no call. **Every call field, reply field and planted name
below that the base lacks is this job's invention**, the smallest the criteria need; the implementer adds exactly these,
or a dispute goes to a blind redraft.

- **`parallel_islands: bool = true` on `physics.world@1`** (the issue's Fields). Both fixtures write it as `true`.
- **A run's thread count is the call's `threads`** (new): `{"call": "bake" | "time", "world", "steps", "threads": n}`,
  n a whole number ≥ 1, is how many worker threads step that run's islands. A thread count is a host's knob, never a
  document's, so it rides on the call. Every native run here names it (1, 2 or 4). The wasm32 runner, the web player's
  build, runs 1 thread whatever it is given; its run here passes none.
- **`bake`** is called as `{"call": "bake", "world", "steps", "read": [], "checkpoints": true, "threads"?}` (`read: []`
  keeps the base's per-body series out of the reply). Its reply (the base's: `ok`, `key`, `step_hashes` — one as built and one after each step —, `occurrences`,
  `occurrences_hash`, and with `checkpoints: true` the ring's `checkpoints`, each `{step, deep_hash, backend, features,
  state}`) gains:
  - `threads`: the count the run stepped on (1 on wasm32);
  - `threads_used`: how many distinct worker threads stepped at least one island over the run;
  - `islands`: one list a step, `steps` lists, list k − 1 for step k: the active islands that step stepped, each named
    by its lowest body ID, in canonical order. A sleeping island isn't listed.
- **`time`'s reply** (the base's: `ok`, `target`, `ms` — one a step —, `solver_ms`, `top`) gains `threads`, as `bake`'s.
- **Planted twin** `island_occurrences_in_finish_order`, through `deep-physics --planted <name>`, listed in
  `crates/deep-physics-rapier/src/planted.rs`'s `PLANTED` and taken by `Run::new`: the island merger appends each
  island's contact occurrences to the step's list in the order its worker thread finishes, everything else as shipped.

"Full-state hash" is read as each checkpoint's `deep_hash` (the hash of the whole world's bytes) and each step's
`step_hashes` entry; "checkpoints" as each kept checkpoint's step, `deep_hash` and the SHA-256 of its `state`;
"occurrence lists" as `occurrences` (its SHA-256 as #1918's `canonical` JSON) and `occurrences_hash`.

## The worlds (`helpers.ts`)

Both: 120 Hz, 4 substeps, seed 3978, `checkpoint: {every: 300, budget: 256 MiB}` (two checkpoints in 600 steps, each about 25 MB), sleep on with `speed` 0.05 m/s and
`time` 0.05 s (so the sleepers are asleep from about step 6, inside the 5% that p95 leaves out), Rapier 0.36.1.

- **The 10,000-body world** (`tenThousand()`), 600 steps: a static floor; 40 brick walls on an 8 × 5 grid 8 m by 6 m
  apart, each 11 courses of 9 bricks (0.4 × 0.2 × 0.4 m, every other course shifted a quarter brick so each brick rests
  on two) and a 0.1 m ball (restitution 1, so it bounces on the wall's top for ever, all 40 on the same steps), 100
  bodies, all with `sleep: false`: 4,000 active bodies in 40 disjoint islands; and 6,000 0.2 m crates resting apart on a
  100 × 60 grid 0.6 m apart, which fall asleep. Body IDs interleave the walls (`b<brick>s<wall>`, so `b000s00`,
  `b000s01`, …), so the step's occurrences sorted by ID never come out island by island.
- **The colliding stacks** (`meeting()`), 240 steps: a frictionless floor, six of the walls above out of the way, and two
  columns of three 0.5 m blocks (`pa0…pa2`, `pb0…pb2`) 2 m apart face to face, sliding at 1 m/s toward each other, so they
  meet at step 120 (t = 1 s). Each block carries a thin pad on its facing side with restitution 1, so the columns bounce
  apart: one island while they touch, two again after.

Calibrated once at the base, with `parallel_islands` left out (the base refuses it) and a debug `deep-physics`: the
10,000-body world checks clean, writes 16,680 `contact_begin` rows at step 1, its 6,000 crates write `rest` at step 7,
and the balls first strike their walls at steps 39 and 40; the columns' pads write `contact_begin` and `hit` at step
120 and `contact_end` by step 123, and at step 240 the columns slide apart at 1.13 m/s.

## Criteria

IDs as `scripts/proof-change.mjs` computes them from the live issue.

| Criterion | Test | Planted twin |
|---|---|---|
| 1 `#3978.b7788ebb` byte-identical on 1, 2, 4 threads and wasm32 | `ac1`: the 1-thread bake against the 2- and 4-thread bakes (each naming its `threads` and using that many, `threads_used`), and against the wasm32 bake (which names 1 thread): every step hash, every checkpoint (at least two) and the occurrence list | `island_occurrences_in_finish_order` (criterion 4) |
| 2 `#3978.010ad454` p95 under 2.0 ms on 4 threads, at most 0.45× 1-thread | `ac2`: release, one warm-up run, then one reading each on 1 and 4 threads: p95 of the 4-thread run's `ms` under 2.0 and Σ`ms` on 4 threads ÷ Σ`ms` on 1 at most 0.45 | none |
| 3 `#3978.ab238341` step hashes across a merge and a split | `ac3`: the colliding stacks on 1, 2 and 4 threads: `islands` shows two islands at step 100, one holding both columns between steps 110 and 140, and two again later; every step hash on 2 and 4 threads equals the 1-thread run's | none |
| 4 `#3978.7216ac01` the planted merger fails criterion 1 | `ac1`'s last test: the twin on 4 threads, which must step on 4 threads, is caught by criterion 1's comparison with the 1-thread run | itself |

Criterion 2 is a timing criterion (AGENTS.md, Delivery): one reading, taken without waiting for a quiet machine, with each
run's 1-minute load and idle cores in its message. Off a reference Mac (`scripts/benchmark.mjs`'s `references`, on mains
power, Low Power Mode off, thermal state nominal), or loaded — a timed run that left under one core idle, or a 1-minute
load at a run's start above the core count less 4 — it reads INCONCLUSIVE, never PASS.

The proof's oracle (upstream tests for 2 of 4 criteria, on the issue's Oracle page) is not part of this folder.

## The base

See `BASE-FAILURE.txt`.
