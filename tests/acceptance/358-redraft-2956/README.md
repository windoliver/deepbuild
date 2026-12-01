# Acceptance tests for #358.b02d1647: the decision records the panel host's 443-node cost with the JIT off, against 4 ms

## Criterion

> The decision records the panel host's element-tree cost on gpui-shell's 443-node benchmark, with the JIT off, against the 4 ms per-update budget

ID `#358.b02d1647`. Every test here carries it.

## Inputs

- Issue #358's body, the base `a7ef9fb92` (`origin/main`), and `AGENTS.md` and `GLOSSARY.md`.
- The design, as `node scripts/design-section.mjs --issue 358` prints it. From `docs/technical-design.md`: "Every task carries its own budgets", "The reference Macs", Dogfooding, "Tests written first", the Panel section, and the Decided row "Where agent-built panels run". From `docs/canvas-primitives.md`: "Panel runtime and panel host".
- gpui-shell at the commit `Cargo.lock` pins (`gpui-kit` `e97fe438`): `crates/shell/src/tests/benchmark.rs` and its README.
- The base as it is: `crates/deep-panel-host`, `deep-app panel-bench` (`crates/deep-app/src/panel_check.rs`), `docs/spikes/358/record.json`, `crates/deep-show/reference-macs.json`, and `fingerprint`, `judgeLimit` and `references` from `scripts/benchmark.mjs`.

## How to run

These are `node --test` files.

Build the binaries first, with the command the record names:

```
cargo build --release --locked -p deep-panel-host -p deep-app --features deep-app/panel-check
```

Then run:

```
node --test tests/acceptance/358-redraft-2956/decision.test.mjs
node --test tests/acceptance/358-redraft-2956/bench-shape.test.mjs
node --test tests/acceptance/358-redraft-2956/budget.test.mjs
```

- `decision.test.mjs` reads files only, and needs no build.
- `bench-shape.test.mjs` and `budget.test.mjs` need `target/release/deep-app` and `target/release/deep-panel-host`, or the same paths under `CARGO_TARGET_DIR`. A missing binary fails as `BLOCKED`.
- `budget.test.mjs` is the timed file in `lane.json`.
- Each file takes well under a minute on a reference Mac.

## Tests, and how each decides

