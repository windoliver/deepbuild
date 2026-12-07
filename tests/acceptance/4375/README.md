# Acceptance tests for #4375: a panel runtime with no JIT, no gpui-shell and no second process

Written blind, by a job that never saw an implementation. It read issue #4375 (its scope, its four criteria and its `### Amendments`, which win over the original wording), its spike comment, the design sections `node scripts/design-section.mjs --issue 4375` prints (the Panel section, the Decided row "Where agent-built panels run", "A panel's module"), and the base `5aee25592` (origin/main). At the base it read `Cargo.lock`, `vendor/`, `.cargo/config.toml`, `crates/deep-app/src/{panel_check,panel_module,main}.rs`, `crates/deep-app/panel-catalog.json`, `crates/deep-panel-host/`, `scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`), and the suites `tests/acceptance/358/`, `358-redraft-2956/` and `4371/` for their form. gpui-shell's 443-node panel is ported from its `crates/shell/src/tests/benchmark.rs` `TEMPLATE` at the commit `Cargo.lock` pins (`e97fe438`, Apache-2.0), with its imports moved to `@deepbuild/panel`. Per AGENTS.md the implementer doesn't edit these files; a dispute goes to a blind redraft.

## How to run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
scripts/lease node --test --test-concurrency=1 tests/acceptance/4375/
```

- `removed.test.mjs` reads `Cargo.lock`, `vendor/` and git only. No build.
- `bench.test.mjs` and `rows.test.mjs` build `cargo build --release --locked -p deep-panel-runtime` and run its binary.
- `trust.test.mjs` builds `cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check` and runs the app's `panel-check`.
- A build that fails, a missing executable, or a non-macOS machine for the signing step all fail as `BLOCKED: …`.
- The timed tests are a single reading, taken without waiting for a quiet machine (AGENTS.md, Delivery). An undecided reading ends as a skip that says `INCONCLUSIVE: … this is not a pass`. It leaves the box unticked.

## The surface the implementer provides

The issue's planned path is `crates/deep-panel-runtime/`. The base has no runtime, so these names are this job's choice. Each is the smallest one that lets its criterion be read.

### 1. The binary `deep-panel-runtime`, from the crate `deep-panel-runtime`

It runs a panel directory (`main.js`, as `crates/deep-app/panels/*/` are) in the new runtime: the issue's wasm2c-translated QuickJS guest, ahead of time, with no JIT. It writes JSON to `--out` and exits 0, or exits non-zero with the reason on stderr.

**`deep-panel-runtime bench --panel <dir> --panels <k> --warmup <w> --updates <u> --out <file>`**

- It loads `k` instances of the panel into this one process.
- It renders each instance `w` times untimed.
- Then it times `u` updates of the first instance. Each update runs from an invalidation to the typed `panel.tree@1` tree, decoded and held by the host.
- It writes `{updateNs: [u numbers > 0], nodes, treeBytes, tree}`:
  - `nodes` is the tree's node count.
  - `treeBytes` is the size of the `panel.tree@1` encoding.
  - `tree` is the last update's tree as `{kind, text?, children}`. A string child is a node of its own, as #358 counts it.
- The tests read peak RSS with `/usr/bin/time -l` around this command, at `--panels 1` and at `--panels 9`.

**`deep-panel-runtime scroll --panel <dir> --data <rows.json> --frames <n> --step <points> --out <file>`**

- `rows.json` is `{columns: {<name>: [values]}}`. It holds 10,000 rows, given to the panel as data columns (the issue's `column.source@1` binding).
- The panel's `List` or `DataTable` is mounted from one render of the panel.
- Then the view is scrolled `n` frames, each `step` points further, clamped to the end. Every frame lays out and builds the visible rows natively.
- It writes `{rowCount, frames: [{firstRow, rows: [{index, cells: [values in column order]}], scriptCalls, frameNs}]}`:
  - `scriptCalls` counts entries into the panel's script during that frame.
  - `frameNs` is that frame's time, from the scroll to its rows built.
- The panels use these calls, which the issue's catalog additions name:
  - `List.new(id).rows(column).row_height(h).h(view)`
  - `DataTable.new(id).columns([columns]).row_height(h).h(view)`
- A `List` given `.render_row(callback)` must be refused naming `render_row`, or must count every call in `scriptCalls`.

### 2. `deep-app panel-check` running the panel in process, through `deep-panel-runtime`

These are #358's flags and output, minus `--host`: `panel-check --panel <dir> --origin agent_built --window 1512x982 --scale 2 --panel-area x,y,w,h --updates <n> --out <file> [--serve]`.

- With no `--host`, it runs the panel in the new runtime, inside the app's process.
- It exits 0 on `pass` and 1 on `fail`. Its output is `{result, trees, violations: [{kind, update, bounds}]}`, as #358 has it. A node is `{kind, text?, bounds, children}` in window points.
- The `--serve` protocol is #358's:
  - `{ready, appPid, hostPid}`, with `hostPid` null or absent, since no other process runs the panel.
  - `ping` → `{pong: seq}`
  - `invalidate` → `{tree}`, or `{error: "fuel"}` when the update ran out of fuel
  - `press` → `{serial}`
  - `blur` → `{}`
  - `focus_owner` → `{owner}`
  - `focus_log` → `{moves: [{serial, result}]}`
- A `ping` must be answered while an update runs.

## Criteria, tests and planted twins

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, computed with `tests/acceptance/48/README.md`'s command.

| ID | Criterion | Tests | Planted twin it must reject |
|---|---|---|---|
| `#4375.3f5a0861` | The retired crates and vendor folders are absent from `Cargo.lock` and `vendor/` (amended: named crates absent, no ≥ 500 count) | `removed.test.mjs`: `Cargo.lock holds no gpui-shell, gpui-component, quickjs-jit-*, rquickjs, llrt_* or cranelift-codegen@0.116.1`; `vendor/ holds no quickjs-jit-runtime, quickjs-jit-stdlib or other retired crate` | `planted: the base commit's Cargo.lock and vendor/ are found holding the retired crates`: the readers must find the base's crates, and must leave sandbox@1's `cranelift-codegen@0.136.5` alone |
| `#4375.520d20a5` | 443-node update at or under today's 1.93 ms p95 (`Mac17,10` at `5aee25592`), ≤ 4 MB peak RSS per panel, zero JIT pages mapped | `bench.test.mjs`: `the runtime, signed with the hardened runtime and no JIT entitlement, updates the 443-node panel to a typed tree at or under 1.93 ms p95 on Mac17,10` (five runs, 64 warm-up, 200 timed, judged by `judgeLimit`; the tree holds 443 nodes and every cell's text); `each 443-node panel adds at most 4 MB of peak RSS, nine panels against one in the same process` | `planted: a panel ten times the grid reads at least four times the 443-node p95` (a hard-coded time). `planted: a panel that holds 6 MB of numbers is refused or reads over 4 MB a panel` (a reading that misses the panel's memory). `planted: under the same signing a program that maps a JIT page is refused` (shows that a run under that signing maps no JIT page) |
| `#4375.0a4d3ceb` | Conformance suites pass unchanged; a planted infinite loop, out-of-bounds node or serial-less focus move is trapped or refused without stalling the UI thread | `trust.test.mjs`: `a panel that loops forever is trapped by fuel while the app answers a ping within 250 ms`; `a panel that places a node left of its area is refused as outside_panel`; `a panel moves focus only on a fresh press serial: a timer's move and a spent serial's move are refused`. Each also asserts that no second process runs the panel | `planted: a panel that loops 100,000 times is not trapped and sends its computed text` (a runtime that traps everything). `planted: the same panel placed inside its area passes with its computed text` (a check that fails everything). The focus test's fresh-press move must succeed, so a runtime that refuses every move fails it |
| `#4375.f4e907c1` | A 10,000-row data-driven `List` / `DataTable` scrolls at 120 Hz with 0 script invocations per scroll frame | `rows.test.mjs`: `a 10,000-row List bound to data scrolls 240 frames each within 8.33 ms, showing the data's rows, with 0 script calls a frame`; the same for `DataTable` with two columns. Each frame's rows must be the data's, at the scrolled offset, and only the visible rows plus up to two more | `planted: a List drawing each row through a render_row callback is refused, or its scroll frames count script calls` |

The existing suites that criterion 3 names (`panel@1`, `needs-you@1`, `#337`, `#358`, `#1425`, `#1454`, `#1470`) run as they stand. This suite doesn't copy them. Per the amendments, the ones that compile against `gpui_shell` are carried by blind redrafts.

## Assumptions a redraft may revisit

- **Criterion 2's machine.** Today's 1.93 ms was read on `Mac17,10`, so a reading on any other Mac is `INCONCLUSIVE`. On `Mac17,10` the test still needs mains power, the thermal state nominal and a load under the core count (`judgeLimit`).
- **The update is timed inside `deep-panel-runtime bench`, not through `deep-app panel-bench`.** The amendments put the runtime in the app's process, so no process boundary is left to cross.
- **Per-panel RSS is the slope from one panel to nine** in one process. The issue says "per panel" and compares against a ~40 MB process. Since the runtime is in process, the base cost of the process isn't a panel's cost.
- **Zero JIT pages is shown by signing.** The bench runs ad-hoc signed with the hardened runtime and none of `allow-jit`, `allow-unsigned-executable-memory` or `disable-executable-page-protection`, under which macOS refuses a `MAP_JIT` page. The planted C program shows that refusal on this machine. A run that completes therefore mapped none.
- **"Without stalling the UI thread"** reads as a `ping` answered within 250 ms while the looping update runs. The fuel trap's reply is `{error: "fuel"}`.
- **120 Hz** reads as every one of 240 scroll frames built within 8.33 ms in the runtime's own layout. It is not a presented frame on a display.
