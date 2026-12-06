# Acceptance tests for #4284: where a batch of worlds spends its time

Written first, blind, from issue #4284 (its title and body), the four design sections it links and the base commit
`8499761b0` (origin/main, which holds `c228d141b`), by a job that never saw the work; none was in what it could read.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

The issue is a spike: a reading, not a change to the wrapper, the bake, the replica or the GPU layer. Its work is kept in
`docs/spikes/4284/`, as #3444's, #3222's and #2175's are, and these tests read what is kept there: the record and the
report. Every rate, sum, share, "within" and crossing is worked out here from the record's own rows, never taken on the
spike's word (invariant 1). A missing record, report or row is a failure or `BLOCKED`, never a pass (invariant 2). No
test runs the spike, cargo, a binary or the GPU, and none takes or judges a time.

## What was read

- Issue #4284: title and body (Scope, six acceptance criteria, Proof, Runs on). No comment and no pull request.
- The design through `node scripts/design-section.mjs --issue 4284`: The physics module (`docs/technical-design.md`),
  World and backend `physics.world@1`, Determinism class and Physics: behavior kit (`docs/canvas-primitives.md`).
- At the base, for names, shapes and conventions only, never for an expected value: `AGENTS.md`, the ADR on comments,
  `tests/acceptance/3444/` (README, `validate.mjs`'s `holds` and `stateOf`, its tests) with `docs/spikes/3444/`,
  `tests/acceptance/4373/` with `spikes/4373/`, `docs/spikes/3222/`, `docs/spikes/2175/`; `scripts/lanes-lists.mjs`
  (`laneLists`), `scripts/alone-lint.mjs`, `scripts/twins-lint.mjs`, `scripts/proof-change.mjs` (`TAG`, `criterionId`),
  `scripts/benchmark.mjs` (`fingerprint`); the names of `crates/deep-physics-rapier/tests/`, `crates/deep-replica/src/`,
  `packages/checks/playtest/` and `crates/deep-gpu-layer/src/particles/stepped.rs` (#853's stepped state).

## Files

| File | Criterion | What it holds |
|---|---|---|
| `ac1-steps-a-second.test.mjs` | AC1 `#4284.9fac5c14` | the 18-row table of steps a second, and its planted twins |
| `ac2-step-parts.test.mjs` | AC2 `#4284.e816d70f` | the wrapper's and the replica's step parts and start cost, and its planted twins |
| `ac3-copies-alone.test.mjs` | AC3 `#4284.3d3d5610` | each copy's hashes in a batch on every core against alone, the shared-buffer batch, and its planted twins |
| `ac4-gpu-fixtures.test.mjs` | AC4 `#4284.898dc042` | the four kit fixtures in float and integer steps, their classes and hashes, and its planted twins |
| `ac5-gpu-crossing.test.mjs` | AC5 `#4284.7a3de8cb` | the crossing worked out from 24 rows, or "none did up to 4,096 copies", and its planted twins |
| `ac6-design-lines.test.mjs` | AC6 `#4284.1c00b618` | the report's last section and no verdict, and its planted twins |
| `spike.mjs` | all | reads the record and report; one check a criterion, each returning its problems |
| `example.mjs` | all | a well-formed spike in the shape below, with made-up numbers |
| `planted.mjs` | all | `caught`: the example reads clean and a planted copy of it fails as named |
| `BASE-FAILURE.txt` | all | the suite's run at the base: each criterion BLOCKED with no record, each planted twin caught |

Each test file holds two tests: the criterion's, on `docs/spikes/4284/`, and `planted for ACn`, which runs the same
check on wrong records (the planted twins, each an edit of `example.mjs`'s spike) and requires each to fail naming what
its criterion names, after the well-formed example reads clean.

## How to run

```sh
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/4284/
```

Node 24 and `git` on `PATH`; nothing built: no cargo, no binary, no GPU, no network. Git is read once, for whether the
record's `main` is a commit of this checkout. The suite reads two small files and takes well under a second.

There is no `lane.json`: a lane file puts its folder in the alone block (`scripts/lanes-lists.mjs`), and its `why`
must be `binary`, `timing` or `shared: <resource>` (`scripts/alone-lint.mjs`). No file here starts a binary, times
anything or shares a resource, so the suite runs in the parallel block, with no timed or slow file.

## The record the implementer writes

`docs/spikes/4284/record.json` and the report `docs/spikes/4284/README.md`. Scripts, probes and raw run outputs are the
implementer's to keep beside them (or in `spikes/4284/`); the tests read only these two files. Names below that the
issue doesn't give are this suite's choice and a requirement on the implementer. Other fields are allowed and not read.

```json
{ "main": "<full hash of the main commit the readings ran on>",
  "machines": {
    "reference": { "model": "Mac17,10", "chip": "Apple M5 Max", "cores": 18, "gpu": "Apple M5 Max" },
    "second":    { "model": "...", "cores": 8, "gpu": "..." }  or  { "blocked": "<why, naming the machine that is missing>" } },
  "worlds": {
    "cart_pole": { "bodies": 2, "joints": 2, "asleep": 0 },
    "figure_30": { "bodies": 30, "joints": 29, "floor": true, "asleep": 0 },
    "boxes_800": { "bodies": 800, "joints": 0, "floor": true, "asleep": 0 } },
  "throughput": [ { "world": "cart_pole", "way": "backend", "threads": 1, "steps": 1530000, "seconds": 10,
                    "machine": "reference", "load": { "start": 41.2, "end": 40.6 } } ],
  "parts": [ { "world": "cart_pole", "way": "wrapper", "steps": 12000, "whole_ns": 1000,
               "parts_ns": { "backend_step": 700, "occurrences": 80, "hash": 60, "ring": 90, "logic": 0 },
               "start_ns": 250000, "machine": "reference", "load": { "start": 41.2, "end": 40.6 } } ],
  "copies": {
    "batches": [ { "world": "cart_pole", "threads": 18, "checkpoints": [60, 120, 180],
                   "batch": [["<hash>", "<hash>", "<hash>"], ...], "alone": [[...], ...],
                   "machine": "reference", "load": { ... } } ],
    "planted": { "world": "cart_pole", "threads": 18, "shares": "one_buffer", "checkpoints": [...],
                 "batch": [[...]], "alone": [[...]], "failure": "copy 1 differs from itself stepped alone at step 120",
                 "machine": "reference", "load": { ... } } },
  "gpu": {
    "fixtures": [ { "fixture": "free_fall", "steps": "float", "on": "gpu", "machine": "reference",
                    "measured_m": 4.91, "hashes": ["<run 1>", "<run 2>"], "class": "same_machine" } ],
    "batches": [ { "fixture": "free_fall", "steps": "float", "copies": 64,
                   "gpu": { "steps": 64000, "seconds": 1 }, "cores": { "steps": 9000000, "seconds": 1 },
                   "machine": "reference", "load": { ... } } ],
    "crossing": { "fixture": "free_fall", "steps": "float", "copies": 4096 } } }
```

- Rows that carry a reading carry `machine`, a key of `machines` that isn't blocked and gives `model` and `cores`, and
  `load`, the machine's 1-minute load average at the reading's start and end. No row carries `budget`.
- `throughput`: one row each for the worlds `cart_pole`, `figure_30`, `boxes_800`, the ways `backend` (the backend
  called directly), `wrapper` (through the wrapper as a bake steps it) and `replica` (as a playtest's replica plays it
  headless), and `threads` 1 or the machine's `cores`: 18 rows. Steps a second is `steps / seconds`, over the batch.
- `parts`: one row each for the three worlds and the ways `wrapper` and `replica`: 6 rows. `whole_ns` is the step's
  whole time and `parts_ns` holds exactly `backend_step`, `occurrences`, `hash`, `ring`, `logic` (0 where a way runs
  none); their sum is within 5% of `whole_ns`. `start_ns` is the cost of starting one run.
- `copies.batches`: one per world, `threads` equal to the machine's `cores`, two or more rising `checkpoints`, and for
  two or more copies their hash at each checkpoint in the batch (`batch`) and stepped alone (`alone`), copy by copy.
  `copies.planted`: the batch whose copies share one buffer, the same shape, with `failure`, the batch check's message,
  which names `copy <n>` and `step <s>` where that copy's hashes differ.
- `gpu.fixtures`: the kit's `free_fall`, `projectile`, `bounce` (restitution 0.5 against 0.9 under max) and `slide`
  (friction 0.2 against 0.8 under geometric). Float steps: one row `on: "gpu"` on `reference`, two or more equal
  `hashes`, `class: "same_machine"`. Integer steps: one row each `on: "gpu"` on `reference` and on `second`, and
  `on: "cpu_native"` and `on: "cpu_wasm32"` on `reference`, every hash equal, `class: "exact"`. `class` is what the
  determinism check computes. A blocked `second` makes its rows `BLOCKED`, naming it.
- `gpu.batches`: one row each for the four fixtures, `steps` float and integer, and `copies` 64, 1,024 and 4,096: 24
  rows, each with the GPU's `{ steps, seconds }` and every core's for the same copies. `gpu.crossing` is the fixture,
  steps and copies of the smallest count at which a GPU rate passes every core's, or `null`.

## The report

`docs/spikes/4284/README.md`, Markdown:

- A table with a row for each `throughput` row whose cells hold its world and way (as the record names them), its
  thread count, its steps a second (within 1% of `steps / seconds`), its machine's `model` and its load at the start
  (within 0.1). No cell says budget.
- With no crossing, the words `none did up to 4,096 copies`; with one, its fixture and its copies.
- Its last heading is `## Proposed design lines`, holding four or more list lines that say how a batch runs on every
  core, the size and count past which a way on the GPU is worth building, the class such a world takes (`exact` or
  `same_machine`) and where it is refused unless it is exact.
- No verdict anywhere: none of PASS, PASSES, PASSED, FAIL, FAILS, FAILED, INCONCLUSIVE, INVALID in capitals.

## What isn't asserted

That the readings were really taken as the record says: a test reads kept files and can't re-time a run. That the
planted shared-buffer batch shares one buffer is the spike's program to show; the test proves only that its hashes
differ from alone and that its failure names a copy and step where they do.
