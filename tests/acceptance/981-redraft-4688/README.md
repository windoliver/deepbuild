# #981's budget criterion, drafted afresh under the idle-cores timing rule

Criterion `#981.7c601cf2`: "Budget, a proposal until measured on the reference Mac in the local preflight: 50 vehicles
on a graph of 400 edges step in under 0.2 ms a step, and a route search takes under 0.1 ms."

A blind redraft (design: Dogfooding; AGENTS.md: Proof), written from the issue, the design and the base commit
`98d8c9d0e` alone, with #4609's body for the timing rule now on main. It saw no other draft of this criterion's test and
no implementation discussion. The implementing agent doesn't edit this folder.

## What was read

- Issue #981's body (Scope, Fields, the eight criteria, Proof) and issue #4609's body.
- `docs/technical-design.md`: How we know version 0 works (with Dogfooding), Every task carries its own budgets, The
  reference Macs. `docs/parallel-proof.md` 12a. `AGENTS.md`, `GLOSSARY.md`.
- For surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`);
  `packs/lanes-1.0.0/` (`pack.json`, `LAYOUT.md`, the export signatures in `src/lanes.rs`); `scripts/lanes-pack.mjs`
  (how lanes@1's fixtures build a piece, a logic item with `lanes`, and a program that links lanes@1);
  `crates/deep-logic/src/{main.rs,lib.rs,live.rs,lanes.rs,links.rs,piece.rs,piece/checks.rs}` and
  `crates/deep-canvas-sandbox/src/link.rs` (the calls `first_party`, `view`, `frame`; what a frame's `eval_ns` times;
  item budgets; what a linked program object must hold); `tests/acceptance/190/helpers.ts`,
  `tests/acceptance/980/helpers.ts`, `tests/acceptance/980-redraft-ac9/` and `tests/acceptance/1832/README.md` (the
  line form) for conventions. Nothing of theirs is imported: every helper is in this folder.

## Run it

Node 24, from the checkout's root, on a reference Mac at rest:

```sh
npm ci
node --test tests/acceptance/981-redraft-4688/
```

The test file builds `deep-logic` itself, at release, as the base's logic benchmarks time it
(`cargo build --locked --release -p deep-logic --bin deep-logic` in the checkout, from `target/release/`, honoring
`CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set) and copies the binary to a
temporary folder it removes at the end. No other build is needed: the programs are encoded by `wasm.mjs`, and the
reference library comes from `deep-logic`'s own `first_party` reply. It starts one `deep-logic` process per test and
stops it by its PID; `fingerprint()` runs `sysctl`, `pmset`, `osascript` and `sw_vers`.

## The tests

`budget.test.mjs`, two tests, both tagged with the criterion ID:

| Test | Limit | Holds on any machine | Judged |
|---|---|---|---|
| `#981.7c601cf2 50 vehicles on a graph of 400 edges step in under 0.2 ms a step` | 200 µs a step | the floor's 400 path items are the graph's 400 edges; at every timed step the library's own state reads 50 vehicles placed and 400 edges (`counts`), each vehicle is parked, driving or waiting; in each run all 50 are out on a route at some step and at least one drives | five runs, each the median `eval_ns` of the fleet's frames less the median of an idle item's |
| `#981.7c601cf2 a route search on that graph takes under 0.1 ms` | 100 µs a search | each of 40 searches a step returns the quickest time between its two bays, worked out here (below), within 1e-6 s | five runs, each (median of the search item's `eval_ns` less the idle item's) ÷ 40 |

### The graph (`graph.mjs`)

400 two-way edges, as path@1 items `p001` to `p400`:

- a 13 × 13 grid of junctions 10 m apart: 13 × 12 east-west and 13 × 12 north-south edges, 312 in all, limit 3 m/s;
- 88 spurs, 3 m east and 3 m north from a grid junction into the cell beside it (4.24 m), limit 1 m/s, each ending at a
  bay `park.b01` to `park.b88`. The 88 cells are those of the 144 whose row-major index modulo 18 is under 11.

