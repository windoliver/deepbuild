# Blind redraft of #1491's limits test (AC5, `#1491.c5d1e5ae`)

`tests/acceptance/1491/limits.test.mjs` was taken out of this worktree, and this folder drafts it again, blind. It
works from issue #1491's criterion 5, "A panel's budget and heap limits are unchanged", from that suite's README (its
row for criterion 5, its fifth reading, its plant row and its Known limits) and from the issue's base
`ebd6c3edf7369aa18b9ef4215ec4387420135ec3`. No implementation of #1491 was read. Nothing in `tests/acceptance/1491/` is
edited. A person approves the swap.

Run with:

```
node --test --test-concurrency=1 tests/acceptance/1491-redraft-r4/limits.test.mjs
```

It imports `tests/acceptance/1491/harness.mjs` unchanged (`BASE`, `root`, `binaries`, `heapSource`, `writePanel`,
`removePanel`, `startHost`, `tag`). `binaries()` builds the release binaries with `docs/spikes/358/record.json`'s
command. A failed build is `BLOCKED`. With cargo off PATH, put the toolchain on PATH first, and build heavy through
`sh scripts/lease`.

## What was read

- `ISSUE-1491.md`, `AGENTS.md`'s Proof rules, `tests/acceptance/1491/README.md`, `harness.mjs`, `host-writes.mjs`,
  `lane.json` and its `BASE-FAILURE.txt`. `tests/acceptance/1113-redraft-3296/` was the model for this file.
- `docs/canvas-primitives.md`, Panel runtime and panel host: its Fields line holds
  `update_budget: ms ≤ 4*, limits: {interrupt, heap: 256 MiB, stack: 1 MiB, microtasks: 100,000, pending: 1,024}`. It is
  the same line at `ebd6c3ed` and at this base.
- `crates/deep-panel-host/src/main.rs` (`rquickjs_jit::limit_heap(256 << 20);`, the only `limit_heap` in `crates/`),
  `src/lib.rs` (`serve` and its `invalidate` reply, which is `{error}` when the script fails), and
  `vendor/quickjs-jit-runtime/src/carried.rs` (`limit_heap` sets the runtime's memory limit).
- How budget tasks are stored. At `ebd6c3ed`, they are an inline `tasks` array in `benchmarks/budgets.json` (214 tasks).
  At this base, `budgets.json` has no `tasks` key. Each task is its own file, `benchmarks/tasks/NNNN-<id>.json`, and
  `scripts/budget-tasks.mjs` (`budgetsText`, `budgetsTextAt`) puts them back together. Both commits hold the same four
  `panel-` tasks: `panel-bound-value`, `panel-pop-out`, `panel-module-load` and `panel-rules-500`. They are equal
  field for field.

## What it covers

| Test | What it checks |
|---|---|
| the design's panel limits, the host's 256 MiB heap and the panel- budget tasks are as at the base | The Fields line in Panel runtime and panel host holds the limits text word for word and `update_budget: ms ≤ 4*,`. `main.rs` holds exactly one `limit_heap` call, and it is `rquickjs_jit::limit_heap(256 << 20);`. The `panel-` tasks at the base and in the tree have the same ids, and each is deep-equal to the base's. |
| the planted twin: a heap of 512 MiB in the design or in main.rs, or a changed panel- budget task | Each change is made in memory to what the first test reads, and each must make the first test's check throw. The design's `heap: 256 MiB` becomes `heap: 512 MiB`, and the error must name `heap: 512 MiB`. `main.rs`'s `256 << 20` becomes `512 << 20`, and the error must name `limit_heap(512 << 20)`. A `panel-` task gets a `peakBytes` limit, and the error must name the task. |
| a panel using a signal and holding 192 MiB draws and takes a write under the 256 MiB heap, and one holding 320 MiB is stopped by it | This runs the release `deep-panel-host serve` with `heapSource` from harness.mjs, a panel that imports `signal` and holds N MiB of strings in render. At 192 MiB, `invalidate` must answer a tree that shows the signal's value and `held 24`, and `{"cmd":"write","signal":0,…}` must answer `{written: true}`. At 320 MiB, `invalidate` must draw no tree, and its error must name `256 MiB`. |

Each task is read the way its commit stores it. At the base, the reader takes `git show BASE:benchmarks/budgets.json`
and `git ls-tree BASE benchmarks/tasks/`. In the tree, it reads `budgets.json` and `benchmarks/tasks/*.json`. Inline
tasks and task files both count, so it doesn't matter which layout either commit uses. The reader follows the file
name rule of `scripts/budget-tasks.mjs` but doesn't import it, so a change to that module's way of assembling tasks
can't hide a changed task.

## Readings

- "Budget unchanged" means the design's `update_budget: ms ≤ 4*` and the `panel-` budget tasks. "Heap limits
  unchanged" means the design's limits line and the host's `limit_heap`. The four limits besides heap (interrupt,
  stack, microtasks and pending) are checked only as text, as the README's Known limits says.
- At runtime, "stopped" is read through the host's own wording: no tree, and an error naming `256 MiB`. At this base, a
  panel without `signal` that holds 320 MiB gets "The script ran out of memory: its JavaScript heap reached the 256 MiB
  limit this host set." I checked that once with a throwaway probe, which was deleted and isn't part of the suite. The
  same probe at 192 MiB drew `held 24`.

## Run

These are the results at this worktree's HEAD `41a7b2827` (origin/main, which descends from `628e1ffef`). Nothing on
the paths this file reads changed between the two commits except one task file that isn't a `panel-` task. The full
output is in `BASE-FAILURE.txt`.

| Test | Result | Why |
|---|---|---|
| limits as at the base | pass | Nothing at this base changed them. |
| planted twin | pass | All three plants fail the check, each with its expected message. |
| 192 MiB runs, 320 MiB stopped | fail | The 192 MiB panel never loads: `main.js:1 uses \`signal\`, which is not on the panel catalog`. |

So criterion 5 fails at this base, as it should: `signal` isn't on the catalog yet. With #1491 in place, the first two
tests still pass as long as the limits stay as they are.

## What isn't proven

- The runtime test hasn't been shown passing on a right program. No implementation of `signal` exists here. The
  320 MiB half's message is known only from the probe without `signal`.
- The twin plants only text (in memory). There's no planted host binary built with a 512 MiB heap, so nothing shows
  the runtime half failing on a host that holds more than 256 MiB.
