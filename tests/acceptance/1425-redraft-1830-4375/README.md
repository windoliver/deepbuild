# Blind redraft of #1425's budgets (AC5) after #4375, keeping #1830's per-run loads

AC5 `#1425.30ab78a9`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a panel's
update stays within its budget, with no new time on the load path above 1 ms."

#4375 retires `deep-panel-host` (its `serve` and `run` modes), gpui-shell and the Cargo target `acceptance_1425`
(`tests/acceptance/1425/app/panels.rs`). `tests/acceptance/1425-redraft-1830/budgets.test.ts` builds that host, serves
each panel in it and runs that target, so it can't run after #4375. This folder judges the same criterion through the
surfaces #4375 leaves. It was written by a redraft job that saw the issues, the design, the base `2d3d772a4` and the two
acceptance folders named below, and no implementation of #4375. The implementer doesn't edit these files; a dispute
goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1425 (scope, eight criteria, proof), issue #1830 (every `judgeLimit` call gets `loads`), issue #4375 with its
  Amendments (panels stay JavaScript in a wasm2c-translated QuickJS guest in the app's process; suites that compiled
  against gpui-shell are carried by blind redrafts).
- `tests/acceptance/1425-redraft-1830/` (README, `budgets.test.ts`, `tsconfig.json`) and `tests/acceptance/1425/`
  (`helpers.ts`, `budgets.test.ts`, README, `BASE-FAILURE.txt`).
- `tests/acceptance/4375/README.md` and `runtime.mjs`: `deep-panel-runtime bench --panel <dir> --panels <k> --warmup <w>
  --updates <u> --out <file>` writing `{updateNs, nodes, treeBytes, tree}`, and `deep-app panel-check` with no `--host`.
- `tests/acceptance/1425-redraft-4375/`: README, `panels.rs` (AC5_LOAD writes `$DEEP_1425_OUT/load.json` as
  `{panel: {checkedMs: [5], uncheckedMs: [5]}}`, a name filter as its one argument, `harness = false`), `lane.json`.
