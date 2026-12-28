# Blind redraft for #4688: #3979's concurrent synchronous queries

The acceptance tests for criterion `#3979.3b1d1d7a`: "Two concurrent logic items issuing 500 synchronous queries each
in step `k` finish within 1.0 ms total on a 2,000-shape level and change 0 physics state bits." The time is judged by
`judgeLimit` on the cores each run left idle (#4609's rule), the reason #4688 sends it to a blind redraft.

## What was read

Written blind at base `a636fdc71` from: issue #3979's and #4688's bodies; `docs/canvas-primitives.md` (Logic: between-step
services, `logic@1`'s semantics and trap kinds, the glossary row for a between-step service) and `docs/technical-design.md`
(The physics module; the logic module row), read by hand since `design-section.mjs --issue 3979` refuses a closed issue;
`AGENTS.md`, `GLOSSARY.md`. At the base, for the surface only: `crates/deep-logic/src/services.rs` (the in-step import,
`query_ns`, `world_hashes`), `crates/deep-play/src/cast.rs`, `crates/deep-physics-rapier/src/cast.rs`,
`crates/deep-show/src/picks.rs` (the `logic` call's step rows), `crates/deep-sandbox-wasmtime/src/lib.rs` (the import's
`query (i32, i32)`), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`); for conventions only,
`tests/acceptance/213/` (the `deep-show run` scenario and the logic call), `../2009/helpers.ts` (world shape),
`../1434-redraft-4688/` and `../1832/README.md` (the line form). No other `tests/acceptance/3979*` folder was opened.
The helpers are this folder's own; #544's assembler (`tests/acceptance/544/wat`) is built and run as a tool.

## Run

```sh
npm ci
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease npx vitest run tests/acceptance/3979-redraft-4688/state.test.ts
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease npx vitest run tests/acceptance/3979-redraft-4688/timing.test.ts
npx tsc -p tests/acceptance/3979-redraft-4688/tsconfig.json --noEmit
```

`state.test.ts` builds `cargo build --locked -p deep-show --bin deep-show` and times nothing; it runs on any machine.
`timing.test.ts` first asks the judge whether this is a fit reference Mac (five zero runs, an unloaded `loads`, 1000
thousandths idle each), skips as `INCONCLUSIVE` otherwise, then builds `deep-show` with `--release`. `lane.json` runs
the folder alone and lists `timing.test.ts` timed.

## The run

One `deep-show run` scenario presents a scene and makes the `logic` call for 40 steps. The scene's world `level` holds
2,000 shapes: 1,993 seeded static pillars within 20 m of the origin, four walls closing a 44 m square, a ground slab and
two dynamic balls that fall and bounce, so the world's state changes every step. Two logic items, `a` and `b`, step at
60 Hz, each declaring `services: {"physics.query_sync@1": {max_per_step: 500}}` and importing
`physics.query_sync@1.query`. In step `k` = 30 each calls it 500 times, one ray request a call from (0, 1, 0) level
around the circle (`b` turned half a ray), summing each result's hit count into `hits` and counting its calls into
`asked`. The quiet run is the same scene with the same items making 0 calls.

## Criteria and tests

| Test | Expected values |
|---|---|
| `state.test.ts`: *change 0 physics state bits* | The level holds 2,000 shapes. Asking run: no trap; world handle 0; in step 30 each item made 500 queries and read at least 500 hits, with a positive `query_ns`; `query_ns` 0 at every other step. At every step 0 to 39 the step's `world_hashes.level` is present and equals the quiet run's |
| `timing.test.ts`: *finish within 1.0 ms total* | Release build, a warm-up run and five runs, each run checked as above. A run's reading is `query_ns.a + query_ns.b` of step 30, in ms. `judgeLimit({limit: 1.0, runs, fingerprint, loads, idle})` with `idleMark()` and `idleSince()` around each run. FAIL fails; PASS passes; with a core or more idle over every run, a verdict whose reason is the machine's ("a reading, not a budget result") fails; anything else skips as `INCONCLUSIVE` |

## Wrong programs

`twins.json` names two twins for the criterion, both in line form:

- `decides-by-load` edits `judgeLimit` in `scripts/benchmark.mjs` to call a run loaded by its one-minute load against
  the cores, ignoring `idle`. The test pins `os.loadavg` at the core count plus 8 before it imports the judge, so under
  this twin every run reads loaded, and on a reference Mac with spare cores `timing.test.ts` fails.
- `query-steps-world` edits `crates/deep-play/src/cast.rs`: each in-step query steps the world it answers from one step
  further before answering, and the step record's world hash is read from the world as the queries left it. Under it
  step 30's `world_hashes.level` in the asking run differs from the quiet run's, and `state.test.ts` fails naming step 30.

## Readings where the issue leaves a choice

- **"Finish within 1.0 ms total"** is the sum of both items' `query_ns` for step `k`, the time their calls took, as the
  design's step record names it. A sum is never shorter than the calls' wall time when they overlap.
- **"Change 0 physics state bits"** is read from the world state hashes each step's record carries for the frozen world
  the step read: with 1,000 queries in step 30, every step's hash equals the hash of a run with none.
- **"Concurrent"** is two items stepping at one time, the case the design's "Items stepping at once read the one frozen
  state and change no world" names.
- **"A 2,000-shape level"** counts every shape use of every body in the world.
