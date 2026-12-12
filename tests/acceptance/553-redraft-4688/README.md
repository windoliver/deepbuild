# Blind redraft for #4688 of #553's budget criterion

Written blind for criterion `#553.b6df6698` of issue #553 (net module: rollback over logic occurrences, voices and
saves, app and web interop, and the match budgets) at main `98d8c9d0e`. It covers the whole criterion and puts every
time it judges through `judgeLimit` in `scripts/benchmark.mjs`. That judge counts a run by the cores the machine left
idle over it (`idle`, #4609) and never by the one-minute load. #553's own suite is not in this export, and this job
did not read it.

## What was read

- Issue #553's body (the criterion text above) and issue #4609's body (the timing rule).
- `AGENTS.md`, `GLOSSARY.md`, and `docs/technical-design.md`'s "The net module" (Match, Rollback, Lockstep, This
  copy's player, Random draws after commit, Desync and replay, Relay and Join, Relay protocol).
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince` and `measureOnce`.
- The surfaces in the code: `crates/deep-net` (its README, `window.rs`'s net.budget report with each run's `step_ms`,
  `window_ms` and `checkpoint_ms`, its `busiest`, `rollback_snapshot_bytes` and `snapshot_bytes_per_s`;
  `message.rs`'s message codec and its compact draw entries; `play.rs`'s relay log; `kind.rs`'s `net@1` params with
  `draw_after`), `crates/deep-relay/src/wire.rs` (relay@1's frame: a 27-byte header, then a u16 length and the bytes
  of each step's message, little-endian), `crates/deep-show/src/net.rs` (the `match` call), `frames.rs` and `main.rs`
  (the `frames` call and each frame's `net_ns`), `crates/deep-play/src/net.rs` (the stepper's CPU timing),
  `crates/deep-logic/src/budget.rs` (fuel).
- `benchmarks/net.mjs`, for the shape of a `deep-show run` scenario, and the gallery's two-player piece
  `crates/deep-show/gallery/net-rally.json` with its `.wasm`.
- The READMEs and a few tests of suites `551/`, `1406-redraft-4689/` and `1832/` ("The line form"), for conventions.
  Nothing is imported from another suite.

## Run

```sh
cargo build --locked --release -p deep-show --bin deep-show
node --test tests/acceptance/553-redraft-4688/budgets.test.mjs
```

Use Node 24 and the pinned Rust toolchain. The tests use the release binary at `$CARGO_TARGET_DIR/release/deep-show`,
or at `target/release/deep-show` when `CARGO_TARGET_DIR` is unset. A missing binary fails the test that needs it and
names the build command. No `npm run build` is needed, since the tests import only `scripts/benchmark.mjs` and their
own `pieces.mjs`. The suite runs alone (`lane.json`), on macOS. Off a reference Mac each test's time reads
INCONCLUSIVE and the test is skipped, as described below.

## How a time is judged

Each timed reading is one `deep-show run` process: the piece is presented, then one `match` call runs with
`check: "net.budget"` on the app, for 600 match steps (2,400 for the 300-unit piece, so its run passes the 100 ms
floor). One run is made as a warm-up, then five that count. Around each
of the five, the test takes `idleMark()` before and `idleSince(mark)` after. That `idle` is the cores the machine left
idle over the run, in thousandths of a core, and a run takes seconds, far over the 100 ms floor. The test also reads
`os.loadavg()[0]` at each run's start and end. It passes `judgeLimit` the five readings with `limit`, `fingerprint()`,
`loads` and `idle`.

The load is planted. Before the judge is imported, `os.loadavg` is replaced with one that reads twice the machine's
cores plus one, and `module.syncBuiltinESMExports()` is called. So every `loads` reading the judge could take is above
the cores, while `os.cpus()` stays real and `idle` is real. Each test also asserts that the plant held.

- PASS from the judge passes the test, and FAIL fails it.
- On a fit reference Mac (one of `references`, on mains power, Low Power Mode off, thermal state nominal, with a macOS
  build) where every run's `idle` is 1000 or more, an INCONCLUSIVE verdict fails the test at
  `assert.equal(verdict.status, 'PASS')`.
- An INCONCLUSIVE verdict for any other reason is `t.skip("INCONCLUSIVE: …")`: off a reference Mac, unfit, or a run
  with under one core idle or none read.

## The tests and their expected values

All three are in `budgets.test.mjs`, and each name carries `#553.b6df6698`. Each test asserts its machine-independent
parts first, then judges one time.

| Test | Judged time (limit) | Asserted on any machine |
|---|---|---|
| `… with a full window of 8 match steps the two-player piece restores and steps again in under 4 ms of CPU, and a frame with one step outstanding and two entries is under 128 B` | Per run, the largest `window_ms` among net.budget's runs on the two-player piece with window 8 (CPU ms to restore the window and step it again), at most **4** | Every logged frame decodes to the documented layout. At least one message carries two entries. Each such message in a frame of its own (27 + 2 + its bytes) is **under 128 B**, and so is every carried frame of one step with two entries |
| `… the two-player piece takes one match step's checkpoints in under 0.5 ms, and a draw's commitment and reveal add under 64 B to their messages` | Per run, the largest `checkpoint_ms` among the same runs (the rollback checkpoints of the worst frame's live step), at most **0.5** | The piece is played twice from the same entries: once with `draw_after: ["serve"]` and once with none. Each message that holds a draw entry is paired with the same player's message for the same step in the match without draws. That message must hold the same other entries and the same hash presence. At least one commitment and one reveal are seen, and each message's extra bytes are **under 64 B** for each draw entry in it |
| `… in lockstep the 300-unit piece's busiest 20 Hz match step runs in under 4 ms of CPU with no rollback checkpoint, and a piece without the net module gains no work per frame` | Per run, net.budget's `busiest.ms` on the 300-unit piece in lockstep (window 0), at most **4** | Every run reports window 0, `rollback_snapshot_bytes` 0, every `checkpoint_ms` 0 and no ring bytes a second. In 120 `frames` of the two-player piece with its net item and its net module taken out, every frame's `net_ns` is **0**. The same piece with its net item reports a numeric `net_ns` in each frame, so the field is real |

The two-player runs (five plus a warm-up) are taken once and shared by the first two tests.

## Readings where the issue leaves a choice

- **"The two-player piece"** is the gallery's two-player piece, `net-rally.json` (its program `net-rally.wasm`), at
  window 8 for the budget and the frames. #553's own two-player shooter fixture isn't in the base, and the gallery
  piece is the shipped two-player piece.
- **"Restores and steps again"** is net.budget's `window_ms`. Each net.budget run reports its worst frame's split, and
  the test takes the largest of the five as one reading. **"One match step's checkpoints"** is that frame's
  `checkpoint_ms` (#553's field), the largest of the five likewise.
- **"In under 4 ms of CPU"** reads as within the limit by `judgeLimit`'s five-run rule. The stepper times on the
  thread's CPU clock (`cpu_ns`).
- **"The 300-unit piece"** is written here: `armyProgram()` is a logic item of 300 units, each with an x and y as f64
  arrays, at a 20 Hz match step and a 20 Hz logic step, with two players and delay 4. Each player gives an order
  every 10 match steps, which moves that player's 150 units. One match step in every 20 (k mod 20 = 19) also sums the
  distance between every pair of units (90,000 pairs), so it is the busiest step. The program is WebAssembly written
  as bytes in `pieces.mjs`.
  That step uses about 3.1M fuel, over a logic item's default 1,000,000 a step, so the item declares
  `budget: {fuel: 10,000,000}`, the most the design lets it.
- **"With no rollback checkpoint"** reads as every run's `checkpoint_ms` 0, `rollback_snapshot_bytes` 0 and no ring
  bytes a second.
- **"Under 128 B"** is the whole relay@1 frame: its header and one step's length and message. A message's size in a
  frame of its own is computed from the logged frames, which the test decodes by the documented layout and checks
  against the relay's own reading of them. Carried frames of exactly one step are checked as they are.
- **"Add under 64 B to their messages"** is a message's bytes with its draw entries less the same message without
  them, from a match of the same piece and entries with no `draw_after`.
- **"Gains no work per frame"** is the net module's own per-frame CPU (`net_ns`, #553's field), which must be 0 in
  every frame of a piece without the net module. "Compared with the merge base" is the preflight's budget window, which
  times each task against the merge base. This suite judges the criterion's limits on the change itself.

## The twin

`twins/judge-reads-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs` so that it decides by the load
instead of `idle`. A run whose `loads` start or end is at or above `cpus().length` is loaded, and so is a call with no
loads. `idle` is ignored. Its `find` is the three lines that read `idle`, and they match once in the base's file. The
file is not type-checked by the root `tsconfig.json`, and the edit only reads the `loads` parameter it already takes.

With the planted load, the twin reads every run as loaded and returns INCONCLUSIVE. On a fit reference Mac with every
run's `idle` at 1000 or more, each test then fails at `assert.equal(verdict.status, 'PASS')`. Off a reference Mac,
each test skips under the twin, as it does under the real judge. `twins.json` maps `#553.b6df6698` to this twin.

## Not covered, and not run

- This job built nothing and ran no test (the brief), so no base run is recorded and the timings are untried.
- The wasm in `pieces.mjs` was checked by eye, not validated by a run.
- Neither run checked that the test relay's lockstep and window-8 matches put a draw's commitment and its reveal in
  messages that pair up as described, nor that carried frames of exactly one step occur.
- The web player's part of net.budget is not timed here. The criterion names the reference Mac in the local preflight,
  and net.budget's web part needs headless Chrome.
- No fixture holds a secret or personal data.
