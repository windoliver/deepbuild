# #546's criteria `#546.dc7898bc` and `#546.73b1f110`, redrafted blind for #5364

Written blind from issue #546's body (with its edit history, for the text `#546.73b1f110` hashes), the design
(`docs/canvas-primitives.md`: Logic: work across steps, Logic: step blocks, Check input: logic kinds) and the base
commit `efc5a2416d64`, which carries ADR 0107's units and the metering record `crates/deep-logic/metering.json` (one
reading, Mac18,1: 0.197 ns per fuel unit in the app, 0.199 on the web). No earlier test of these criteria was read.

`deep.ts` is the driver the four redraft folders of #5364 share: it runs `deep-logic` and `deep-show run` from
`target/debug` (or `DEEP_BIN_DIR`), builds nothing, writes the suite's own looping programs as WebAssembly bytes, and
reads the bake's fuel, the budget's failures and `deep_kinds`' tables. A missing binary reads BLOCKED.

## The base's table

The step ceiling is ⌊frame CPU × 3/4 ÷ ⌈rate ÷ 60⌉ ÷ ns per fuel unit⌋, held to the cap of 10,000,000. On the base's
record the 4 ms classes (figure, work product, showpiece) reach the cap at 30 and 60 Hz in the app and on the web; at
120 Hz they are 7,614,213 (app) and 7,537,688 (web). The 2 ms classes (core view, data view) are 7,614,213 and 7,537,688
at 30 and 60 Hz and 3,807,106 and 3,768,844 at 120 Hz. Export is the cap everywhere.

## Criteria to tests

| Criterion | Test | What it asserts |
|---|---|---|
| `#546.dc7898bc` | `table.test.ts`, first test | `deep_kinds` `step_ceilings` holds every class, both hosts and 30, 60 and 120 Hz, each the formula over the ns per fuel unit `deep-logic`'s `about` reports (the metering record's); the web's below the app's, 30 Hz's equal to 60 Hz's and 120 Hz's half of 60 Hz's within one unit wherever neither is the cap; data view at 60 Hz is the design's 7,614,213 and 7,537,688 and figure the cap. The criterion's planted table, 10,000,000 everywhere, is judged in the test and fails naming `data_view`. |
| `#546.dc7898bc` | `table.test.ts`, second test | A data view item at 60 Hz whose steps use the web ceiling less 1,000, the midpoint of the two ceilings, and the app ceiling plus 1,000 (ceilings read from `deep_kinds`): logic.budget on `[app, web]` fails exactly step 2 on the web and step 3 on both, each naming the ceiling `deep_kinds` returns; as a figure the same bake fails none. A data view item at 30 Hz whose step uses 9,000,000 (over the 30 Hz ceiling) runs pipelined and is held to min(2 × the 60 Hz ceiling, 10,000,000) on each host, and fails nothing. |
| `#546.73b1f110` | `web.test.ts`, first test | A figure item at 120 Hz whose step 1 uses the midpoint of 7,537,688 and 7,614,213: logic.budget on `[app, web]` reads FAIL with exactly one ceiling failure, step 1, host web, its fuel and 7,537,688; on `[app]` it reads PASS. The failures equal `fixtures/linux-arm64.json`, recorded once from the base on the Spark. |
| `#546.73b1f110` | `web.test.ts`, second test | The same item with a step of 7,000,000, under both ceilings, reads BLOCKED on `[app, web]`, with no failure and an ask naming host web. The criterion's planted logic.budget (the same reply reading PASS with no ask) is judged in the test and fails naming host web. |

## Cases the base's table forces

- `#546.73b1f110` names the figure class (the text the ID hashes; the issue's current text names data view). At 30 and
  60 Hz the figure class's app and web ceilings are both the cap, so no step lies between them; at 120 Hz they are
  7,614,213 and 7,537,688. The test uses 120 Hz, the one rate where the criterion's step exists for its class.
- `#546.dc7898bc`: "over twice it for a pipelined item" can't be shown above the cap, since a step past `budget.fuel`
  (at most 10,000,000) traps before logic.budget reads it and twice any live class's 60 Hz ceiling is at least the cap.
  The test holds a pipelined step over the 30 Hz ceiling and asserts the held value is twice the 60 Hz ceiling held to
  the cap, which is what the design's "never above the cap" makes of it.
- "The same on macOS and Linux": this job had only the Spark (Linux arm64). The test compares the failures with a
  recording made on Linux arm64 (fuel 7,575,946); the macOS half holds only when this file runs on a Mac against the same recording. It has
  not run on a Mac.

## Planted twins (`twins.json`, line form)

| Twin | Where | What fails |
|---|---|---|
| `table-publishes-fuel-cap` | `crates/deep-logic/src/budget.rs`, `ceilings`: every entry the cap | `table.test.ts`'s first test at the formula, naming `data_view` (needs `deep-show` rebuilt) |
| `pipelined-held-to-its-step-ceiling` | `budget.rs`, `held`: a pipelined item held to its own rate's ceiling | `table.test.ts`'s second test at the pipelined item's held ceiling |
| `web-passes-from-fuel` | `budget.rs`: the web never BLOCKED | `web.test.ts`'s second test: verdict PASS, host web |
| `web-ceiling-by-app-reading` | `budget.rs`, `ceiling`: the web divides by the app's reading | `web.test.ts`'s first test: no web failure for the step between the ceilings |

## Run

```sh
cargo build --locked --bin deep-logic --bin deep-show
npx vitest run tests/acceptance/546-redraft-5364
```

## Runs

On the Spark (linux/arm64), debug builds of `deep-logic` and `deep-show` at the base, each file alone under `scripts/throttle.mjs test`. Run `r5364a` (2026-12-19 20:38 to 21:46 UTC): the cold build, the first pass and a probe of the sense library's fuel by eye range and spread (not kept). Run `r5364b` (21:47 to 23:14 UTC): `tsc --noEmit` and `twins-lint --listed` pass; every file below passes at the base; then each twin's lines laid alone on the base, `deep-logic` rebuilt (and `deep-show` where the table says), the file run and the source restored.

| File | Base | Twin: where it fails |
|---|---|---|
| `table.test.ts` | 2 pass | `pipelined-held-to-its-step-ceiling`: second test, the held ceiling reads `{app: 7614213, web: 7537688}`, not `{app: 10000000, web: 10000000}`; first passes. `table-publishes-fuel-cap`: first test at the formula; the second fails too, its step past the planted 10,000,000 ceiling trapping `fuel` in the bake |
| `web.test.ts` | 2 pass (first: one failure, step 1, web, fuel 7,575,946, ceiling 7,537,688) | `web-ceiling-by-app-reading`: first test, verdict BLOCKED not FAIL; second passes. `web-passes-from-fuel`: second test at the BLOCKED judge; first passes |
