# #2889 AC2, any-machine part: a recorded run's charged total is never above its extent (blind redraft)

AC2 (`#2889.8ee3b041`): "On the reference Mac, the release calibration's record gives every shipped operator's and
every fixture graph's 95th percentile as added intervals and as charges, for each of its five runs. A run's charged
total is never above its extent, its last end less its first begin".

This folder redrafts only the part that runs on any machine: a recorded run's charged total against its extent, and
its planted twin. The reference Mac's release record is not here; its test stands where it is.

## What was read

- `AGENTS.md` (Proof).
- Issue #2889: its Scope, AC1's recorded run and AC2.
- `node scripts/design-section.mjs --issue 2889`: Meter and degrade ladder ("each pass is charged only the part of its
  interval after every earlier pass's interval ends"), Operator cost and limits (the calibration run), Numbers version 0
  has to hold.
- At the base `f982cff48a`: `crates/deep-gpu/src/meter.rs` (`covered`, `charges`) and
  `crates/deep-gpu-layer/src/calibrate.rs` (`calibrate`, `Clock::run`, which adds each frame's whole intervals, `p95`).
- `tests/acceptance/429/` (`calibration.test.ts`, `helpers.ts`) for the `deep-gpu run` JSON-lines protocol.
- The first draft's surface section only: the `calibrate` call's `recorded` field, the rows' `charged_total_ns` and
  `extent_ns` (one per run, ns of GPU time; extent is "the run's latest end less its earliest begin"), and the plant
  `adds_whole_intervals` ("charges each pass its whole interval, wherever it reads a charge": frames,
  `p95_charged_ns`, `charged_total_ns` and the judge). Not its tests.

## How it runs

Build first under the lease, in this checkout's own target:

```sh
CARGO_TARGET_DIR=<checkout>/target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  scripts/lease cargo build --locked -p deep-gpu-layer --bin deep-gpu
CARGO_TARGET_DIR=<checkout>/target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/2889-redraft-ac2a --testTimeout=600000 extent.test.ts
```

`extent.test.ts` runs the same cargo command in `beforeAll` (a no-op after the leased build), copies the binary out of
`$CARGO_TARGET_DIR/debug` (else `target/debug`), and sends one scenario per test to
`deep-gpu run --backend noop [--planted adds_whole_intervals]`:

```json
{"out": "<tmp>/out-…", "calls": [{"call": "calibrate", "recorded": [{"name": "recorded.two_frames@1", "stages": 2,
  "estimate_ns": 3000000, "runs": [
    [[0, 2000000], [1000000, 3000000], [2500000, 4000000], [4000000, 5000000]],
    [[0, 1000000], [1000000, 2000000], [3000000, 4000000], [4000000, 5000000]]]}]}]}
```

It reads the row named `recorded.two_frames@1` in the reply's `graphs`. No GPU, no timing: `lane.json` runs it alone
for the cargo build only, with nothing timed.

## The tests

1. `AC2 #2889.8ee3b041 the recorded runs at 0-2, 1-3, 2.5-4, 4-5 ms and 0-1, 1-2, 3-4, 4-5 ms charge 5 ms and 4 ms,
   each within its 5 ms extent`: the check finds no run whose `charged_total_ns` is above its `extent_ns`;
   `extent_ns` is `[5000000, 5000000]` and `charged_total_ns` is `[5000000, 4000000]`.
2. The twin, `AC2 #2889.8ee3b041 a planted calibration that charges each pass its whole interval (--planted
   adds_whole_intervals) charges run 1 6.5 ms against its 5 ms extent, failing the check naming run 1`: the same check
   returns exactly `recorded.two_frames@1 run 1: charged total 6500000 ns is above its extent 5000000 ns`, and nothing
   for run 2.

The check is a failure list: a row with no per-run `charged_total_ns` and `extent_ns`, a list of the wrong length or a
value that isn't a number is a failure, never a pass.

## The arithmetic

The meter's fold (`meter.rs` `charges`), across the whole run in submission order: a pass `[a, b]` is charged
`max(0, b − max(a, latest))`, then `latest = max(latest, b)`, starting from `latest = −∞`. Frames are `stages = 2`
passes each, in order. Times in ms; the test sends and reads them × 1,000,000 ns.

Run 1, the issue's own recorded run (AC1):

| Pass | Interval | Charge | latest after |
|---|---|---|---|
| 1 | 0–2 | 2 − max(0, −∞) = 2 | 2 |
| 2 | 1–3 | 3 − max(1, 2) = 1 | 3 |
| 3 | 2.5–4 | 4 − max(2.5, 3) = 1 | 4 |
| 4 | 4–5 | 5 − max(4, 4) = 1 | 5 |

Frames 2 + 1 = 3 and 1 + 1 = 2 (AC1's 3 ms and 2 ms). Charged total 2 + 1 + 1 + 1 = **5 ms**. Extent: latest end 5 less
earliest begin 0 = **5 ms**. 5 is not above 5.

Run 2, back to back with a 1 ms idle gap from 2 to 3 ms:

| Pass | Interval | Charge | latest after |
|---|---|---|---|
| 1 | 0–1 | 1 − 0 = 1 | 1 |
| 2 | 1–2 | 2 − max(1, 1) = 1 | 2 |
| 3 | 3–4 | 4 − max(3, 2) = 1 | 4 |
| 4 | 4–5 | 5 − max(4, 4) = 1 | 5 |

Charged total **4 ms**; extent 5 − 0 = **5 ms**; 4 is below 5.

Under `--planted adds_whole_intervals` each pass is charged its whole interval `b − a`; the extent is no charge and
stays as it is:

- Run 1: 2 + 2 + 1.5 + 1 = **6.5 ms** (frames 4 and 2.5, AC1's planted readings) against 5 ms: above, so run 1 is named.
- Run 2: 1 + 1 + 1 + 1 = 4 ms against 5 ms: its passes don't overlap, so the plant reads it as the fold does, and it
  is not named.

Why the correct fold can never be above the extent: each charge is the piece `[max(a, latest), b]` of its pass, and
each piece starts at or after the previous pieces' latest end, so the pieces are disjoint and all lie between the
earliest begin and the latest end. Their sum is at most that length. Added whole intervals count an overlap twice and
can pass it, as run 1 does by 1.5 ms (0.5 ms of overlap between passes 2 and 3, 1 ms between passes 1 and 2).

## Conflicts with how I read it

1. "its last end less its first begin". I read "last end" as the run's latest end in time, as the surface's
   `extent_ns` says ("the run's latest end less its earliest begin"), not the end of the last pass submitted. Under
   the second reading the correct fold could be above it: passes 0–5 then 1–2 ms charge 5 + 0 = 5 ms against
   2 − 0 = 2 ms. Both recorded runs here end their last-submitted pass latest and begin their first-submitted pass
   earliest, so both readings give 5 ms and the tests don't depend on the choice.
2. The issue's run sits on the bound: its charged total equals its extent (5 = 5), since its passes leave the GPU no
   idle time. "Never above" is the test, not "below". Run 2 is mine, not the issue's: it reads a run strictly below
   its extent, and makes the twin's failure name one run of two.
3. AC2's "for each of its five runs" is the release record's count on the reference Mac. The recorded graph here has
   two runs; nothing in the recorded format or the any-machine part asks for five.
4. The criterion names no field for a run's charged total or extent; the tests use the surface's `charged_total_ns`
   and `extent_ns` as written.
5. The `estimate_ns` of 3 ms is the surface's example value. The tests read no verdict: the 25% check is AC4's.
