# Acceptance tests for #1491: a write to a bound signal sends one op and the app redraws only its node (redraft for #4688)

Written blind at the base `af1cb047c` for two criteria of issue #1491, `#1491.019ece70` and `#1491.c612e22c`, under the
timing rule of #4609: a timing run counts only when the machine left at least one core idle over it (`idle` >= 1000, in
thousandths of a core); the one-minute load is a reading beside it and decides nothing.

## What I read

- issue #1491's body, issue #4609's body and the two criteria, as saved for this job
- `docs/technical-design.md` ("How we know version 0 works", Dogfooding, Wrong programs, "Failing on an assertion",
  Criteria to tests), `docs/parallel-proof.md` (12a), `docs/canvas-primitives.md` ("Panel runtime and panel host"),
  `AGENTS.md`, `GLOSSARY.md`
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/wait-ratchet.mjs`,
  `scripts/loads-lint.mjs`, `scripts/lanes.mjs`, `scripts/lanes-lists.mjs`, `vitest.config.ts`
- `crates/deep-app/src/panel_check.rs` (`deep-app panel-bench --writes`, its `Bound` writes, `applied_frame`, the plants
  `sends_whole_tree` and `rebuilds_native_tree`), `crates/deep-app/src/panel_panes.rs`, `panel_tree.rs`, `hosted.rs`,
  `crates/deep-app/Cargo.toml` (`panel-check`), `crates/deep-panel-runtime/guest/prelude.js` (`signal`),
  `vendor/gpui-fast/src/window/frame_counts.rs`
- other suites' conventions: `tests/acceptance/1832/README.md` (the line form), `tests/acceptance/29-redraft-4688/`,
  `tests/acceptance/358-redraft-4375/`, `tests/acceptance/1492-redraft-4375/helpers.ts`, `tests/acceptance/3233/`,
  `tests/acceptance/262-redraft-1830/budgets.test.ts`, `tests/acceptance/4609/plants/counters.mjs`

## Surface under test

`deep-app panel-bench --origin agent_built --panel DIR --runs 1 --updates 100 --writes N --out FILE [--planted P]`, from
the release `deep-app` built with `cargo build --release --locked -p deep-app --features deep-app/panel-check` (cargo
reuses a fresh build). It renders the panel, then writes signal 0 N times; for each write its record holds the op's bytes
(`writes.opBytes`), the time of the write across the boundary to its op (`writes.boundaryNs`) and the app's frame after
that op (`writes.frames`: `viewsRendered`, `elementsBuilt`, `cpuNs`, `frameNs`), beside `nodes`, `treeBytes`, the tree
and the full tree's update times (`runs[0].totalNs`).

The panels are written by the test (`helpers.ts`, `panelSource`): a `v_flex` root holding a fixed-size cell (`w(120)`,
`h(24)`) whose text is the signal `count`, passed itself (`.child(count)`), then rows of fixed-size cells, each with its
own text. 40 rows of 5 cells make 443 nodes; 64 rows of 31 cells and one of 30 make 4,096. Every cell fits the bench's
1400 x 900 panel area.

## Run

```sh
npx vitest run tests/acceptance/1491-redraft-4688/
node node_modules/typescript/bin/tsc -p tests/acceptance/1491-redraft-4688/tsconfig.json
```

The file runs alone (`lane.json`): its timed runs read the cores left idle on the whole machine.

## Tests (`signal-op.test.ts`)

| Test | Criterion | Expected |
|---|---|---|
| `#1491.019ece70` each of 100 writes to the bound text of the 443-node panel sends one {key, prop, value} line, and a planted host that sends the whole tree fails naming the bytes | `#1491.019ece70` | every write's `opBytes` is the byte length of `{"key":K,"prop":"text","value":"w<k>"}` for the one node K showing the counter; under `--planted sends_whole_tree` all 100 writes fail, the first naming the bytes sent and the whole tree's bytes |
| `#1491.019ece70` on a reference Mac the update across the process boundary has p99 at most 0.2 ms ... | `#1491.019ece70` | `judgeLimit` PASS on five runs' p99 of `boundaryNs` against 0.2 ms; the full tree's p99 update is printed beside it, against the issue's 2.10 ms |
| `#1491.c612e22c` the frame after each op on the 443-node and 4,096-node panels records views rendered and elements built beside the boundary time ... | `#1491.c612e22c` | each of 100 frames records `viewsRendered`, `elementsBuilt` and `frameNs` beside a `boundaryNs`, and builds fewer elements than the panel has nodes; under `--planted rebuilds_native_tree` a frame fails, naming `<n>-node panel` |
| `#1491.c612e22c` on a reference Mac the app's frame after one op fits the 4 ms update budget at 443 nodes ... | `#1491.c612e22c` | `judgeLimit` PASS on five runs' p99 of `frameNs` against 4 ms |
| `#1491.c612e22c` ... at 4,096 nodes ... | `#1491.c612e22c` | the same at 4,096 nodes |

