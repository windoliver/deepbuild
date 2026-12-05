# Blind redraft for #1491: the boundary's p99 and the app's frame after one op

## Criteria

- `#1491.019ece70`: The update across the process boundary has p99 at most 0.2 ms, against the full tree's 2.10 ms. A planted host that sends the whole tree fails, naming the bytes
- `#1491.c612e22c`: The app's frame after one op fits the 4 ms update budget at 443 nodes and at 4,096, with views rendered and elements built in the record beside the boundary time. A planted app that rebuilds the panel's native tree on an op fails, naming the node count

## What I read

- Issue #1491's body and issue #4609's body (the timing rule: a run is loaded by the cores it left idle, not by the load).
- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion, Criteria to tests), `docs/parallel-proof.md` 12a.
- The base's sources: `crates/deep-panel-host/src/lib.rs` (the host's `write` command, its op line and its planted hosts), `crates/deep-app/src/panel_check.rs` (`deep-app panel-bench --writes N [--planted rebuilds_native_tree]`), `crates/deep-app/src/panel_panes.rs`, `crates/deep-app/src/panel_tree.rs`, `crates/deep-app/src/signals.rs`, `crates/deep-app/panel-signal.js`, `crates/deep-app/panel-catalog.json`, `vendor/gpui-fast/src/window/frame_counts.rs`, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`), `scripts/wait-ratchet.mjs`, `benchmarks/panel-rules.mjs`.
- Other suites' conventions: `tests/acceptance/358-redraft-2956`, `tests/acceptance/4609`, `tests/acceptance/1492/helpers.ts`, `tests/acceptance/1832/README.md` (the line form of a twin).

## How to run

```
node --test tests/acceptance/1491-redraft-4688/
```

The file builds what it times itself, once, with `cargo build --release --locked -p deep-panel-host -p deep-app --features deep-app/panel-check --message-format=json` (`RUSTC_WRAPPER` empty, as `scripts/benchmark.mjs` builds), and takes both binaries' paths from cargo's own messages, so `CARGO_TARGET_DIR` is honored and a fresh build is reused. A build that fails, or a bench that exits non-zero, is `BLOCKED` (a failure), never a pass. macOS only: the app's check window is GPUI's headless Metal one.

Expected wall time on a reference Mac with the release binaries fresh: about two minutes. A cold release build of deep-app comes on top of that and is capped at 10 minutes.

## Tests

All in `timed.test.mjs`, run in order in one process. `pin-load.mjs` is imported first: it replaces `os.loadavg` with a reading of twice the cores plus one and calls `module.syncBuiltinESMExports()` before `scripts/benchmark.mjs` is loaded, so every load the judge could read is above the cores, while `os.cpus()` (the idle reading) stays real.

| Test | Expected |
|---|---|
| `#1491.019ece70 the update across the process boundary has p99 at most 0.2 ms …` | Five runs after one warm-up run. Each run is one `deep-app panel-bench --runs 1 --updates 200 --writes 1000` on a 443-node panel whose one bound text shows a signal. Each run's value is the p99 of its 1,000 `boundaryNs` (from the app's write to the op line received), in ms. `judgeLimit` against 0.2 ms, with each run's `loads` and `idle`. Before the judge: every write's op line must be exactly the bytes of one `{"op":{"key","prop":"text","value"}}` line for the bound node. The full tree's update (p99 of the same runs' 200 `totalNs`) and both lines' bytes are printed beside, against the issue's 2.10 ms. |
| `#1491.019ece70 a planted host that sends the whole tree … naming the bytes` | The real host behind a wrapper adding `--planted sends_whole_tree`, 40 writes. The one-line check must find writes, each named as `write N sent B bytes across the boundary, where one op … is b bytes (the full tree's line is T bytes)`. |
| `#1491.c612e22c … 4 ms update budget at 443 nodes …` | Five runs after a warm-up, each `panel-bench --writes 1000` on the 443-node panel. Each run's value is the p99 of its 1,000 `frameNs` (the app's `window.draw` after one applied op), in ms. `judgeLimit` against 4 ms. Before the judge: one frame and one boundary time per op, each frame holding `viewsRendered`, `elementsBuilt`, `cpuNs` and `frameNs`, and no frame building as many elements as the panel has nodes. |
| `#1491.c612e22c … at 4,096 nodes …` | The same on a 4,096-node panel, 500 writes a run. |
| `#1491.c612e22c a planted app that rebuilds the panel's native tree …` | `panel-bench --writes 40 --planted rebuilds_native_tree` at 443 and at 4,096 nodes. The frame check must fail, naming `the panel's native tree of 443 nodes` (and `4096 nodes`). |

