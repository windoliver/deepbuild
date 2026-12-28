# Acceptance tests for #1491: one value changes and nothing re-renders

Written blind from issue #1491, the design and the base commit `ebd6c3ed`. No implementation of #1491 existed and none
was read. The implementer doesn't edit these files; a dispute goes to a blind redraft of this job.

## What was read

- The issue: its scope, its eight criteria and what's not in scope.
- `docs/canvas-primitives.md`, Panel runtime and panel host: `update_budget: ms ≤ 4`, the limits (heap 256 MiB, stack
  1 MiB, microtasks 100,000, pending 1,024) and the 2.10 ms cost of the 443-node tree from #358.
- `AGENTS.md`, `GLOSSARY.md` and `docs/technical-design.md`: universal rules as property tests with recorded seeds; the
  reference Mac.
- At the base: `crates/deep-panel-host` (`serve`, its commands and lines, `--planted redraw_every_render`, the 256 MiB
  `limit_heap` in `main.rs`); `crates/deep-app/src/{panel_check.rs,hosted.rs,panel_tree.rs,panel_module.rs,lib.rs}`
  (`panel-check --serve`, `--author-page`, `--planted blanks_on_error|drops_stale_mark`, `panel-bench`);
  `docs/spikes/358/record.json` (the build and bench commands, `worstP99Ms` 2.103708); `scripts/benchmark.mjs`
  (`references`, `fingerprint`, `judgeLimit`); `benchmarks/budgets.json`.
- For style: suites 358, 358-redraft-2956, 358/stale, 1425, 1492 and 2117.
- gpui-kit's 443-node benchmark (`crates/shell/src/tests/benchmark.rs`, 40 rows of 5 cells and a Refresh button).

## How to run

```sh
node --test --test-concurrency=1 tests/acceptance/1491/*.test.mjs
```

Every file builds the release binaries first with the record's command,
`cargo build --release --locked -p deep-panel-host -p deep-app --features deep-app/panel-check`. A failed build is
`BLOCKED`. `DEEP_1491_SEED=<n>` replays the property test's seed, which every run prints. `timed.test.mjs` is judged
by `judgeLimit`. Off a reference Mac, or with the thermal state not nominal, or with the load above the core count, it
skips as `INCONCLUSIVE`, which is not a pass.

## The surface under test

The issue names `signal`, the `{key, prop, value}` line and the frame's views rendered and elements built. Everything
else below is this suite's choice, the smallest the criteria allow. An implementation provides it as written. It adds
to the base; nothing the base has changes.

### `@deepbuild/panel`

- `signal(initial)`, a new name in `crates/deep-app/panel-catalog.json`, importable by a panel. It returns an object
  with `.value`, which reads the current value. A signal passed as a text (`.child(sig)`) binds that text node.
- Signals are numbered `0, 1, 2…` in the order the panel creates them. The `write` commands below name a signal by
  that number.
- A signal read by `.value` inside render leaves its node unbound. The author is told once, naming the node's key,
  and a write to that signal re-renders the panel.

### Every node carries a key

