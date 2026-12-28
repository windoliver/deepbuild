# #207 budgets, blind redraft under the idle-cores rule (#4609)

Criterion `#207.8482c39f`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: an input
from a backend reaches the piece's next step within one frame at 60 fps, a bridge's entry within 2 ms of arrival (p99),
and a piece with no device control gains no work per frame".

## What was read

Issue #207's body, issue #4609's body (the timing judge's rule), the criterion above, and in this checkout:
`docs/technical-design.md` (How we know version 0 works, Wrong programs, Failing on an assertion),
`docs/parallel-proof.md` (12a, budget windows), `AGENTS.md`, `tests/acceptance/1832/README.md` (the line form of a
twin), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`), the device code
the surfaces run (`crates/deep-show/src/input/device.rs`, `crates/deep-show/src/ring.rs`,
`crates/deep-canvas-input/src/device.rs`, `crates/deep-canvas-input/src/session/device.rs`, `crates/deep-input`), and
other suites' conventions (`tests/acceptance/543`, `tests/acceptance/4609`). The issue's own test folders were not read.

## How to run

```
npx vitest run tests/acceptance/207-redraft-4688
```

Each file builds `cargo build --locked --release --bin deep-show --bin deep-input` once and copies both binaries out of
`target/`. The lane runs both files alone, as timed files (`lane.json`).

## The surfaces

- `deep-show run`, a scenario of calls on the app's clock: `deep_show` presents a piece; `input` with
  `{type: 'device', class: 'midi@1', value}` and `timings: true` is a note from the input backend, and its reply holds
  `appended` (the entry on the track) and `timings.backend_ns`, the time from the backend's input to its entry written
  and the piece replayed; `install` installs a plug-in with the manifest
  `{access: {words: ['device:midi@1']}, devices: {'midi@1': {}}}`; `bridge` with `{plugin, payload: {class, bytes}}`
  and `timings: true` is one entry from that plug-in's bridge, and its reply holds `entry` and `timings.bridge_ns`, the
  time from its arrival to its delivery.
- `deep-input input`, the input module's session: `device`, `bridge` and `advance` ops, each result with its
  `input_work`, and `advance` with the `frames` it played.

## Expected values

`backend.test.ts`, `#207.8482c39f an input from a backend reaches the piece's next step within one frame at 60 fps, and a
piece with no device control gains no work per frame, judged on the reference Mac`:

- A piece played at 60 fps whose device control `notes` reads midi@1 from the input (fallback: a slider), fed 300 notes
  at 0.73 of a frame apart: each note writes one entry on `notes`, yours with a gesture serial, holding the note's four
  bytes, stamped no earlier than its arrival and at most one frame (11,760,000 flicks) after it, so the piece's next
  step reads it; each reply reports `backend_ns`.
- A piece with no device control (a slider and a toggle): 60 notes from the backend write nothing into it in the app. In
  the input module, 600 frames at 60 fps, each with a note from the backend and one from a bridge, play 600 frames with
  0 units of input work in all; the same ops on a piece with a hardware and a bridged midi@1 control show 600 and 600
  units, so the counter counts.
- Timing, on a fit reference Mac only: each run's reading is the slowest `backend_ns` of every note the run sent,
  judged against one frame at 60 fps, 16,666,667 ns.

`bridge.test.ts`, `#207.8482c39f a bridge's entry reaches the piece within 2 ms of arrival (p99), judged on the reference
Mac`:

- A piece whose device control `bridged` reads midi@1 from the plug-in `gear`; the plug-in installs; your press in the
  piece gives it focus; 300 bridge entries, one in the middle of each step from step 61: each is delivered to `bridged`,
  stamped at the next step, with writer `plugin`, plug-in `gear`, no gesture serial, its four bytes, none dropped; each
  reply reports `bridge_ns`.
- Timing, on a fit reference Mac only: each run's reading is the p99 of `bridge_ns` over every entry the run sent,
  judged against 2 ms, 2,000,000 ns.

## Timing under #4609

- Five runs after a warm-up run. A run repeats the whole scenario (one release `deep-show run` process each) until half
  a second has passed, so every run lasts well over the 100 ms the idle reading needs.
- Each run reads `idleMark()` before it and `idleSince(mark)` after it, and the one-minute load at its start and end;
  every `judgeLimit` call gives `limit`, `runs`, `fingerprint`, `loads` and `idle`.
- The load is pinned: before `scripts/benchmark.mjs` is imported, the test process's `os.loadavg` is replaced with a
  reading of three times this machine's cores plus one and `module.syncBuiltinESMExports()` is called; `os.cpus()` is
  untouched, so the idle cores are real. The `loads` the judge is given are that planted reading.
- Verdicts: FAIL fails. On a fit reference Mac (a model of `references` in `scripts/benchmark.mjs`, mains power, Low
  Power Mode off, thermal state nominal, a macOS build, as read by its `fingerprint()`) with every run leaving 1,000
  thousandths of a core or more idle, anything but PASS fails the test at its assertion: the judge read the load. Any
  other INCONCLUSIVE skips with a message that starts `INCONCLUSIVE`. Off a fit reference Mac the test skips before any
  timing, after its functional checks.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: its idle checks become a check of each
run's load, loaded when the load at a run's start or end is at or above `cpus().length`, and `idle` is ignored. With the
load planted above the cores, it reads INCONCLUSIVE on every run, so on a fit reference Mac both tests fail at their
`expect(v.status).toBe('PASS')`.

## Readings where the issue leaves a choice

- "Reaches the piece's next step within one frame": the app's own report of the time from the backend's input to its
  entry on the track and the piece replayed (`backend_ns`), every note within one frame (the run's slowest note is its
  reading), and the entry stamped before the next step. A logic step reading the entry is not timed.
- "Within 2 ms of arrival (p99)": the p99 over a run's entries of `bridge_ns`, from the bridge call's arrival at the core
  to its delivery to the piece.
- "Gains no work per frame": the input module's `input_work` counter, which the device and bridge ops and every frame's
  `advance` report, is 0 for a piece with no device control over 600 frames with device input arriving in each.
- "Compared with the merge base" and "in the local preflight": the limits are absolute (one frame, 2 ms, no work), and
  the comparison with the merge base is the budget window's (`docs/parallel-proof.md`, 12a). These tests don't build or
  time the merge base, and don't require a task in `benchmarks/budgets.json`, since the issue names none.
