# #980, budget criterion, redrafted blind for #4688

Criterion **#980.238de3e1**: "Budget, a proposal until measured on the reference Mac in the local preflight: a model of
2,000 live entities, 40 queues, 30 resources and 10 conveyors steps in under 0.3 ms a step."

Written blind from issue #980's body, issue #4609's body (the timing rule on main), and the base commit `98d8c9d0e` as
exported, by a job that never saw #980's own tests. The whole criterion is in scope.

## What was read

- Issue #980's body and #4609's body.
- `docs/technical-design.md`: How we know version 0 works (with Dogfooding and the reference Macs' rule: a timing run
  counts by the cores it left idle, read from the per-core counters; the one-minute load is a reading).
- `docs/parallel-proof.md` section 12a (Budget windows), `AGENTS.md`, `GLOSSARY.md`.
- Sources, to learn the surfaces: `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`,
  `idleSince`), `packs/process-1.0.0/pack.json` and `src/process.rs` (process@1's exports, `process.state@1`'s header,
  the step contract, the arrays `stats` writes and their order), `scripts/process-pack.mjs` (how the pack's own fixture
  programs lay out a model), `crates/deep-logic` (`first_party`, `playback`, `view`, `frame` and its `eval_ns`, the
  write region laid out in declaration order with each array 8-byte aligned), `crates/deep-canvas-sandbox/src/link.rs`
  (what a relocatable program object must hold), and the conventions of suites `190`, `953-redraft-3442`, `1255`,
  `1015-redraft-4644a`, `3502` and `1832`'s README (the line form of a twin). Nothing is imported from another suite.

## Run it

Node 24, from the checkout root, on the reference Mac:

```sh
node --test tests/acceptance/980-redraft-4688/budget.test.mjs
```

The test builds `deep-logic` itself in the release profile, as the base's logic benchmarks (`benchmarks/logic.mjs`,
`benchmarks/step-blocks.mjs`) build what they time: `cargo build --locked --release -p deep-logic --bin deep-logic`,
honoring `CARGO_TARGET_DIR`, from `target/release/deep-logic`. It copies the binary to a temporary folder it deletes;
both the playback and the timed view run that binary. No `npm run build` is needed: `scripts/benchmark.mjs` is plain JavaScript. The file runs alone (`lane.json`):
it times steps.

## The surface

- `{"call": "first_party"}` gives process@1's declared exports and its reference library (the one library of the pack
  that implements `process@1`, with its asset).
- The model's program is a relocatable WebAssembly object this suite encodes itself (`model.mjs`, `driver`): it imports
  `env.__linear_memory` and `lib:process@1`'s `sink`, `resource`, `request`, `queue`, `conveyor`, `source` and `stats`
  with the signatures the interface declares, carries a `linking` section whose symbol table names each import, and a
  `reloc.CODE` section with a function-index relocation for each call. It lays the model out as the pack's own fixture
  programs do: `process.state@1` at 1 MiB, the arrays at 4096, a one-byte data segment past the write region so the
  library's data lands after it, 32 pages.
- The piece is one `logic@1` item, `model`, at 60 steps a second, linking `process_ref` by name and asset, declaring
  `process: {kinds: ["case"]}`, fuel 10,000,000 a step, and writes in the order and sizes `stats` writes them, plus
  `built`, the value each builder call returned.

## The model (the reading where the criterion leaves a choice)

Ten identical lines, each: source → queue → request (resource a) → queue → request (resource b) → queue → conveyor →
queue → request (resource c) → sink. That is 40 queues, 30 resources of capacity 64 (one request station each), 10
conveyors (10 m, 0.5 m/s, 0.4 m spacing: 1,200 ticks end to end, 48 ticks of spacing), 10 sources and 10 sinks: 100
stations. A tick is 1/60 s. Each source makes one case a second (every 60 ticks). Line L holds a case 3,601 + 6L ticks
at resource a, 3,602 at b and 3,597 − 6L at c, so a case is in the system exactly 12,000 ticks (200 s) and never waits:
by Little's law each line holds 200 cases and the model 2,000, exactly, from tick 11,940 on. The holds' offsets spread
the lines' events across the ticks. One kind, 2,048 entity rows, a ring of 64 departures (as the pack's fixtures lay
it), the statistics window at its default 3,600 s and the warm-up at 0.

A step is one call of the item's `step`: `stats(s, n, writes)`. The first 3,720 steps run 60 ticks each (62 minutes of
model time), so the statistics are past their first window and read the sliding one; every step after runs one tick.
The steps timed are those, the model's steady state.

## What the test asserts

On any machine, from `playback` of the first 3,730 steps at steps 3,720 to 3,729: every builder call was taken at the
index it was built in; the clock reads 3,720 × 60 + (k − 3,720) ticks run; the window is 3,600 s past a 0 s warm-up and
full; the live count is 2,000, 2,000 rows are in use and made less taken out is 2,000; each station's count is what its
line's schedule gives at that tick (worked out in `expectedAt` from the arrivals and holds, not from the library); the
live rows sit at those stations; every conveyor carries cases; each resource's busy count is its request station's
count; each capacity is 64.

Timed, through a live view (`view`, then `frame`): the view is sought to step 3,730, 300 one-step frames warm it, then
five runs of one-step frames, each at least 300 frames and at least 600 ms. A frame's `eval_ns` is the step's CPU time
in the logic module (`deep-logic`'s live worker, the thread's CPU clock), the step and any checkpoint it takes included.
A run's reading is its frames' mean `eval_ns`, in ms: the run's time a step. `judgeLimit` gets the five readings, limit
0.3 ms, the machine's `fingerprint()`, each run's `idle` (`idleMark()` before, `idleSince()` after) and each run's
`loads` (`os.loadavg()[0]` at its start and end).

The load is pinned: before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced by one that reads the core
count plus one and `syncBuiltinESMExports()` is called, so every `loads` reading is above the cores while `os.cpus()`,
and so `idle`, stays real. Then:

- PASS passes; FAIL fails; BLOCKED fails.
- On a fit reference Mac (model, chip and memory of one of `references`, mains power, Low Power Mode off, thermal state
  nominal, a macOS build) with every run's `idle` at 1,000 or more, INCONCLUSIVE fails the test.
- Any other INCONCLUSIVE (not a reference Mac, battery, thermal, a run with under one core idle) skips with a message
  starting `INCONCLUSIVE`, never a pass.

## The twin

`twins/judge-reads-load/lines.json` (line form, `tests/acceptance/1832/README.md`) edits `judgeLimit` in
`scripts/benchmark.mjs` to decide by the load: INCONCLUSIVE when any run's `loads` reading, start or end, is at or above
`cpus().length`, and `idle` ignored. Its `find` matches one place in the file at the base. Under it the planted load
makes every verdict INCONCLUSIVE, so on a fit reference Mac with idle cores the test fails at its assertion on the
verdict. Off a reference Mac the twin's run skips, as the real judge's does.

## What this suite doesn't prove

- That the scheduled budget window measures this criterion: no task of `benchmarks/budgets.json` is added or checked;
  "in the local preflight" is read as this timed file run alone on a reference Mac.
- Other model shapes: queues that hold waiting cases, packs and batches, exponential sources, or a ring large enough to
  keep every departure of the window. The model is one steady reading of the criterion's counts; a heavier one (a ring
  of thousands of records scanned every step) could cost more a step.
- The web player or headless Chrome: the step is timed on this host's `deep-logic` only.
