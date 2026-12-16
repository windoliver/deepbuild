# Blind redraft for #4688 of #3979's concurrent synchronous queries, draft b

One criterion, `#3979.3b1d1d7a`: "Two concurrent logic items issuing 500 synchronous queries each in step `k` finish
within 1.0 ms total on a 2,000-shape level and change 0 physics state bits."

## What was read

Written blind at base `a636fdc71` from: issue #3979's and #4688's bodies; `docs/canvas-primitives.md` (Logic: between-step
services, and the `logic@1` fields and trap kinds it points to), since `scripts/design-section.mjs --issue 3979` refuses a
closed issue; `docs/technical-design.md` (How we know version 0 works); `AGENTS.md`, `GLOSSARY.md`. At the base, for the
surface only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
`crates/deep-logic/src/services.rs` and `world.rs` (a step record's `query_ns` and `world_hashes`),
`crates/deep-show/src/picks.rs` and `logic.rs` (the `logic` call), `crates/deep-play/src/cast.rs`,
`crates/deep-physics-rapier/src/cast.rs` (the request and result layouts), `crates/deep-sandbox-wasmtime/src/lib.rs` (the
import's signature), `crates/deep-logic/src/piece.rs` (fuel budgets); and, for conventions only,
`tests/acceptance/213/` (its `deep-show run` scenario and scene shape), `tests/acceptance/2009/helpers.ts` (a world's
fields), `tests/acceptance/1434-redraft-4688/` (the idle rule's judging, copied as its line twin) and
`tests/acceptance/1832/README.md` (the line form). No `tests/acceptance/3979*` folder was read. Nothing is imported from
another suite.

## Run

```sh
npx vitest run tests/acceptance/3979-redraft-4688-b
npx tsc -p tests/acceptance/3979-redraft-4688-b --noEmit
```

The file builds `cargo build --locked --release -p deep-show --bin deep-show` once and drives `deep-show run` with one
scenario line: a `deep_show` call presenting the level, then a `logic` call of 31 steps. `lane.json` runs the folder alone
and lists `concurrent.test.ts` timed. Expected wall time, build excluded: a few minutes (nine `deep-show` runs).

## The level and the programs

- **The level**: one 120 Hz rapier3d world, `level`, of 2,000 shapes: 1,999 static 0.8 m crates on a 2 m grid of 50 × 40
  and one dynamic ball falling from (49, 6, 40), so the state a query reads moves from step to step.
- **The seekers**: two `logic@1` items at 60 Hz, `seeker_a` and `seeker_b`, each declaring `services:
  {"physics.query_sync@1": {"max_per_step": 1024}}` and a fuel budget of 8,000,000. Each program, assembled here as
  WebAssembly bytes, imports `physics.query_sync@1.query (request: i32, result: i32)` and at step 30 (k) calls it 500
  times on 500 requests a data segment holds (rays down onto the crates, rays across the ball's path, sphere sweeps and
  box overlaps, in `physics.cast@1`'s 160-byte layout), folding each 520-byte result into an FNV-1a digest. It writes
  `hits` (the sum of the hit counts), `digest` and `calls`. Both items ask the same 500 requests.

## Tests

| Test | Expected values |
|---|---|
| *... change 0 physics state bits* | Three runs: both seekers asking 500, both asking nothing, `seeker_a` alone asking 500. At step 30 each asking seeker made 500 calls and found over 250 hits; both seekers' `hits` and `digest` are equal and equal `seeker_a`'s alone. At every step 0 to 30 the record's `world_hashes` with 1,000 queries asked, and with 500, equal those with none asked |
| *... finish within 1.0 ms total on a 2,000-shape level* | Per run: the two seekers' `query_ns` at step 30, summed, in ms, each seeker having made 500 calls. A warm-up, then five runs judged by `judgeLimit` with limit 1.0 |

## The timing rule (#4609, #4688)

Each run is one whole `deep-show` process, seconds long, so `idleMark()` right before it and `idleSince(mark)` right after
read the cores it left idle. Before `scripts/benchmark.mjs` is imported, the test replaces `os.loadavg` with one answering
the core count plus 8 and calls `syncBuiltinESMExports()`; every `loads` reading handed to the judge is that planted load.
FAIL fails and PASS passes. Otherwise, on a fit reference Mac (the judge's own PASS for five runs of 0 against 1, idle 1000
each) with every run's idle at 1000 or more, a verdict that isn't PASS fails the test, since the judge read the load;
anything else is skipped with a message starting `INCONCLUSIVE`.

## Wrong programs

`twins.json` names two line twins for the criterion:

- `decides-by-load` edits `judgeLimit` in `scripts/benchmark.mjs` to call a run loaded when its one-minute load is not
  under the cores, ignoring `idle`. With the planted load, every run reads loaded, and on a fit Mac with spare cores the
  timing test fails at its `toBe('PASS')`.
- `query-steps-world` edits the in-step service in `crates/deep-play/src/cast.rs`: each call steps the frozen world one
  more step before answering and stores the hash of what it left. The seekers then read a moving ball, so their digests
  differ from each other and from the lone seeker's, and step 30's `world_hashes` differ from the quiet run's: the state
  test fails. Each call also costs a world step, so the timing runs go far over 1.0 ms and the judge's FAIL fails it.

## Readings where the issue leaves a choice

- **"Within 1.0 ms total"** is read as the sum of both items' `query_ns` at step k, the time their calls took, not the
  wall time of a step in which they may run side by side; the sum is the stricter reading.
- **"Change 0 physics state bits"** is read through the step record's `world_hashes`, the hash of each world as the
  service holds it for the step, compared at every step with a run whose items ask nothing, and through both items
  reading the same bytes as one item alone. The suite has no read of the world's raw bits beside those hashes.
- **"Concurrent"** is two items at one step rate in one document, so they step at the same times; whether the module puts
  them on two threads is not observed here.
- **k** is step 30, so the ball has fallen for half a second before the queries.
