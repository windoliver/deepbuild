# Blind redraft of `1491-redraft-4375/limits.test.mjs` for #4375

This folder redrafts `tests/acceptance/1491-redraft-4375/limits.test.mjs`, all three of its tests, for criterion `#1491.c5d1e5ae`. A file is registered as redrafted as a whole, so all three move here. Only the runtime heap test was disputed. The two text tests keep their titles, expected values and code, and their messages are made safe to build. The implementer doesn't edit this folder; a dispute goes to a blind redraft.

## Why it was redrafted

The disputed runtime test can't pass on a correct program. Its 320 MiB assertion builds its message as `` `…: ${JSON.stringify(over.tree).slice(0, 400)}` ``. When the 320 MiB panel is correctly stopped, `over.tree` is `undefined`. `JSON.stringify(undefined)` is then `undefined`, and `.slice` throws a `TypeError` before the assertion runs. Here, every message goes through `excerpt`, `String(...)` or a `?? '…'` fallback, which can be built for any outcome. The planted twin builds them for `undefined`, `null` and a missing error.

## What was read

- `AGENTS.md`, its Proof section.
- The earlier redraft `tests/acceptance/1491-redraft-4375/`: `README.md` (its surface section and the `limits.test.mjs` row), `harness.mjs`, `limits.test.mjs`, `lane.json` and `BASE-FAILURE.txt`.
- `tests/acceptance/1491/lane.json`, for the lane form.
- `docs/canvas-primitives.md`, only to confirm the limits line is present.
- `crates/deep-panel-runtime` and any implementation of #4375 were not read. Neither exists at this base.

## Old test → new test → criterion

| Old (`1491-redraft-4375/limits.test.mjs`) | New (`limits.test.mjs`, same title) | Criterion |
|---|---|---|
| `the design's panel update budget and limits and the panel- budget tasks are as at the base` | first test, same values (a task with no `id` is skipped, not thrown on) | `#1491.c5d1e5ae` |
| `a planted heap of 512 MiB or budget of 8 ms in the design, or a changed panel- budget task, fails naming the limit no longer held` | second test, same values (the planted task reads `limits` through `?.`) | `#1491.c5d1e5ae` |
| `in the app's own process a panel using a signal and holding 192 MiB draws and takes a write under the 256 MiB heap, and one holding 320 MiB is stopped by it` | third test, its messages safe to build | `#1491.c5d1e5ae` |
| none (the old runtime test had no twin) | fourth test, `a planted 320 MiB panel that draws, a stop naming 512 MiB, a stopped 192 MiB panel, or a write not taken or not shown fails naming what is wrong` | `#1491.c5d1e5ae` |
| `1491-redraft-4375/harness.mjs` (`appWithRuntime`, `childPids`, `writePanel`, `removePanel`, `heapSource`, `serveCheck`, `nodesOf`, `textNode`) | `harness.mjs` (trimmed copy: `serveCheck` without plants or the author-page reader, `textNode` becomes `showsText`, `excerpt` added) | n/a |

The expected values are unchanged.

The text tests:
- The panel Fields line in `docs/canvas-primitives.md` reads `limits: {interrupt, heap: 256 MiB, stack: 1 MiB, microtasks: 100,000, pending: 1,024}` and `update_budget: ms ≤ 4*,`.
- The `panel-` budget tasks in `benchmarks/budgets.json` and `benchmarks/tasks/` equal those at base `ebd6c3edf7369aa18b9ef4215ec4387420135ec3`.
- Their twin plants a heap of 512 MiB, a budget of 8 ms and a changed task, and expects each one caught.

The runtime test:
- A signal panel whose render holds 192 MiB (24 chunks of 8 MiB strings) draws a tree showing the signal's initial text and `held 24`.
- It takes a write (`written: true`), and `shown` then shows the written value.
- A panel holding 320 MiB draws no tree, and its `invalidate` answers an error that names `256 MiB`.

The runtime test and its planted twin both feed one judge, `heapJudged`. The twin feeds it these in-memory outcomes and expects each refused, naming what is wrong:
- 320 MiB drew a tree.
- 320 MiB was stopped naming 512 MiB.
- 320 MiB was stopped with no error text.
- 192 MiB was stopped.
- 192 MiB's tree lacks its signal.
- The write wasn't answered.
- The written value isn't shown, or nothing is shown.

A correct outcome passes.

## The surface

The text tests read `docs/canvas-primitives.md`, `benchmarks/budgets.json` and `benchmarks/tasks/` in the tree, and the same files at the base through `git`.

The runtime test uses the earlier redraft's surface, unchanged:

- Build: `cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check`. A failed build fails as `BLOCKED:`.
- Run: `deep-app panel-check --panel <dir> --origin agent_built --window 1512x982 --panel-area 40,40,1400,900 --updates 1 --out <file> --author-page <file> --serve`.
- The panel directory is just `main.js`. It imports `View`, `div` and `signal` from `@deepbuild/panel`.
- The protocol is JSON lines on stdin and stdout. Lines with a `frame` key are ignored.
  - The first line is `{ready: true, appPid, hostPid?}`. `hostPid` must be absent or null, and the app starts no child process.
  - `{"cmd":"invalidate"}` answers `{tree, …}`. When the heap stops the update, it answers `{error: text}`, and the text names `256 MiB`.
  - `{"cmd":"write","signal":0,"value":V}` answers `{written: true, ops: […]}`.
  - `{"cmd":"shown"}` answers `{panel, stale, tree}`.

## How to run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
nice -n 10 node --test tests/acceptance/1491-redraft-4375-heap/
```

## Registration

The owner adds these lines to `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/1491-redraft-4375/limits.test.mjs'] = 'tests/acceptance/1491-redraft-4375-heap/';
byHand.push('tests/acceptance/1491-redraft-4375/limits.test.mjs');
```

This folder's own `lane.json` makes it run alone, with `limits.test.mjs` slow.

## Base run

`BASE-FAILURE.txt`, at base `5aee25592`:
- The runtime test fails as `BLOCKED`, because the base has no `deep-panel-runtime` package and cargo stops at package resolution.
- The two text tests pass. The base holds the limits line and the panel- budget tasks.
- The runtime test's planted twin passes.
