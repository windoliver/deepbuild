# Acceptance tests for #3821: steps the order leaves unrelated, at once on the scheduler's threads

Written first and blind, by a job that never saw an implementation (none existed). It worked from issue #3821 as saved
for this job: its Scope, its design line, six acceptance criteria and its Proof line. It also read the two design
sections the issue links, the wording of #212 and epic #51, and base commit `762da65bf`. The implementing agent doesn't
edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-four-worlds.test.ts` (1 test) | `#3821.723a3811` | the four-world fixture, 1,000 steps with its bakes, on a pool of 1 and of 4 |
| `ac2-pool-sizes.test.ts` (1, slow) | `#3821.2dca387c` | the fixture at pool sizes 1, 2 and 4, in document order and in reverse, each against document order on 1 thread |
| `ac3-step-time.test.ts` (1, timed) | `#3821.a9e4dabc` | one reading of the median step wall time at 4 threads over 1; five pairs more, judged only on a reference Mac at rest |
| `ac4-read-order.test.ts` (1) | `#3821.bf872b7e` | `world_b`, whose kinematic paddle follows the item that `world_a`'s output moves, 1,000 steps on 1 thread and on 4 |
| `ac5-trap.test.ts` (1) | `#3821.842fa30e` | three counting logic items and one that traps at step 40, 200 steps on 1 thread and on 4 |
| `ac6-planted.test.ts` (2, slow) | `#3821.a6e63600` | criterion 4's judge under `--planted steps_with_read_run_at_once`; criterion 2's six runs under `--planted steps_merge_in_finish_order` |
| `fixtures.ts` | | the documents: four 200-ball heaps, the two worlds with a read between them, the logic items and their WebAssembly bytes |
| `reading.ts` | | criterion 4's runs and judge, which `ac4` and `ac6` share |
| `helpers.ts` | | the criteria's IDs, the build, the `deep-show run` driver, the reader of a `steps` reply and the judges |
| `lane.json` | | the suite runs alone, and names its timed file and its two slow ones |
| `BASE-FAILURE.txt` | | each file run once at the base |

7 tests. No `twins.json`: each wrong program criterion 6 plants is a planted name that a test runs itself.

## What was read

- The issue. #212 and #51 were read for their wording only.
- `node scripts/design-section.mjs --issue 3821 --all`: technical design, Canvas modules; canvas primitives, World and
  backend `physics.world@1`. `docs/technical-design.md`: Dogfooding, Criteria to tests, Criteria in a checked shape.
  Also AGENTS.md, CONTRIBUTING.md, GLOSSARY.md, and `scripts/proof-change.mjs` (`criterionId`).
