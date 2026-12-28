# Acceptance tests for #2659: motion allocates nothing per frame for a constraint, and animated items share one evaluation of the program

Written first, blind, by a job that saw only issue #2659's body and its one comment (the timings through `deep-show
run`'s `frames` call), the design sections it links (`node scripts/design-section.mjs --issue 2659`: Constraint,
Operator and read set, The cost model) and the base commit `2787cb642` (main). No implementation existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `crates/deep-canvas-motion/src/module.rs` (`channels`, `clock`, `compile`,
`PLANTED`), `program.rs` (`Options`, `Planted`, `compile_with`, `state`, `evaluate`, `compiled()`),
`program/groups.rs` (`constraint_slots`, `constrain`), `kept.rs` (`Evaluated::at`), `doc.rs` (the constraint kinds
motion reads), `crates/deep-marks-render/tests/no_alloc.rs` (the counting allocator), `crates/deep-show/src/frames.rs`
(`eval`'s `nodes`, `frames`' `ran` and `allocs`), `counting.rs`, `main.rs` (the scenario's `planted`),
`crates/deep-motion/src/main.rs` (`eval` and its planted names), `scripts/benchmark.mjs` (`parseInstructions`),
`scripts/throttle.mjs`, the suites `tests/acceptance/489/` and `495/` (their helpers, how they drive `deep-motion` and
`deep-show`), and `tests/acceptance/4372/`, `2700/` (a probe crate outside the workspace) and `4868/`
(`program::compiled()`).

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/2659/allocations.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/2659/evaluations.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/2659/dirty.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/2659/channels.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/2659/instructions.test.mjs
```

Every cargo build inside these files asks the throttle for a build grant with `--wait 60`, and builds with
`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0` into the checkout's `target/` (or `CARGO_TARGET_DIR`).
`instructions.test.mjs` takes its readings under a `timed` grant through `measure.mjs`. A grant that doesn't come
fails the test with `INCONCLUSIVE: no … grant`, never a pass. `lane.json` runs the folder alone.

`probe/` is a small crate outside the workspace (its empty `[workspace]` table) with two
binaries, `kinds` and `planted`, that compile documents with `Program::compile_with`, evaluate the first frame, and
count the heap allocations of the next 100 frames' `Program::evaluate` calls as `no_alloc.rs` counts them: a global
allocator that counts `alloc` and `realloc` on the evaluating thread while counting is on. `lib.mjs` lays a copy at
`target/acceptance-2659/probe` (its path dependencies pointed at this checkout's crates from there, its lockfile
started from the checkout's `Cargo.lock`, so it builds the versions the workspace pins) and builds it `--offline` with
`--target-dir target/acceptance-2659`. The crate builds `deep-canvas`, `deep-canvas-marks` and `deep-canvas-motion`
at opt-level 3, as the workspace's dev profile does.

### The merge base's channels

`record-base.mjs` wrote `fixtures/documents.json` and `fixtures/base-hashes.json` on the merge base:
`npm ci`, then `PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node
tests/acceptance/2659/record-base.mjs`. It runs the #489 and #495 suites with Vitest once, with
`record/recorder.mjs` as a setup file that notes every line those suites send to `deep-motion eval` and every
document in what they send to `deep-show run` or `deep-gpu run` (and runs their `cargo` builds through
`scripts/lease`), then evaluates each recorded fixture through the base's `deep-motion eval` and keeps the hashes.
Both files are the merge base's record; never rewrite them on the change. They were recorded on
`e9e8dbbd4`, which is `2787cb642` with only this folder added (BASE-FAILURE.txt). Each fixture's played and sought
lines go to `deep-motion eval` one line a process, hashed frame by frame, so no answer is held as one string.

### One edit outside this folder

This job writes only this folder. `node scripts/repo-rules.mjs` reports `FAIL deps:` for `probe/Cargo.toml`'s three
dependencies until `scripts/repo-rules.json` lists them, as it lists `tests/acceptance/2700/probe/Cargo.toml`'s; the
implementer adds:

```json
"tests/acceptance/2659/probe/Cargo.toml": {
  "dependencies": {
    "deep-canvas-motion": { "spec": "* path=../../../../crates/deep-canvas-motion", "why": "Issue #2659: the acceptance probe compiles and evaluates motion programs through the module's public entry, built from each checkout's own copy; test-only, outside the workspace." },
    "deep-fonts": { "spec": "* path=../../../../crates/deep-fonts", "why": "Issue #2659: every binary linking deep-text sets the font folder's reader (#4394); test-only, outside the workspace." },
    "serde_json": { "spec": "^1", "why": "Issue #2659: the probe reads its documents and prints its counts as JSON, with the motion module's own serde_json features; already in the tree, test-only." }
  }
}
```

## Criteria to tests

Each ID is `#2659.` and the first 8 hex of the SHA-256 of the criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`).

| ID | Criterion | Tests | Wrong program each fails on |
|---|---|---|---|
| `#2659.f35986aa` | After the first frame, 100 frames of a document that holds one constraint of each kind allocate nothing; on the merge base each frame allocates, and the test fails naming the kind and the count | `allocations.test.mjs`, first test: the probe's `kinds` on one document holding all ten kinds motion fills and on one document for each kind alone, 100 frames 1/60 s apart after the frame at 0 | The merge base: `constrain` builds `constraint_slots(k)`'s vectors and its `after` vector every step |
| `#2659.3e9a4976` | A planted constraint that builds one vector per frame fails that test, naming it | `allocations.test.mjs`, second test: the probe's `planted`, the same documents under `Planted::ConstraintBuildsVectorPerFrame`; the first test's judge must name a constraint kind's document, and one document must allocate at least once a frame | A plant the allocation judge doesn't see; at the base the variant doesn't exist, so `planted` doesn't build |
| `#2659.92efd195` | A frame of 2,000 animated items evaluates the program once, counted by the test; on the merge base 2,001 times | `evaluations.test.mjs`: 2,000 rects, each with one channel of four linear keys, shown in `deep-show run`; two live `eval` calls one frame apart; the second's `evaluations` must be 1 | The merge base: each item's `motion.channels` node and the document's `motion.clock` node each evaluate the whole program (`kept.rs`'s `Evaluated::at`) |
| `#2659.55048994` | A frame of 2,000 animated items retires at most 1.2 times the instructions per item of a frame of 200, over 15 alternated rounds (drafted) | `instructions.test.mjs`, readings from `measure.mjs` under a timed grant | The merge base: a frame's cost is quadratic in its animated items |
| `#2659.c7555f79` | With one item's key changed between two frames, only that item's node and the nodes that read it run on the second, as today; a planted module whose shared evaluation marks every item changed fails, naming the nodes it ran | `dirty.test.mjs`: 200 animated rects, one moving at t = 5 s and 199 held past their last key; the second of two live `eval` calls one frame apart runs no node of a held item, and some node of the moving one | `deep-show run` with `planted: "shared_evaluation_marks_every_item_changed"`: the second test must find nodes of held items that ran |
| `#2659.93e36beb` | The evaluated channels of every fixture in `tests/acceptance/489/` and `495/` hash the same as on the merge base, at 120 sampled times each, played and sought | `channels.test.mjs`, first test, against `fixtures/base-hashes.json`; its second test plants `deep-motion eval`'s existing `spring_drops_velocity` and must see hashes change | Any program that changes an evaluated value, such as `spring_drops_velocity` |

