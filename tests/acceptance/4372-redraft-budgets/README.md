# Acceptance tests for #4372's merge and #3903 budgets, as the owner set them on Dec 4, redrafted blind

Written blind from issue #4372, the design it links and the base commit `7fd6b13eb` ("Merge pull request #4687 …"),
by a job that never saw an implementation and read no other branch, pull request or `tests/acceptance/4372/` of any
other ref. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

Two readings only, each as the owner's Dec 4 note under its criterion says:

| ID | Reading | Test | Planted twin |
|---|---|---|---|
| `#4372.b49eb497` | its 10k-item merge only: a 10,000-item `heavy.scene` merge under 25 ms, read from the answer's `timing.merge_ms`; `timing.check_ms` (#4419's checks of the merged document and its sides) is not counted | `merge.test.mjs`, first test | `merge.test.mjs`, second test |
| `#4372.7fb08c63` | `#3903` only: canvas-game-state's deep-gpu run peaks under 200 MB resident above deep-gpu's floor, the run's peak resident less the peak of the same deep-gpu commands on a document with no items | `game-state.test.mjs`, first test | `game-state.test.mjs`, second test |

The criterion's other parts (p95 patch apply, heap growth, zero allocations, `#4305`) have no tests here.

## What was read

- Issue #4372: its Scope, its five criteria, the owner's two Dec 4 notes, Proof ("before/after p50/p95
  patch/merge/undo/memory runs on the reference Mac (`heavy.scene`, `#3903`, `#4305`)") and Runs on.
- Issue #3903, named by the criterion: canvas-game-state's `deep-gpu run` peaks at 3.2 GB drawing 30 frames of an
  instancer of 100,000 slots a logic program feeds.
- `docs/canvas-primitives.md` The path grammar and The cost model (where `heavy.scene` is defined: two writer layers,
  8 mesh assets of 100,000 triangles placed once, a 12-triangle box placed 9,992 times, 4,996 in each layer, 4 images
  of 2,048 × 2,048 px rgba8 with 12 mips, 4 lights), `docs/technical-design.md` Numbers (a timing result comes from
  five runs after warm-up; PASS when all five are within the limit). `node scripts/design-section.mjs --issue 4372`
  prints BLOCKED at the base (the issue is closed), so the three linked sections were read by anchor.
- At the base, for surfaces only: `crates/deep-canvas/src/main.rs` (`deep-canvas merge`: a line `{base, a, b,
  writers?}`, answer `{outcome, doc, hash}`; no `timing`), `crates/deep-canvas/src/document/merge.rs` (`merge_as`, the
  side checks with `writers`), `benchmarks/canvas.mjs` (`merge-10k`, the merge benchmark: two writers' 10,000-item
  revisions of one base through `deep-canvas merge`, debug build), `tests/acceptance/96/budgets.test.ts` (the 200 ms
  merge budget), `benchmarks/game-state.mjs` and `benchmarks/canvas.mjs` (`release`, `once`, `runs`),
  `benchmarks/tasks/0146-canvas-game-state.json`, `scripts/benchmark.mjs` (`fingerprint`, `idleMark`, `idleSince`,
  `judgeLimit`, `parsePeakRss`), `scripts/throttle.mjs` and `scripts/lanes-lists.mjs` (the `lane.json` shape).

## The surfaces each test drives

### `#4372.b49eb497`: `deep-canvas merge`

Built `cargo build --locked -p deep-canvas --bin deep-canvas` (the debug build #96's budgets and the `merge-10k`
benchmark run), run as `$CARGO_TARGET_DIR/debug/deep-canvas merge` (or `target/` when unset), one JSON line in, one out:

```json
{"base": <heavy.scene>, "a": <alpha's revision>, "b": <bravo's revision>,
 "writers": {"a": "agent:thread-alpha", "b": "agent:thread-bravo"}, "include": ["timing"]}
```

- `heavy.scene` (`heavyScene()` in `helpers.mjs`): a `scene` document with layers `alpha-main` (`agent:thread-alpha`)
  and `bravo-main` (`agent:thread-bravo`); assets `mesh0`–`mesh7` and `image0`–`image3`, each named by sha256; in each
  layer 4 `mesh.asset@1` items, 4,996 `mark.box@1` items, 2 `light.point@1` and 2 `material@1` whose `maps.base_color`
  is one of the images, and a `camera@1` in alpha's. 10,000 placements (8 meshes, 9,992 boxes), 10,009 items in all.
  The merge reads only the document, so the asset bytes are not made; their sha256 names are fixed strings' hashes.