The vehicle: 2 m by 1 m, gap 0.5 m, 3 m/s, 1 m/s² each way. Every edge is longer than 2.5 m and every bay reaches every
other, so the check builds it. A spur is a dead end, so the quickest time from bay a to bay b is
2 × √18 ÷ 1 + 10 × (the cells' Manhattan distance) ÷ 3 s.

### The items (`programs.mjs`, `wasm.mjs`)

Each program imports `lib:lanes@1`'s `graph`, `vehicle`, `route`, `park` and `go`, and the item links the reference
library `first_party` names as implementing lanes@1. Programs use the fixtures' memory plan: 32 pages, the lane state at
1 MiB, the built graph at `assets_at + 4` (65,540), arrays from 4,096, the program's own counters from 16,384. Items step
at 60 Hz with fuel 10,000,000 and 8 MiB.

- **fleet**: init starts the graph and places vehicles 0 to 49 at bays 0 to 49. Each step sends every parked vehicle to
  bay (29v + 31c + 44) mod 88, c its count of sends, then calls `go(1/60)` and copies the state's vehicles-placed and
  edge counts into `counts`. Its arrays are lanes@1's six (pos, heading, speed, state, fork, load for 50) and `counts`.
- **routes**: init starts the graph. Step k runs 40 `route` searches, search i from bay (i + k) mod 88 to the bay 44
  further on, into `times`.
- **idle twins**: the same program, imports, link, arrays and init, with a step that does nothing.

`wasm.mjs` writes each program as a relocatable object, as sandbox@1's linker takes one: imported memory
`env.__linear_memory`, every call a 5-byte LEB with an `R_WASM_FUNCTION_INDEX_LEB` in `reloc.CODE`, and a `linking`
section (version 2) whose symbol table holds the imports as undefined function symbols; exports are in the export
section, which the linker also reads.

### How a time is read and judged

- One `deep-logic` process opens two live views (`view`): the timed item's piece and its idle twin's. Frame k seeks
  k ÷ 60 s and runs step k alone: every frame is held to `ok`, one step, `at` k + 1 and no trap. A frame's `eval_ns` is
  its simulate phase's CPU time on the render worker's thread.
- Steps 0 to 599 are warm-up. Then five runs, each step a frame of the timed item, then one of the idle item. A run lasts
  at least 240 steps and at least 400 ms, at most 4,000 steps.
- Each run's `idle` is `idleSince(idleMark())` across it, and its `loads` the one-minute load at its start and end.
- The one-minute load is pinned: before `scripts/benchmark.mjs` is imported, `os.loadavg` answers the cores + 4 and
  `syncBuiltinESMExports()` hands that to every importer, so `loads` always reads above the cores, while `os.cpus()`
  stays real, so `idle` is real. The test checks the loads it gave read above the cores.
- `judgeLimit({limit, runs, fingerprint: fingerprint(), loads, idle})`: PASS passes. FAIL fails. INCONCLUSIVE on a fit
  reference Mac (one of `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build) with every
  run's `idle` at 1,000 or more fails: the judge read something other than the cores. Any other INCONCLUSIVE skips with
  a message starting `INCONCLUSIVE`. BLOCKED (a run below zero) fails.

## The twin

`twins/judge-reads-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs` to decide by the load: its three
lines that read `idle` become three that call a run loaded when its `loads` start or end is at or above `cpus().length`,
and ignore `idle`. With the load pinned above the cores, both tests read INCONCLUSIVE on a fit reference Mac with idle
cores to spare, and fail at their `assert.equal(verdict.status, 'PASS', …)`. `twins.json` names it under
`#981.7c601cf2`.

## Readings where the criterion leaves a choice

- **"50 vehicles … step"**: one `go` of the reference library with 50 vehicles in the world, with the program's own
  dispatch of parked vehicles in the same step, so the fleet keeps driving. Its time is what the step adds to a frame
  over an idle item of the same shape (same arrays, memory, budget, link and placed vehicles): entering the program,
  copying and hashing its arrays are the same for both and cancel. The median of a run's steps is its reading.
- **"A graph of 400 edges"**: 400 path items, each one edge, two-way. The grid with dead-end bays is this draft's: a
  warehouse floor of aisles and parking spurs.
- **"A route search"**: one `route(s, from, to)` call, which changes nothing, between two bays half the bay list apart;
  40 a step so the step is well above the frame's noise; each search's time is a step's added time ÷ 40.
- **"On the reference Mac in the local preflight"**: read as this file run on a reference Mac. The issue's numbers are
  held as written; moving a proposal's value is the owner's, not a test's.
- **What is timed** is the library as the logic module runs it: linked by sandbox@1, rewritten and run in wasmtime, as
  a piece runs it, not the library on another engine, in the release `deep-logic` binary the base's logic benchmarks
  time.
- **The fleet at work**: the program sends every parked vehicle on at its next step, to a new bay each try (31 is prime
  to 88), so no vehicle can stay parked through a run: in each run every one of the 50 is driving or waiting at some
  step, and at least one drives. How many drive at once is the library's traffic, not the program's: a first Linux run
  saw 24 of 50 drive through run 4 while the rest queued, so this draft holds no share of drivers.

## Not covered

The headless Chrome runner; p95; the kind rules on this fleet (their own criteria hold them); the lift. This job ran
nothing: no build, no test. Only `node --check` was run on the `.mjs` files.
