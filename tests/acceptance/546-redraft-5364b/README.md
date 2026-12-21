# #546's criteria 2 (as #546.73b1f110 reads) and 4, blind redraft 5364b

A blind redraft (#5364, job 5364b) of **#546.dc7898bc** (criterion 4) and **#546.73b1f110** (criterion 2 in the text
the ID was taken from, which names the figure class; the issue's current text names the data view class), written from
the issue, the design (Logic: work across steps, Check input: logic kinds) and the code at efc5a2416d, which carries ADR
0107's fuel units and the metering record `crates/deep-logic/metering.json` (Mac18,1: 0.197 ns a fuel unit in the app,
0.199 on the web). Every expected ceiling is the formula's from that record, ⌊ms × 1e6 × 0.75 ÷ ⌈rate ÷ 60⌉ ÷ ns per
fuel⌋ capped at 10,000,000, read back from deep_kinds' `step_ceilings`.

`surface.ts` is this job's shared surface for its four folders: it runs `target/debug/deep-logic` (JSON lines) and
`deep-show run` (deep_kinds), assembles programs with #190's assembler (`tests/acceptance/190/wat` built with #416's
manifest and lockfile, outside the checkout, into `target/acceptance-5364b-wat`), and builds the loop program whose
steps burn a set fuel: one calibration bake reads a loop turn's fuel and the step's fixed fuel, and the counts for each
target are sized from them. Every fuel a test compares is the bake's own.

## Why the cases differ from the criteria's figures

- **#546.73b1f110** names the figure class. At 60 Hz its ceilings are the fuel budget's cap on both hosts (10,000,000),
  so no step lies between them. The test steps at **120 Hz**, where the figure class's ceilings are 7,614,213 in the app
  and 7,537,688 on the web, and puts one step midway between them.
- **#546.dc7898bc**: "the web's below the app's, 30 Hz's equal to 60 Hz's and 120 Hz's half of it" are checked where
  neither ceiling is the cap, as the criterion says: the 2 ms classes (core view, data view) at 30, 60 and 120 Hz. The
  logic.budget half uses the data view class at 60 Hz (7,614,213 app, 7,537,688 web). A pipelined item is held to
  twice the 30 Hz ceiling, never above the cap: twice 7,614,213 passes the cap, so its ceiling is 10,000,000, and the
  test shows steps over the 30 Hz ceiling pass.
- logic.budget is called with `fuel_share: 1` where steps use most of their 10,000,000 budget, since the default share,
  0.5, would fail them for a reason neither criterion names.

## Tests

`ac4-step-table.test.ts` (#546.dc7898bc):

- **deep_kinds returns each class's step ceiling on both hosts at 30, 60 and 120 Hz as the formula gives it.** Checks the
  logic module's `about` divides by the record's ns per fuel unit, every published ceiling against the formula (a
  mismatch names the class, rate and host), the web below the app, 30 Hz equal to 60 Hz and 120 Hz half of 60 Hz within
  one fuel unit. Twin **table-publishes-fuel-cap** (`budget.rs`: the table publishes the cap as every ceiling) fails at
  the formula comparison, naming each class.
- **logic.budget fails exactly the data view steps over the 60 Hz ceiling on each host, and holds a pipelined 30 Hz item
  to twice its ceiling.** Eight steps from 5.0M to 9.4M, one between the two ceilings: the failing steps on each host
  equal the bake's steps over deep_kinds' ceiling, each naming that ceiling and the bake's fuel; the same program at 30
  Hz reads `pipelined`, its report's ceiling is twice the 30 Hz one capped, and it fails no step. Twin
  **budget-ignores-pipelining** (`budget.rs`: no item is held as pipelined) fails at the pipelined assertions.

`ac2-figure-web.test.ts` (#546.73b1f110):

- **A figure step between the web and app ceilings passes on the app and fails on the web.** On `[app]` PASS; on
  `[app, web]` FAIL with exactly one failure, naming the step, the host web, the web ceiling and the bake's fuel, from
  the bake alone (no browser runs). Twin **web-ceiling-from-app-reading** (`budget.rs`: the web ceiling divides by the
  app's ns per fuel unit) fails at the first assertion, the web ceiling no longer below the app's.
- **A figure piece whose steps all fit both ceilings reads BLOCKED on the web**, with no failure and one block naming the
  host web. Twin **web-passes-from-fuel** (`budget.rs`: the web part passes from fuel alone) reads PASS and fails at the
  BLOCKED assertion.

## What this redraft does not prove

- "The same on macOS and Linux" (#546.73b1f110): these runs are on Linux only. The verdict comes from the bake's fuel,
  which the rewrite fixes, but no macOS run was made here.