| File › test | PASS / FAIL | INCONCLUSIVE | Machines |
|---|---|---|---|
| `decision.test.mjs` › the spike record holds five runs of gpui-shell's 443-node benchmark tree, timed across the process boundary with the JIT off | The record's `cost` must have: five runs, each with a warm-up and at least 100 timed updates, with every total at or above its script time; a tree of exactly 443 nodes shaped like gpui-shell's 40×5 grid plus its Refresh button; `jit` reading `{nativeEnabled: false, installed: 0, nativeEntries: 0}`; and a host PID that differs from the app's. Anything else fails. | never | any |
| `decision.test.mjs` › the spike record ran on a reference Mac on mains, with Low Power Mode off and the thermal state nominal | The record's `machine` must match one of `scripts/benchmark.mjs`'s `references` on model, chip and memory, with `power: ac`, `lowPowerMode: false`, `thermalState: nominal` and a macOS build. Anything else fails. | never | any |
| `decision.test.mjs` › the decision states the worst P99 per update its record's runs give for the 443-node benchmark with the JIT off, and the median beside it | The Decided row must name the 443-node benchmark, gpui-shell, the JIT off, the 4 ms budget and a per-update cost. Three numbers must also agree: the record's `worstP99Ms` with the worst P99 recomputed from `totalNs` (to within 1e-6 ms), the stated P99 figure with that worst P99 (to within 0.005 ms), and any stated median with the median of all runs' `totalNs` pooled (to within 0.01 ms). | never | any |
| `decision.test.mjs` › the decision keeps the panel host only when all five runs fit the 4 ms per-update budget, and names a miss otherwise | The five per-run P99s are judged by the design's rule: PASS when all are within 4 ms, FAIL when all are over 4 ms by more than the margin, and the margin is the larger of 5% and the runs' spread. The record's `fits` must match that judgement. The decision must keep the panel host on a PASS and name the miss on a FAIL. The "Revisit when" cell must name the budget. Runs that decide neither way fail this test. | never | any |
| `bench-shape.test.mjs` › the real panel host sends gpui-shell's 443-node benchmark tree to the app from its own process, with the JIT off | The test runs `deep-app panel-bench` on a port of gpui-shell's benchmark template that imports only `@deepbuild/panel`. The app must hold the 443-node tree in gpui-shell's shape, the JIT metrics must be off and zero, the host PID must differ from the app's, and all 50 updates must be timed. | never | any Mac that builds the app |
| `bench-shape.test.mjs` › the benchmark's per-update cost moves with the panel's script: a render that spins 2 ms more reads at least 0.9 ms more | The test runs two one-node panels, the second spinning on `Date.now()` for 2 ms per render (at least 1 ms of wall time). Both the median script time and the median total time must rise by at least 0.9 ms. The rise is a lower bound, so load cannot fake it. | never | any Mac that builds the app |
| `budget.test.mjs` › on a reference Mac the real panel host's 443-node update meets the 4 ms budget exactly when the decision says it does | The test makes five fresh-host runs of 200 updates after the app's warm-up, reads the load at each run's start and end, and takes each run's P99 of `totalNs`. `judgeLimit` from `scripts/benchmark.mjs` judges them against 4 ms. On a PASS the decision must keep the panel host; on a FAIL it must name the miss. A decision that is silent either way fails before any run. | Off the four reference Macs, off mains, in Low Power Mode, at any thermal state but nominal, or with a load above the core count, the result is a reading. Runs that straddle the margin are also undecided. Both end as a skip that says `INCONCLUSIVE: … this is not a pass`, as `tests/acceptance/1432` does. `BLOCKED` fails. | Mac15,7, Mac15,12, Mac17,10, Mac18,1 |

## What I pinned

- **The decision** is the cell after "Where agent-built panels run" in `docs/technical-design.md`'s Decided table. The cell after it is "Revisit when".
  - A kept host reads as "panel host stays", "keep(s) the panel host" or "the panel host is kept".
  - A miss reads as "doesn't/does not fit", "misses", "over the 4 ms" or "exceeds the 4 ms".
  - The cost is the number before "ms at worst P99", and the median is the number after "median near/of/about".
- **The record** is `docs/spikes/358/record.json`.
  - Its fields are `cost.runs[].{warmup, scriptNs, totalNs}`, `cost.tree`, `cost.jit`, `cost.hostPid`, `cost.appPid`, `cost.worstP99Ms`, `cost.fits`, `machine`, `app.bin`, `host.bin`, `bench` and `build`.
- **P99** is gpui-shell's own `p99` from `benchmark.rs`: the ⌈n·99/100⌉-th smallest value.
- **The per-update cost** is `totalNs`, from an invalidation to a tree the app holds, as the decision words it. The worst P99 is the largest of the five per-run P99s.
- **The benchmark** is gpui-shell's `TEMPLATE`, with `ROWS = 40` and `COLUMNS = 5`.
  - Its tree has 443 nodes: a `v_flex`, 40 `h_flex` rows of 5 `div` cells, each cell with a `text` reading `row:column`, and a `Button` with the text `Refresh`.
  - My port imports `View`, `div`, `v_flex`, `h_flex` and `Button` from `@deepbuild/panel` instead of `gpui-kit` and `gpui-base`.
- **`deep-app panel-bench`** takes `--origin agent_built --host PATH --panel DIR --runs N --updates N --out FILE` and writes `{runs, jit, hostPid, appPid, tree}`, as the base's `panel_check.rs` does. Its argv head comes from the record's `bench`.
- **The machines, conditions and five-run rule** come from `references`, `fingerprint` and `judgeLimit` in `scripts/benchmark.mjs`, which `crates/deep-show/reference-macs.json` mirrors.

