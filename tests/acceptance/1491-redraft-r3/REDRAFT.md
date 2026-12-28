# Blind redraft of #1491's limits test

`tests/acceptance/1491/limits.test.mjs` is redrafted here from #1491's fifth criterion, `#1491.c5d1e5ae` "A panel's
budget and heap limits are unchanged", the design and the base. No implementation of #1491 was read. The suite in
`tests/acceptance/1491/` is not edited; a person approves the swap.

## What was read

- The issue (`ISSUE-1491.md`): its scope and the fifth criterion.
- `tests/acceptance/1491/README.md`: criterion 5's rows, reading 5 and "Known limits"; and `harness.mjs`, imported
  unchanged (`BASE`, `root`, `binaries`, `heapSource`, `writePanel`, `startHost`, `removePanel`, `tag`).
- `docs/canvas-primitives.md`, Panel runtime and panel host: the panel record's line with
  `update_budget: ms ≤ 4*, limits: {interrupt, heap: 256 MiB, stack: 1 MiB, microtasks: 100,000, pending: 1,024}`.
- `crates/deep-panel-host/src/main.rs` (`rquickjs_jit::limit_heap(256 << 20);`) and `src/lib.rs` (`serve`, its
  `invalidate` reply of `{tree}` or `{error}`); `vendor/quickjs-jit-runtime/src/carried.rs` (`limit_heap` sets every
  later runtime's memory limit).
- How budget tasks are stored. At the issue's base `ebd6c3edf` every task sits in `benchmarks/budgets.json`'s `tasks`
  and there is no `benchmarks/tasks/`. At this base `628e1ffef` they are one file each in
  `benchmarks/tasks/NNNN-<id>.json`, which `scripts/budget-tasks.mjs` composes back into one text. The test reads
  both places in each commit (the file's `tasks` and the folder's files), so it compares the same tasks whichever
  way a commit stores them. It doesn't import `budget-tasks.mjs`, so a change there can't move what it compares.
- For shape: `tests/acceptance/1113-redraft-3296/REDRAFT.md` and the lane files of `1491` and `358-redraft-2956`.

## What it covers

| Test | What it checks |
|---|---|
| the design's limits line, the host's limit_heap and the panel- budget tasks are as at the base | the design holds the limits line word for word; `main.rs` calls `limit_heap` once, with `256 << 20`; every task whose id starts `panel-` (`panel-bound-value`, `panel-pop-out`, `panel-module-load`, `panel-rules-500` at both bases) is deep-equal to the issue's base's, and the base has at least one |
| a heap of 512 MiB in the design or in main.rs fails, naming the limit | the planted twin: the same check over the design with `heap: 512 MiB` in place, and over `main.rs` with `limit_heap(512 << 20)` in place, each in memory, must throw, naming the changed limit |
| a signal panel holding 192 MiB draws and takes a write, and one holding 320 MiB is stopped at the 256 MiB heap | at runtime, through `deep-panel-host serve`: `heapSource(192)` draws its tree (its bound text and `held 24`) and answers a `write` to signal 0 with `{written: true}` and one `text` op carrying the new value; `heapSource(320)` draws no tree, and its error names 256 MiB |

Stack, microtask and pending limits are checked as text only, as the suite's "Known limits" says.

## How to run

```sh
node --test --test-concurrency=1 tests/acceptance/1491-redraft-r3/limits.test.mjs
```

`binaries()` builds the release binaries with the 358 record's command first (`cargo` must be on PATH); a failed
build is `BLOCKED`. `lane.json`: alone, as the runtime test runs the release host holding up to 320 MiB.

## Runs

`BASE-FAILURE.txt` is the run at `628e1ffef`: the text test and its twin pass, since the limits are unchanged at the
base; the runtime test fails because the host refuses a panel that imports `signal` ("main.js:1 uses `signal`, which
is not on the panel catalog"). So the criterion fails at the base, as it must with no `signal`.

Before writing the runtime test, the same two panels were run once with `signal` swapped for a plain string, to see
that its assertions are reachable at the base: 192 MiB drew `text "held 24"`, and 320 MiB answered
`The script ran out of memory: its JavaScript heap reached the 256 MiB limit this host set.`

## Not proven

- The runtime half of the twin, a host built with a 512 MiB heap that would draw the 320 MiB panel, was not run: it
  needs a rebuilt host. The text twin covers `main.rs` in memory.
- The runtime test's write half can't pass before `signal` and the `write` command exist, so it is unshown passing.