- Each node in a tree the app shows (`panel-check`'s `shown` reply) has `key`, a non-empty string that's unique in its
  tree. Keys are stable across renders for the same node.

### The panel host, `deep-panel-host serve --panel DIR [--planted NAME]`

- New command `{"cmd":"write","signal":N,"value":V}`. It writes signal `N` in the panel and answers
  `{"written": true}`. Before that reply, it writes one line `{"op":{"key":K,"prop":"text","value":V}}` for each bound
  node whose value changed. The op object has exactly those three fields. A write of the value a node already shows
  sends no line at all before the reply, op or frame. The script's render isn't entered.
- `stats` keeps its shape. `renders` stays every script render (a write that binds no node is the only write that
  may add one). `frames` doesn't move on a write.
- New plants, each refused by name at the base:
  - `renders_on_write`: sends the op, then enters the script's render as well;
  - `sends_whole_tree`: answers a write with the whole tree instead of an op line;
  - `sends_every_write`: sends an op line on a write of the same value;
  - `unbound_read_silent`: sends nothing for a write to a signal read by value, keeps the old text and doesn't tell
    the author.

### The app, `deep-app panel-check --serve` (the `panel-check` build)

- New command `{"cmd":"write","signal":N,"value":V}`. It sends the host's `write`, applies each op line it gets to the
  last good tree, checks that one node against its schema, and answers `{"written": true}`. A rebuild is the existing
  `invalidate`.
- New command `{"cmd":"op","op":{"key","prop","value"}}`. It applies one op as if the host had sent it, and answers
  `{"applied": true}` or `{"applied": false, "error": text}`. An op that fails its node's check (a `text` whose value
  isn't a string) or names a missing key is refused. The last good tree stays up, marked stale, and the error goes to
  `--author-page` once.
- `shown` keeps its shape (`{panel, stale, tree}`) and each node gains `key`.
- An unbound read reaches `--author-page` as one line `{"panel": id, "node": key, "error": text}`.
- New plant `drops_op`, beside `blanks_on_error` and `drops_stale_mark`: applies no op it is sent, so the shown tree
  keeps the value it had. `drops_stale_mark` also applies to a refused op.

### The app's bench, `deep-app panel-bench … --writes N [--planted NAME]`

- With `--writes N`, after the base's runs, it writes signal 0 `N` times with distinct values, applying each op to the
  last good tree and drawing one frame in the app's window. The report gains:
  - `nodes`: the panel's node count;
  - `treeBytes`: the bytes of one full tree line from the host;
  - `writes.opBytes`: N numbers, the bytes of each op line that crossed the process boundary;
  - `writes.boundaryNs`: N numbers, from sending a write to the op line arriving;
  - `writes.frames`: N objects `{viewsRendered, elementsBuilt, cpuNs, frameNs}` for the app's frame after each op.
- New plant `rebuilds_native_tree`: on each op, rebuilds the panel's whole native element tree.

A host plant is reached through a `--host` wrapper script that adds `--planted NAME` to `deep-panel-host`. So
`panel-check` and `panel-bench` need no new flag for host plants.

## Plants

| Plant | Where | Criterion | The test that must fail on it | What it fails naming |
|---|---|---|---|---|
| `renders_on_write` | `deep-panel-host serve --planted` | 1 | `renders.test.mjs` | the render count |
| `sends_whole_tree` | `deep-panel-host serve --planted` | 2 | `boundary.test.mjs` | the bytes, against the full tree's |
| `drops_op` | `deep-app panel-check --planted` | 3 | `applied-ops.test.mjs` | the first key that differs |
| `drops_stale_mark` (exists) | `deep-app panel-check --planted` | 4 | `failed-op.test.mjs` | `stale false` |
| a heap of 512 MiB, in place | the design text or `main.rs`, in memory | 5 | `limits.test.mjs` | the limit no longer held |
| `rebuilds_native_tree` | `deep-app panel-bench --planted` | 6 | `app-frame.test.mjs`, at 443 and 4,096 | the node count |
| `sends_every_write` | `deep-panel-host serve --planted` | 7 | `same-value.test.mjs` | the key |
| `unbound_read_silent` | `deep-panel-host serve --planted` | 8 | `value-read.test.mjs` | the node's key |

## Criteria and tests

| AC | ID | Tests |
|---|---|---|
| 1 | `#1491.f56ad62b` | `renders.test.mjs`: 1,000 writes, one op line each, renders 0; and its plant |
| 2 | `#1491.019ece70` | `boundary.test.mjs`: op bytes against tree bytes, and its plant; `timed.test.mjs`: p99 ≤ 0.2 ms |
| 3 | `#1491.d18686e0` | `applied-ops.test.mjs`: 200 fast-check sequences of writes and rebuilds, seed printed; and its plant |
| 4 | `#1491.f0a8be1b` | `failed-op.test.mjs`: a bad value and a missing key, each stale and told once; and its plant |
| 5 | `#1491.c5d1e5ae` | `limits.test.mjs`: the design, host and budget tasks as at the base; 192 MiB runs, 320 MiB stopped |
| 6 | `#1491.2b20f648` | `app-frame.test.mjs`: the frame record at 443 and 4,096, and its plant; `timed.test.mjs`: ≤ 4 ms at both |
| 7 | `#1491.c612e22c` | `same-value.test.mjs`: 0 lines, 0 frames, 0 renders for a same-value write; and its plant |
| 8 | `#1491.882a513b` | `value-read.test.mjs`: told once naming the node, the new value shown; and its plant |

## Fixtures

- `fixtures/grid443/` is the 443-node benchmark port. It imports only `@deepbuild/panel` (`View, div, v_flex, h_flex,
  Button, signal`) and binds one text, cell `0:0`, to a `signal`. Tests swap the initial value for one drawn per run.
- The 4,096-node panel is the same source at 1,949 cells in rows of 10 (3 + 195 + 2 × 1,949 = 4,096), from
  `boundGridSource` in `harness.mjs`.
- Both counts were checked at the base, with `signal` swapped for plain strings: the host's tree has 443 and 4,096
  lines.

## Readings where the issue leaves a choice

1. **"Enter the script's render 0 times"** is the host's `stats.renders`, counted across the 1,000 writes after the
   first draw.
2. **"The update across the process boundary"** is one write: from the app sending it to the op line arriving. Its p99
   is over 1,000 writes per run, five runs, judged by `judgeLimit` against 0.2 ms. The bytes test (op lines at most a
   tenth of the tree's bytes) is what makes the whole-tree plant fail on any machine.
3. **"Byte-equal to a full render's"**: the `shown` tree after the ops, with layout bounds removed, serialized as JSON,
   against `shown` after an `invalidate`. Keys are part of the bytes, so keys must be stable across renders. Each case
   is at most 10 steps over 6 bound texts and short values, so repeats and same-value writes come up.
4. **"Fails its node's check"**: a `text` op whose value isn't a string. **"Reaches the author once"**: exactly one new
   line on `--author-page` per failed op. **"Stale"**: `shown.stale` true on two draws running.
5. **"Budget and heap limits unchanged"**: the design's limits line word for word, `limit_heap(256 << 20)` in the
   host, and every `panel-` task in `benchmarks/budgets.json` equal to the base's. It also holds at runtime: a panel
   using a signal and holding 192 MiB takes a write, and one holding 320 MiB is stopped at the 256 MiB limit.
6. **"The app's frame after one op fits 4 ms"**: per write, `boundaryNs + frameNs`, p99 over 200 writes per run, five
   runs, judged by `judgeLimit`. **"Rebuilds the native tree"**: `elementsBuilt` at least half the panel's nodes in a
   frame after one op.
7. **"Draws 0 frames"**: `stats.frames` unchanged, plus no line at all from the host before the write's reply.
8. **"Naming the node"**: the author's line has `node` equal to the key of the text that read the signal. **"Still
   shows the new value"**: after each of three writes, that node's text is the new value.

## Known limits

- Criteria 2 and 6's timings are judged only on a reference Mac on mains, Low Power Mode off, thermal nominal and load
  under the core count. Elsewhere they skip as `INCONCLUSIVE` and are not proven.
- `cpuNs` and `viewsRendered` are recorded and checked as present. Only `elementsBuilt` gates the plant, and only the
  sum of boundary and frame time gates the budget.
- Stack, microtask and pending limits are checked as text in the design. Only the heap limit is exercised at runtime.
