# #212's criterion 5, blind redraft 5364b

A blind redraft (#5364, job 5364b) of #212's criterion **#212.2d7c9aa4**, written from the issue, the design (Logic: step
blocks, Logic: work across steps) and the code at efc5a2416d, which carries ADR 0107's fuel units and the metering
record `crates/deep-logic/metering.json` (Mac18,1: 0.197 ns a fuel unit in the app, 0.199 on the web).

## Why the case differs from the criterion's figures

The criterion's numbers (a 3M app ceiling and a 1.5M web ceiling for the showpiece class at 60 Hz) are the issue's
estimate. The base's published table, deep_kinds' `step_ceilings` (⌊ms × 1e6 × 0.75 ÷ ⌈rate ÷ 60⌉ ÷ ns per fuel⌋,
capped at 10,000,000), gives the showpiece class 10,000,000 on both hosts at 60 Hz, which is the fuel budget's cap, so no
step of a valid item can pass the web ceiling there. The test keeps the class, the 4 logic threads, the step of 0.8M, 8
blocks and the join of 0.1M, and steps at **120 Hz**, where the showpiece class's ceilings are 7,614,213 in the app and
7,537,688 on the web. The blocks burn 0.9M each, not 0.8M, so the step's whole fuel (about 8.1M) passes the web
ceiling; its critical path on 4 threads (0.8M + 0.1M + 2 × 0.9M, about 2.7M) stays under the app ceiling. The item
declares `budget.fuel` 1,000,000 and `parallel.fuel` 1,000,000 (their sum, 9,000,000, under the cap), and logic.budget is
called with `fuel_share: 1`, since the whole step uses about 90% of that sum and the default share, 0.5, would fail it
for a reason the criterion doesn't name.

The design replaced `copy_on_write` with `worker_buffers` (#3975), so "the copy-on-write verdict" reads as
`worker_buffers`, the verdict `benchmarks/step-blocks.json` stores at the base. Both runs pass `--verdict` explicitly.

## Tests

`ac5-critical-path.test.ts`:

- **A showpiece step of 0.8M, 8 blocks of 0.9M and a join of 0.1M passes logic.budget in the app on 4 threads and fails
  it on the web.** Sizes the loop from one calibration bake, bakes the item under `--verdict worker_buffers`, and from
  the bake's own record (each step's whole fuel and each block's fuel) works the critical path with blocks dealt round
  robin on the showpiece class's logic threads from deep_kinds. logic.budget on `[app]` reads PASS and its report's
  `counted.app` equals that critical path; on `[web]` it reads FAIL with one `ceiling` failure a step, each naming the
  step, the host web, deep_kinds' web ceiling and the step's whole fuel.
  Twin **critical-path-on-one-thread** (`crates/deep-logic/src/budget.rs`: the app counts the blocks on one thread) makes
  the app verdict FAIL, at the `in the app the step passes` assertion.
- **deep_kinds returns 1, 2, 4 and 4 logic threads for figure, work product, showpiece and export under worker buffers,
  and 1 for every class under one instance.** `deep-show run --verdict …` with `{call: deep_kinds, op: logic_threads}`.
  Twin **logic-threads-from-cores** (`crates/deep-logic/src/world/step_blocks.rs`: each class's threads are the machine's
  available parallelism) fails at the first table, naming each class whose count differs.

## Running

`target/debug/deep-logic` and `target/debug/deep-show` must be built (`cargo build --locked --bin deep-logic --bin
deep-show`). Programs are assembled by #190's assembler (`tests/acceptance/190/wat`, with #416's manifest and lockfile),
which `../546-redraft-5364b/surface.ts` builds outside the checkout into `target/acceptance-5364b-wat` once.