- `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `validateBudgets`),
  `scripts/loads-lint.mjs`, `benchmarks/budgets.json` with `benchmarks/tasks/0134-panel-module-load.json` and
  `benchmarks/panel-module.mjs`, `scripts/lanes-lists.mjs` (lane files), `docs/technical-design.md` (Dogfooding; Every
  task carries its own budgets; The reference Macs; Load, with #4609's idle cores; the Decided row "Where agent-built
  panels run", which names the 4 ms per-update budget). `AGENTS.md`.
- At the base, to see which panels need data: `crates/deep-app/panels/*/main.js` and `deep_app::deepbuild_module`
  (`needs_you`, `sessions`, and `quotes` under the `spike` feature).

## Old test → new test → criterion

| Old test (`1425-redraft-1830/budgets.test.ts`) | New test (`budgets.test.ts` here) | Criterion |
|---|---|---|
| the perf lane has the task panel-module-load, a #1425 first measurement, valid against the merge base's budgets, and it runs | same name, same body | AC5 |
| on a reference Mac, each of the 12 panels updates within 4 ms and the load check adds at most 1 ms to its load: update runs from `deep-panel-host serve` (`scriptNs`), load-path runs from `cargo test --test acceptance_1425` | same name: update runs from `deep-panel-runtime bench` (`updateNs`), load-path runs from the built `acceptance_1425_redraft_4375` binary's AC5_LOAD | AC5 |
| (none) | planted: on a fit reference Mac, five update runs over 4 ms read FAIL naming the panel, five within read PASS, and a panel with no reading reads BLOCKED | AC5 |
| (none) | planted: a load.json missing a panel, or holding fewer than five runs for one, is refused naming the panel | AC5 |
| `../1425/helpers.ts` › `buildHost`, `serve`, `rustSuite` | **no_counterpart**: the host and `acceptance_1425` are retired; this file builds what it runs itself and imports nothing from `../1425/` | — |

## How the runs are taken

- **A panel's update**, against 4 ms (the design's per-update budget for a panel in the app). One run is one
  `deep-panel-runtime bench --panel crates/deep-app/panels/<panel> --panels 1 --warmup 5 --updates 20`; its value is the
  slowest of the 20 `updateNs`. That is the first draft's quantity (5 untimed, slowest of 20 more), timed by #4375's
  runtime from an invalidation to the typed tree the host holds. Five runs a panel.
- **New time on the load path**, against 1 ms. `acceptance_1425_redraft_4375` is built once with `--no-run`, then its
  executable is run five times with the filter `30ab78a9`; each run's value, a panel at a time, is the first entry of
  `checkedMs` less the first of `uncheckedMs` in that invocation's `load.json`, floored at 0. As in #1830's draft, a
  load-path run brackets one whole invocation, and its readings are shared by the 12 panels.
- **Each run's readings**: `os.loadavg()[0]` just before and just after (`loads`, #1830), and `idleSince(idleMark())`
  over it (`idle`, #4609, which `scripts/loads-lint.mjs` asks of a new call). Every `judgeLimit` call gets both, five
  each, in the runs' order, with this machine's `fingerprint()`.
- **The verdict**: any FAIL fails, printing every panel's runs, loads, idle cores and verdicts. A missing surface (a
  build, the target's test not reported or failed, `load.json` short a panel) fails as `BLOCKED: …` before any judging.
  A panel `bench` can't run is listed and the test fails `BLOCKED` after the others are judged. Otherwise any
  INCONCLUSIVE skips with `INCONCLUSIVE …` and the readings. A skip is never a pass.

## Surfaces

Used as they are named, nothing new asked of the implementer:

- `cargo build --release --locked -p deep-panel-runtime` and its `deep-panel-runtime bench` (#4375's README, §1).
- The Cargo test target `acceptance_1425_redraft_4375` in `crates/deep-replica` and its AC5_LOAD test, named
  `#1425.30ab78a9 the load path timed with the module check and without it, for each of the 12 panels`, with
  `DEEP_1425_OUT` (`tests/acceptance/1425-redraft-4375/README.md`, Registration).
- `benchmarks/budgets.json`'s `panel-module-load` and its command `node benchmarks/panel-module.mjs`.

### BLOCKED: panels that need the record

Seven panels read data from the app: `338-cap20`, `338-drop-folded`, `338-hide-newest`, `338-list-superseded` and
`338-needs-you` call `needs_you()`, and `claude-code` and `codex` call `quotes()`. A bare `deep-panel-runtime bench`
has no record (at the base the host says "the app hasn't read the record from the hub yet"). #4375's README defines no
flag that feeds `bench` a record, and names `deep-app panel-bench` only to say it isn't used. So no surface #4375
defines times these panels' updates with their data. This file doesn't invent one: such a panel's `bench` failure is
reported by name and the test reads `BLOCKED`. If #4375's runtime serves these modules in `bench` (as the old host's
`run` did), they are timed like the rest.

## How to run

macOS, the repo's Node, after `npm ci`, with the target registered (Registration in
`tests/acceptance/1425-redraft-4375/README.md`):

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
scripts/lease node scripts/throttle.mjs build -- cargo test --locked -p deep-replica --test acceptance_1425_redraft_4375 --no-run
scripts/lease node scripts/throttle.mjs build -- cargo build --release --locked -p deep-panel-runtime
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1425-redraft-1830-4375 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1425-redraft-1830-4375/tsconfig.json
```

The file builds both itself too (a fresh build is a no-op). Every process it starts is a child it waits for; nothing
leaves the machine but cargo's fetches; no model is called. Delete `tests/acceptance/1425-redraft-1830-4375/node_modules`
if Vitest leaves one.

## Registration

`lane.json` here runs the folder alone (`binary and timing:`), with `budgets.test.ts` timed. In
`scripts/lanes-lists.mjs`, by the implementer:

```js
redrafted['tests/acceptance/1425-redraft-1830/budgets.test.ts'] = 'tests/acceptance/1425-redraft-1830-4375/'; byHand.push('tests/acceptance/1425-redraft-1830/budgets.test.ts');
```

## Base run

See `BASE-FAILURE.txt` (2026-12-05, Mac17,10, load 5.5). The timing test is `BLOCKED`: no
`acceptance_1425_redraft_4375` target and no `deep-panel-runtime` package at the base. Both planted tests pass. The
perf-lane test wasn't run, since its command builds `deep-panel-host` at the base. No PASS or FAIL of the timing test
has been seen.

## What a reviewer may revisit

- The seven data-reading panels above: BLOCKED unless `bench` serves `needs_you` and `quotes`. A redraft could take a
  record flag on `bench` if #4375 adds one, or time `deep-app panel-check --serve` with
  `1425-redraft-4375`'s `--record`, though that times a pipe round trip, not the update.
- `idleSince` reads null for a run under 100 ms, which reads INCONCLUSIVE. One update run is one `bench` process with 25
  updates; if the wasm2c runtime starts and runs that in under 100 ms, every update reading stays INCONCLUSIVE. More
  updates a run would lengthen it, but would change the first draft's slowest-of-20 quantity.
- A load-path run's readings span a whole invocation of `panels.rs` (24 children), not the one load difference taken
  from it, as in #1830's draft.
- The perf-lane test runs `node benchmarks/panel-module.mjs`, which today runs `deep-panel-host run`. #4375 has to keep
  that command working through the new runtime: the task's command is frozen by `validateBudgets`, its script isn't.
- "Compared with the merge base": the absolute limits are judged here; the merge-base comparison is the perf lane's, as
  in both earlier drafts.