## Assumptions a later redraft may revisit

- I judge the five P99s by the design's five-run rule ("all five within the limit" to pass), with the P99 as the per-run statistic, because the decision speaks of the worst P99. A redraft could instead judge medians, or the pooled P99.
- The live test compares verdicts, not numbers, with the decision. The design says a budget holds on every reference Mac, so a reading of 3 ms on the M6 does not contradict a recorded 2.10 ms from the M3.
- The spike's record is held to the reference Macs and their conditions. A decision citing a reading made elsewhere fails, and is not judged INCONCLUSIVE, because what is under test is the recorded decision, not this machine's timing.
- The median check applies only if the decision states a median.
- The spin test assumes QuickJS's `Date.now()` is wall time under the empty policy. gpui-shell's own sandbox tests spin on it.
- The spin is 2 ms so the update stays under 4 ms. A host that enforces the budget by interrupting a render would then still answer.
- The test reports INCONCLUSIVE as a node:test skip whose message starts with `INCONCLUSIVE:`, as `tests/acceptance/1432/budgets.test.mjs` does. A lane that counts skips as passes would misread it.

## Wrong programs (for the twins)

| Wrong program | Test that fails | Failure |
|---|---|---|
| A record whose `worstP99Ms` or `fits` disagrees with its runs, e.g. `fits: true` with runs at 5 ms | decision › keeps … only when … fit | `the record says fits is true, its five P99s … say FAIL` |
| A decision silent on a miss: runs over 4 ms (all > 4.2 ms), decision still says "the panel host stays" | decision › keeps … only when … fit | `… miss the 4 ms budget, and the decision reads fits` |
| A decision whose stated P99 isn't its runs', e.g. "1.50 ms at worst P99" | decision › states the worst P99 | `the decision states 1.5 ms at worst P99, its record's runs give 2.104 ms` |
| A decision with no 443-node, JIT-off or 4 ms wording | decision › states the worst P99 | `the decision names no 443-node benchmark` (or JIT off / 4 ms) |
| A record whose tree isn't 443 nodes, e.g. 30 rows | decision › five runs … 443-node | `the recorded tree has 333 nodes, not 443` |
| A record with the JIT on (`nativeEnabled: true` or `nativeEntries > 0`) | decision › five runs … JIT off | `the recorded host ran with the JIT on or compiled native code` |
| A record measured in process (`hostPid === appPid`) | decision › five runs | `the recorded host ran in the app's own process` |
| A record with three runs, or no warm-up | decision › five runs | `the record holds 3 runs, not 5` |
| A record from a non-reference Mac, on battery, or thermal `fair` | decision › reference Mac | `the record ran on … none of the reference Macs` / `on battery power, not mains` |
| A host that sends a tree other than the panel's (drops the Button, or 442 nodes) | bench-shape › 443-node tree | `the app holds a tree of 442 nodes, not 443` |
| A host built without `deny_native_code` (`deep-panel-host-jit-control` put in its place) | bench-shape › JIT off | `the panel host ran the benchmark with the JIT on or compiled native code` |
| A bench that mounts the panel in the app's process (`hostPid` set to the app's) | bench-shape › own process | `the benchmark ran in the app's own process` |
| A host whose cost doesn't move with the script (reports a constant `scriptNs`, or times before the render) | bench-shape › cost moves | `a render spinning 2 ms more read 0.000 ms more script time per update` |
| A host that sleeps 5 ms per update, while the decision says it stays (on a reference Mac) | budget | `… miss the 4 ms budget on Mac…, and the decision reads fits` |
| A decision that reads neither way ("so we will see") | budget, and decision › keeps | `the decision neither keeps the panel host nor names a miss` |