Verdicts of the timed tests: FAIL fails. PASS passes. INCONCLUSIVE on a fit reference Mac (a model, chip and memory of `references`, on mains, Low Power Mode off, thermal state nominal, a macOS build) with every run's `idle` at 1,000 or more fails at `assert.equal(verdict.status, 'PASS', …)`: the judge read the load. Any other INCONCLUSIVE is a skip whose message starts `INCONCLUSIVE`. Fitness is read from `fingerprint()` and `references`, not by a second `judgeLimit` call, so a judge that reads the load can't turn this machine into an unfit one.

How each run lasts over 100 ms: a run is one whole `panel-bench` process, from its start to its exit: two panel hosts started, 64 warm-up updates plus 1 or 200 timed ones of the whole tree, the first tree laid out, then 1,000 (or 500) writes, each with its op applied and its frame drawn. `idleMark()` is taken before the process starts and `idleSince()` after it ends. The run's value is a p99 over its writes, so the idle reading covers the very writes it is taken over.

## Readings where the issue leaves a choice

- **The boundary time** is `panel-bench`'s `boundaryNs`: from the app sending `write` to it receiving the op line. Each run's statistic is that run's p99 (the ⌈n·99/100⌉-th smallest), and `judgeLimit` judges the five p99s.
- **"Against the full tree's 2.10 ms"** is the comparison, not a limit: the limit is 0.2 ms. The 2.10 ms is printed beside this machine's own full-tree p99 and never asserted, since a comparison of two clock readings outside `judgeLimit` is not allowed.
- **One line.** The host's write sends `{key, prop, value}`. I hold every op line to exactly the bytes of that line for the one bound node (`key` read from the tree the bench reports, the node whose text is the signal's `ready`; `value` the `w<n>` the bench writes). JSON's byte count doesn't depend on key order. So a host that adds the tree, or anything else, to the line is named by its bytes.
- **The frame after one op** is `panel-bench`'s `frameNs`, the app's draw after it applied the op, judged as each run's p99 against 4 ms. `cpuNs`, `viewsRendered` and `elementsBuilt` are required in the record and printed, not judged against a time.
- **Rebuilding the panel's native tree** reads as building at least one element per node of the panel: a frame with `elementsBuilt` at or above the node count rebuilt it, and the finding names the node count. A frame that changes one text builds one cached pane's elements and the panel's top level, far fewer than the nodes.
- **The panels.** 443 nodes: a 40 × 5 grid of fixed-size cells (each a `div` with its text) and a `Refresh` button, as gpui-shell's benchmark tree, with cell 0,0 showing `signal("ready")` passed as a text. 4,096 nodes: 195 rows of 10 fixed-size cells under one `v_flex` (1 + 195 × 21), cell 0,0 bound the same way. Both fit the bench's 1,400 × 900 panel area, so every node is laid out. The signal is made at the module's top level, so it is the host's signal 0, the one `panel-bench` writes.
- **The planted host** is the real `deep-panel-host` started through a two-line `/bin/sh` wrapper that adds `--planted sends_whole_tree`, since `panel-bench` passes the host no flag of its own.

## Twins

Line-form twins (`tests/acceptance/1832/README.md`, "The line form"), named in `twins.json`:

| Twin | Edit | Fails |
|---|---|---|
| `decides-by-load` | `scripts/benchmark.mjs`: `judgeLimit` reads each run's `loads` and calls a run loaded when its load at start or end is at or above `cpus().length`; `idle` is ignored. | Every timed test, at its `assert.equal(verdict.status, 'PASS', …)` on a fit reference Mac: the pinned load reads INCONCLUSIVE with every run's cores idle. Off a reference Mac they skip. |
| `plant-host-sends-op-only` | `crates/deep-panel-host/src/lib.rs`: the `sends_whole_tree` host attaches the tree only when it sends no op, so it sends one op line like the real host. | `#1491.019ece70 a planted host that sends the whole tree …`, at `assert.ok(found.length > 0, …)`. |
| `plant-app-keeps-panes` | `crates/deep-app/src/panel_check.rs`: `rebuilds_native_tree` keeps the panes like the real app. | `#1491.c612e22c a planted app that rebuilds the panel's native tree …`, at `assert.ok(found.length > 0, …)`. |

## What these tests don't cover

- Both criteria are timing criteria whose result counts only on a reference Mac; elsewhere the timed tests skip as INCONCLUSIVE.
- The planted-host and planted-app tests check that the check names them; they don't also time those plants.