- At the base, for surfaces only:
  - `crates/deep-canvas/src/schedule/steps.rs` (`run_steps`: every stepper in plan order on one thread) and
    `schedule/mod.rs` (`Pool`, `threads`).
  - `crates/deep-show/src/main.rs` (the scenario's `threads`, the call list, `--planted`), `workers.rs`, `joins.rs`
    (`Running::step`, `readouts`), `physics.rs` (`physics_bake`), `physics/kit.rs` and `audio.rs` (`full_state`).
  - `crates/deep-play/src/worlds.rs`, `crates/deep-physics-rapier/src/runner.rs` (bake records, `checkpoint`,
    `deep_hash`) and `crates/deep-logic/src/world/step_blocks.rs` (#212's `item_order`).
  - `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`).
  - The suites `212/`, `857/`, `1500/`, `1918/` and `172/`: READMEs, helpers and lane files.

**What the base does, which these tests don't credit.** `deep-show run` takes a scenario's `threads` (1 to 64) and
evaluates a frame's independent nodes on that pool (#857). Every simulate step, every world and every logic item still
runs one after another on one thread. `deep-show run` has no `steps` call. An unknown `--planted` name answers
`bad_input` and exits 2.

## Run them

Node 24. Every file drives the debug `deep-show`, taken from `DEEP_BIN_DIR` when the proof run supplies it. Otherwise
each file builds it before its tests with `cargo build --locked --bin deep-show`. That compiles nothing when a build
made with the lanes' profile is fresh; the helpers default to `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`.

```sh
npm ci                          # once, if node_modules is missing
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3821 ac1-four-worlds.test.ts --testTimeout=2700000 --hookTimeout=5400000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3821/tsconfig.json
rm -rf tests/acceptance/3821/node_modules    # the runner's cache under --root
```

Run one file at a time, each the same way. `lane.json` lists `ac2` and `ac6` as slow on an estimate: each takes six or
seven runs of 1,000 steps of 800 bodies in a debug build. No run of either on the work exists.

No test sleeps. Each test has its own limit (45 minutes) and each `deep-show run` its own (10 minutes). Every process a
test starts is waited for, or killed by its own PID when its limit passes. The evidence store each run writes its
programs to is made under the system temp folder and deleted afterwards.

Gates never read as a pass:
- A `deep-show` that can't be built reads `BLOCKED`.
- A run that doesn't answer in time reads `INCONCLUSIVE`.
- Criterion 3 off a reference Mac at rest reads `INCONCLUSIVE`, and its message gives the one reading taken with the
  one-minute load. The issue says "Under load this is a reading".

## The surface under test

The issue names a fixture, pool sizes, full-state hashes, checkpoints, bake bytes, step wall time, the scheduler's
plan and two planted schedulers. It names no call. **Every call, field, reply field and planted name below that the
issue or the design doesn't give is this job's invention**, the smallest the criteria need. It extends #393's and
#857's `deep-show run`, whose READMEs stand as written. Each knob belongs to a host or a test, never to a document. The
implementer builds exactly these, or a dispute goes to a blind redraft.

### The pool: the scenario's `threads` (#857's, unchanged)

`threads: 1 to 64` in the `deep-show run` scenario line is the scheduler's pool. This suite runs 1, 2 and 4. Each
test starts a fresh process per pool size.

### `{"call": "steps", "doc", "steps": n, "bake"?: true}` (new)

This call steps the presented document's simulate phase on the scheduler from step 0 through step n, as the app's
session does. Every world and every logic item steps at every multiple of its step length. Steps that the plan leaves
unrelated at one time may run at once on the pool, each step on one thread. The reply:

| Field | Meaning |
|---|---|
| `ok` | `true`; a refusal carries `ok: false` and `code` |
| `steps` | n |
| `threads` | the pool's size this run used, the scenario's `threads` |
| `threads_used` | how many distinct pool threads ran at least one step (1 on a pool of 1). Criterion 3 requires 4 for the four-world fixture on a pool of 4 |
| `plan` | `[{step, module, after: [step]}]`: each stepping entry (a world's ID or a logic item's ID) in the order the scheduler's plan lists it, with its canvas module (`physics`, `logic`) and the entries it is ordered after at one time, which the seal derived from declared reads. Entries with no read between them list none of each other in `after` |
| `hashes` | `{<entry> → [hex]}`, n + 1 values: each world's and logic item's full-state hash (its `deep_hash`, as its checkpoints carry it) after k steps, with index 0 as built |
| `full_state` | `[hex]`, n + 1 values: the piece's full-state hash after k steps, over every entry's state |
| `checkpoints` | `{<entry> → [{step, deep_hash}]}`: every checkpoint the run holds, as the app keeps them. Criteria 1 and 4 require at least two for each world in 1,000 steps (a world's `checkpoint.every` is 60) |
| `bakes` | with `bake: true` only: `{<world> → {sha256}}`, the SHA-256 of each world's bake bytes over the n steps (the record a store keeps). Bakes of unrelated worlds run at once in the same way |
| `arrays` | `[{<item>.<array> → values}]`, n + 1 entries: every logic array after k steps |
| `traps` | `[{item, step, kind}]`: each logic item's trap. An item that traps freezes, and its arrays keep its last good step's values |
| `wall_ns` | `[ns]`, n values: each step's wall time from the start of the first entry's step to the end of the last one's. This is a reading, never part of a result |

The tests compare `hashes`, `full_state`, `checkpoints`, `bakes` and `arrays` byte for byte across pool sizes and
document orders. A world's ID, not its place in the document, keys every field.

### The fixtures (`fixtures.ts`)

- **Four heaps.** Worlds `w1` to `w4`, each with a static floor and 200 dynamic balls (radius 0.2 m, never sleeping)
  stacked in a jittered 5 × 5 × 8 heap at 60 Hz. Each world has its own gravity (−9.81 − n) and seed, so no two step
  alike. No world has an input, an output or a follow channel, so there is no read between them. `fourWorlds('reverse')`
  lists the same worlds in reverse order in the document.
- **A world that reads another.** `world_a` has one ball launched at (1, 2, 0.5) m/s under −1 m/s² gravity. Its output
  writes the ball's pose to `items/puck/at`. `world_b` has a kinematic paddle that follows `items/puck/at/pos` and a
  crate resting on it. The document lists `world_b` first, so only the read can put `world_a` before it.
- **Logic items.** `c1`, `c2` and `c3` add (k + 1) × 3, 5 and 7 to their one i32 `n` at step k. `t` writes k + 1 and
  traps with `unreachable` at step 40, so its `n` stays [40]. The programs are WebAssembly bytes built in the file
  (no assembler) and kept in the run's evidence store.

### Planted schedulers (`--planted <name>` on `deep-show run`)

- **`steps_with_read_run_at_once`**: the scheduler runs steps at one time at once even when the plan orders one after
  another, so `world_b` may read `world_a`'s output before `world_a` has stepped. Criterion 4's judge must fail it. Its
  first finding names `world_b`, as its plan entry or its hashes.
- **`steps_merge_in_finish_order`**: steps that run at once write their results into the step's state in the order
  they finish, not in plan order. Criterion 2's judge must fail it on at least one of its six runs. Its first finding
  names that run (`… under steps_merge_in_finish_order`).

An unknown planted name still answers `bad_input`.