## Surfaces the implementation adds

| Surface | Shape | Meaning |
|---|---|---|
| `deep_canvas_motion::program::Planted::ConstraintBuildsVectorPerFrame` | a unit variant of the program's `Planted`, passed as `Options { planted, .. }` to `Program::compile_with` | Every constraint step builds one heap vector (a `Vec` of at least one element, say of its writes) each time it runs, and drops it; every value is the shipped program's |
| `evaluations` on a `deep-show run` `eval` reply | a whole number beside `nodes`, on a live (`clean` false) `eval` call | How many whole evaluations of a motion program (calls of `Program::evaluate` or `Program::evaluate_local`, from any thread) the frame the call ran made; a frame that evaluates the shared program once reads 1 |
| `planted: "shared_evaluation_marks_every_item_changed"` | the `deep-show run` scenario's `planted`, listed in `deep_canvas_motion::module::PLANTED` | The motion module's one shared evaluation marks every animated item's node changed each frame it runs, so each item node runs though its values didn't change; values unchanged |

The planted names are reachable only by passing them; the shipped program never sets one. `evaluations` is the
smallest count the test can read from outside: the base keeps a count of compiles the same way (`program::compiled()`,
#4868).

## Readings where the issue leaves a choice

- **"One constraint of each kind the design lists"** is each kind motion fills (Constraint: Semantics): `child_of`,
  `follow_path`, `look_at`, `copy`, `limit`, `reach2`, `follow_tip`, `distance`, `spring_chain` and `rest_on`.
  `follow_stream` is the data module's, the bone forms skin's, the relations marks2d's and `glued` the popup
  module's; none is a motion program's step. The document holding all ten gives each its own owner beside one moving
  item, `ping`; each kind is also counted in a document of its own, so a failure names the kind.
- **"Counted as `no_alloc.rs` counts"**: the same counting allocator around `Program::evaluate(t, Validity::Full,
  &mut state)` on one state, after one warm-up frame at 0.
- **"Animated items"** are rects with one keyed channel of four linear keys each on `at/pos/0` (the issue's comment:
  #489's criterion-8 document), shown through `deep-show run`.
- **A frame** for the evaluation count is the second of two live `eval` calls at 1 s and 1 s + 1/60 s, so compiles and
  first-frame work aren't counted.
- **Instructions per item** are a frame's instructions retired over its items: per process `/usr/bin/time -l`
  (`parseInstructions`), a `deep-show run` with 32 `frames` less one with 2, over 30 frames; each run first makes one `eval` call at 0 so
  the document has a session (a `frames` call alone answers `no_revision` at the base), and the two runs' equal
  pre-calls cancel. A round runs both sizes,
  their order swapped each round. The criterion holds when the median of the 15 rounds' ratios (2,000-item per item
  over 200-item per item) is at most 1.2. A round with no count is `INCONCLUSIVE`, which fails. Instruction counts
  don't wait for a quiet machine; each round's one-minute load is shown with it.
- **"One item's key changed between two frames"**: one item's channel moves between two frames while every other
  animated item is held past its last key, so only one item's evaluated values change. "The nodes that read it" are
  document nodes; no node of another item may run.
- **"Every fixture"** is every document line the two suites send to `deep-motion eval` (less the `times`, `timing`
  and any line with `planted`, which is a suite's wrong program) and every document in what they send to `deep-show`
  or `deep-gpu`, recorded once on the merge base, deduplicated. **Evaluated channels** are `deep-motion eval`'s frames
  (or its refusal) at 120 seeded times within the document's span; **played** is one line with the times ascending,
  **sought** one line with them shuffled; each hash is over the frames in time order.

## Not asserted

- The design's "≤ 100 ns per channel" and the issue comment's `scheduler_ms`: no criterion names a time.
- Allocations of the canvas core's frame outside the motion program (`frames`' `allocs`): AC1 names the constraint's
  frames.