- Alpha's revision moves each of alpha's 4,996 boxes up 1 (`at.pos`), bravo's each of bravo's up 2: value changes,
  each in its own writer's layer, so the merge is clean and `writers` makes #4419's side checks run.
- Read from each answer: `outcome` is `merged`; `doc.items` keeps all 10,009; `timing.check_ms` is a number; the
  reading is `timing.merge_ms`.

### `#4372.7fb08c63`: `deep-gpu run`, canvas-game-state's run and its floor

- The programs: `crowd` and `fogger`, benchmarks/game-state.mjs's WebAssembly text verbatim, assembled by #544's
  assembler (`cargo build --locked --release --manifest-path tests/acceptance/544/wat/Cargo.toml`, its own target folder
  `$CARGO_TARGET_DIR/acceptance-4372-wat`), as game-state.mjs does.
- Built `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, as game-state.mjs's `release` does.
- The run: one process of `/usr/bin/time -l $CARGO_TARGET_DIR/release/deep-gpu run` given game-state.mjs's deep-gpu
  line: `{"out": <folder>, "calls": [view3d swarm, view3d field]}`, each `{"call": "view3d", "doc": <file>, "look": <the
  plain-538 look built from tests/acceptance/465/fixtures/look.json>, "size", "fps": 60, "frames": 30, "counts": true,
  "timings": true, "assets": {<sha>: <wasm path>}}`. `swarm` is the fed instancer: `instance@1` of 100,000 slots whose
  `live`, `gen` and `pos` are the `crowd` logic program's columns; `field` the 256 × 256 plate whose overlay `fogger`
  feeds. Both documents are game-state.mjs's, unchanged.
- The floor: the same line, the same calls with the same look, sizes, frames and assets, on the same two documents with
  `items: {}`, everything else unchanged. The document's `camera` then names no item, and at the base `deep-gpu run`
  answers each such view `{"code": "ref_unresolved", "reason": "camera"}` (probed once on this base: `ok: true`, both
  replies that refusal, 166,330,368 bytes peak resident). The owner's note defines the floor as these commands on a
  document with no items, so that refusal is the floor's answer, not an error.
- The run's answer must be `ok: true` with no reply carrying a `code`; the floor's must be `ok: true` with no reply
  carrying a code other than that missing-camera refusal.
- Peak resident of each process: `/usr/bin/time -l`'s `maximum resident set size`, read by `parsePeakRss`.
- The reading: (run's peak − floor's peak) / 10⁶, in MB. 200 MB is read as 200 × 10⁶ bytes, the stricter of MB and MiB.

## How each reading is taken and judged

- Five runs after a warm-up, as the issue's Proof and the design's Numbers ask: one discarded warm-up, then five, each a
  fresh process (for #3903, a run process then a floor process, the pair being one run).
- With each reading: `fingerprint()` (model, chip, memory, power, Low Power Mode, thermal state, macOS build), the
  one-minute load at its start and end, and `idleSince` over it in thousandths of a core. The test prints every reading
  and its verdict as a `node:test` diagnostic.
- Judged by `judgeLimit` from `scripts/benchmark.mjs` (limit 25 ms, then 200 MB) on the five readings, given the first
  fingerprint whose power, Low Power Mode or thermal state is off (else the first). The test passes only on `PASS`:
  all five within the limit on a reference Mac on mains, Low Power Mode off, thermal state nominal and each run leaving
  at least one core idle. Anywhere else the verdict is INCONCLUSIVE and the test fails, naming why.

## Planted twins

Each runs anywhere, on a fixed reference-Mac fingerprint with idle cores, through the same reading and judging helpers:

- Merge: five answers `{timing: {merge_ms: 13–16, check_ms: 30}}` read PASS; the same merges from a planted program
  whose `merge_ms` counts the checks (43–46) read FAIL; answers with no `timing` (the base's) read BLOCKED.
- #3903: run peaks of 379–390 MB over a 260 MB floor read PASS (about 120–130 MB above it), which a reading that
  forgot to subtract the floor would turn to FAIL (shown: the raw peaks read FAIL); a run that holds its fed columns as
  JSON (2.8 GB more) reads FAIL.

## Running it

```
CARGO_TARGET_DIR=<this tree's target> PATH=/opt/homebrew/opt/rustup/bin:$PATH \
  node scripts/throttle.mjs timed --wait 600 -- node --test tests/acceptance/4372-redraft-budgets/
```

`lane.json`: alone, both files timed and slow, since each builds with cargo, the #3903 file draws on the GPU, and
both are budgets judged on five runs that nothing else may run beside.

Base results are in `BASE-FAILURE.txt`, the twins' in `TWINS-RUN.txt`.
