# Blind redraft: #2889.8ee3b041 (AC2), the part that runs on any machine

A blind redraft of one criterion's tests, written from the issue, the design, the base commit (`f982cff48a`) and the
surface the first draft defined, never the implementation or the first draft's tests.

The criterion: "On the reference Mac, the release calibration's record gives every shipped operator's and every
fixture graph's 95th percentile as added intervals and as charges, for each of its five runs. A run's charged total is
never above its extent, its last end less its first begin". The part on the reference Mac's release record is not
redrafted here; its release-record test stands. This folder holds only what runs on any machine: a recorded run's
charged total against its extent, and the planted twin that must fail it, naming the run.

## What was read

- Issue #2889's body (Scope, Acceptance criteria, Proof).
- `node scripts/design-section.mjs --issue 2889`: Meter and degrade ladder ("each pass is charged only the part of its
  interval after every earlier pass's interval ends"), Operator cost and limits, Numbers version 0 has to hold.
- At the base: `crates/deep-gpu/src/meter.rs` (`covered`, `charges`), `crates/deep-gpu-layer/src/calibrate.rs`
  (`calibrate`, `Clock::run`, `p95`), `crates/deep-gpu-layer/src/main.rs` (`--backend noop`, `--planted`), and
  `tests/acceptance/429/` (`helpers.ts`, `calibration.test.ts`) for the `deep-gpu run` JSON-lines protocol.
- The first draft's surface section only: `calibrate`'s call field `recorded`, the row fields `charged_total_ns` and
  `extent_ns` (one number per run), and the plant `adds_whole_intervals`.

## The recorded run

One graph, `recorded.overlapping@1`, `stages: 2`, `estimate_ns: 3000000`, two runs of two frames each, passes in
submission order, `[begin, end]` in ns (shown here in ms):

| Run | Frame 1 | Frame 2 |
|---|---|---|
| 1 | 0–2, 1–3 | 2.5–4, 4–5 |
| 2 | 0–2, 1–3 | 6–7, 7–8 |

Run 1 is the issue's AC1 run. Run 2 keeps frame 1's overlap and moves frame 2 after a 3 ms idle gap, so its charged
total is strictly below its extent and its added total isn't above it either.

## The arithmetic

The meter's fold (`charges`): across the whole run, in submission order, a pass's charge is
`max(0, end - max(begin, latest))`, then `latest = max(latest, end)`, `latest` starting at minus infinity.

Run 1:

| Pass | Interval | latest before | Charge | Whole interval |
|---|---|---|---|---|
| 1 | 0–2 | −∞ | 2 − 0 = 2 | 2 |
| 2 | 1–3 | 2 | 3 − 2 = 1 | 2 |
| 3 | 2.5–4 | 3 | 4 − 3 = 1 | 1.5 |
| 4 | 4–5 | 4 | 5 − 4 = 1 | 1 |

- Charged total: 2 + 1 + 1 + 1 = 5 ms = 5,000,000 ns. Frames 3 ms and 2 ms, as AC1 says.
- Extent, last end less first begin: 5 − 0 = 5 ms = 5,000,000 ns. Charged 5 ≤ 5: the bound holds, at equality.
- Whole intervals added (the plant): 2 + 2 + 1.5 + 1 = 6.5 ms = 6,500,000 ns > 5,000,000: above the extent.

Run 2:

| Pass | Interval | latest before | Charge | Whole interval |
|---|---|---|---|---|
| 1 | 0–2 | −∞ | 2 | 2 |
| 2 | 1–3 | 2 | 1 | 2 |
| 3 | 6–7 | 3 | 7 − 6 = 1 | 1 |
| 4 | 7–8 | 7 | 8 − 7 = 1 | 1 |

- Charged total: 5 ms = 5,000,000 ns. Extent: 8 − 0 = 8 ms = 8,000,000 ns. Charged 5 ≤ 8.
- Whole intervals added: 2 + 2 + 1 + 1 = 6 ms = 6,000,000 ns ≤ 8,000,000: the plant stays inside this run's extent,
  so it is not named.

## Tests (`charged-total.test.ts`)

Both build `deep-gpu` in debug through `scripts/lease` (`cargo build --locked -p deep-gpu-layer --bin deep-gpu`,
`CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`) and send one scenario,
`{"out": <tmp>, "calls": [{"call": "calibrate", "recorded": [<the graph above>]}]}`, to
`deep-gpu run --backend noop`, then read the row named `recorded.overlapping@1`.

- `AC2 #2889.8ee3b041 each run's charged total is never above its extent, its last end less its first begin: 5 ms of
  5 ms and 5 ms of 8 ms`: no run has `charged_total_ns[i] > extent_ns[i]`; `extent_ns` is `[5000000, 8000000]`;
  `charged_total_ns` is `[5000000, 5000000]`.
- The twin, `AC2 #2889.8ee3b041 a planted calibration that charges each pass its whole interval (--planted
  adds_whole_intervals) charges run 1 6.5 ms over its 5 ms extent and is named for it`: on the plant the same check
  reads exactly `recorded.overlapping@1 run 1: charged total 6500000 ns is above its extent 5000000 ns`, and nothing
  for run 2 (6 ms of 8 ms).

The bound alone would pass a program that reports nothing or zero; the exact totals and extents close that. Run 2 also
fails a program that reports the extent as the charged total (8 ≠ 5), and run 1 fails one that restarts the fold each
frame (frame 2 would charge 1.5 + 1, a total of 5.5 ms, above the 5 ms extent), which the issue's "across the whole
back-to-back run" rules out.

The criterion id is the first 8 hex of the SHA-256 of the checkbox text, trimmed, white space collapsed, as
`criterionId` in `scripts/proof-change.mjs` computes it: `8ee3b041`, checked against the issue body.

## How it runs

Alone (`lane.json`, reason binary; slow for the build, nothing timed). From the checkout root, Node 24 first on
`PATH`:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/2889-redraft-ac2b --testTimeout=600000
```

`CARGO_TARGET_DIR` is honoured; unset, the binary is read from this checkout's `target/debug/`. The tests have not run
at the base: the build waited 30 minutes and got no grant, so only the type-check ran, and it passes.
`BASE-FAILURE.txt` gives that record and the failures the base code should give.

## Conflicts with how I read it

- "Its last end less its first begin" and the surface's `extent_ns`, "the run's latest end less its earliest begin",
  differ when a later-submitted pass begins earlier or ends earlier than another. In both runs here the last pass
  submitted ends latest and the first begins earliest, so both readings give 5 ms and 8 ms; the tests don't choose
  between them.
- The criterion names the run but no field for its name. The test names it from the record's order, 1-based
  (`run 1`), as `graph run n`; the binary only has to put the run's totals at their index.
- The twin is a test that the plant fails the check, as `tests/acceptance/429/` writes its planted twins, not a twins
  folder: the plant is the surface's `--planted` program, reachable only through the flag.