### Timing

- Each panel size has one warm-up `panel-bench` run, then five, each 1,000 writes; the 443-node runs serve both
  criteria. A run is one whole `panel-bench` process (window, 164 renders, 1,000 writes, each with its frame), so it
  lasts well over 100 ms; its `idle` is `idleSince(idleMark())` around it.
- The load is pinned: `helpers.ts` sets `os.loadavg` to four times the cores plus one and calls
  `syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported; `os.cpus()` stays real. Each run's `loads` are
  read through it, so they read above the cores.
- Each judgement makes two `judgeLimit` calls, both with `loads` and `idle`: the verdict on the five readings, and a
  probe on five zero readings with this run's `idle` and loads of 0, which asks the judge whether this machine is a fit
  reference Mac with every run a core idle. FAIL fails; BLOCKED fails; PASS passes; INCONCLUSIVE fails at
  `expect(verdict.status).toBe('PASS')` when the probe read PASS, and otherwise skips with a message that starts
  `INCONCLUSIVE`.

## Twins (`twins.json`)

| Twin | Edit | Fails |
|---|---|---|
| `decides-by-load` | `scripts/benchmark.mjs`, `judgeLimit`: the three lines that read `idle` read `loads` instead, INCONCLUSIVE when a run's load at its start or end is at or above `cpus().length`; `idle` is ignored | the three timing tests on a fit reference Mac, at `expect(verdict.status).toBe('PASS')`: the pinned load reads loaded, while the probe's loads of 0 read fit |
| `whole-tree-sent` | `crates/deep-app/src/panel_check.rs`, `bench_writes`: the whole tree's bytes are added to every write, not only under `sends_whole_tree` | the first `#1491.019ece70` test, at the one-line assertion |
| `rebuilds-on-op` | `crates/deep-app/src/panel_check.rs`, `Window358::apply`: an op in a pane drops the panes and redraws the whole tree unless planted | the first `#1491.c612e22c` test, at the elements assertion |

## Readings where the issue leaves a choice

1. "The update across the process boundary" is the record's `boundaryNs`: the write into the panel's guest to its op.
   Since #4375 the guest runs in the app's process, so the boundary is the guest's, not another process's.
2. "p99" is the 99th percentile of one run's 1,000 writes, the run's reading; the 4 ms update budget is read at p99 too,
   as #358's suite judges it.
3. "Against the full tree's 2.10 ms" is printed beside the verdict, never asserted: the issue gives 2.10 ms as the old
   cost, not as a limit.
4. "Sends one line" is checked as bytes: each write's bytes equal one `{key, prop, value}` line for the bound node. The
   value is the bench's own write, `w<k>` for write k (`bench_writes`).
5. "Rebuilds the panel's native tree" is a frame that builds as many elements as the panel has nodes or more. The right
   app redraws only the pane holding the node, so it builds far fewer.
6. "The app's frame after one op" is `frameNs`, the draw after the op is applied.

## Not proven here

- The 4,096-node panel's update across the boundary is not timed: the criterion gives 0.2 ms for the update at 443.
- `cpuNs` is recorded but not judged: the criterion names views rendered and elements built.
- The timing tests can only fail on a reference Mac; elsewhere they skip as INCONCLUSIVE, under the twin too.
