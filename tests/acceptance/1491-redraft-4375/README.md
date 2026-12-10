# Blind redraft of #1491 for #4375: one value changes and nothing re-renders, with the panel in the app's process

This folder redrafts `tests/acceptance/1491/` (every file) and `1491-redraft-r1` to `r4` against #4375's runtime. That runtime runs an agent-built panel in the app's own process, with no panel host and no second process. Each criterion keeps its ID and its expected values. Only the surface changes: the host's `serve` and the `--host` wrapper plants become `deep-app panel-check` with no `--host`, plus `panel-bench` with no `--host`. The old suites stay as they are. The implementer doesn't edit this folder; a dispute goes to a blind redraft.

## What was read

- The brief, issue #4375 with its Amendments, #4701, #4702 and #4703, and #4375's suite (`README.md`, `runtime.mjs`, `panels.mjs`, `trust.test.mjs`, `removed.test.mjs`).
- Issue #1491's eight criteria, via `gh`.
- `node scripts/design-section.mjs --issue 4375`.
- Every file in `tests/acceptance/1491/` (README, `harness.mjs`, `host-writes.mjs`, the eight tests, `lane.json`, `fixtures/grid443`) and in `1491-redraft-r1` to `r4`.
- At the base `3a263e36f`:
  - `crates/deep-app/src/panel_check.rs` (`--serve` commands, `Author`, `bench`, `bench_writes`) and `panel_tree.rs` (`to_json`, keys).
  - `crates/deep-app/src/main.rs`, `docs/canvas-primitives.md` (the panel Fields line), `benchmarks/budgets.json`, `benchmarks/tasks/`, `docs/spikes/358/record.json` (`worstP99Ms` 2.103708) and `scripts/lanes-lists.mjs`.
- `crates/deep-panel-runtime` was not read.

## Old test → new test → criterion

| Old | New | Criterion |
|---|---|---|
| `1491/renders.test.mjs` (both tests) | `renders.test.mjs` | `#1491.f56ad62b` |
| `1491/boundary.test.mjs` (both) | `boundary.test.mjs` | `#1491.019ece70` |
| `1491/timed.test.mjs` boundary p99 | `timed.test.mjs` write-to-op p99 | `#1491.019ece70` |
| `1491/applied-ops.test.mjs`, `1491-redraft-r1/applied-ops.test.mjs`, `1491-redraft-r2/applied-ops.test.mjs` | `applied-ops.test.mjs` (r2's form: `includeErrorInReport`, keys checked on every shown tree) | `#1491.d18686e0` |
| `1491/failed-op.test.mjs` (both) | `failed-op.test.mjs` | `#1491.f0a8be1b` |
| `1491/limits.test.mjs`, `1491-redraft-r3/limits.test.mjs`, `1491-redraft-r4/limits.test.mjs` | `limits.test.mjs` | `#1491.c5d1e5ae` |
| `1491/app-frame.test.mjs` (4 tests) | `app-frame.test.mjs` | `#1491.2b20f648` |
| `1491/timed.test.mjs` frame at 443 and 4,096 | `timed.test.mjs` | `#1491.2b20f648` |
| `1491/same-value.test.mjs` (both) | `same-value.test.mjs` | `#1491.c612e22c` |
| `1491/value-read.test.mjs` (both) | `value-read.test.mjs` | `#1491.882a513b` |
| `1491/harness.mjs`, `1491/host-writes.mjs` | `harness.mjs`, `writes.mjs` | n/a |
| `1491/fixtures/grid443/main.js` | `fixtures/grid443/main.js` (copied unchanged; it imports only `@deepbuild/panel`) | n/a |

### `no_counterpart`

- **The heap limit in the host's `main.rs`** (`limit_heap(256 << 20)`, read by `1491/limits.test.mjs` and r3/r4). That file retires with the host, and the runtime that replaces it is the work this job may not read. The intent is judged on the successor at runtime instead: in the app's process, 192 MiB runs and 320 MiB is stopped naming 256 MiB. The design line and the panel- budget tasks are still read as text. No text test of the runtime's source is written, and the owner should know that line's text check has no successor.
- **"Across the process boundary"** (AC2's wording). After #4375 no process boundary is left. The criterion's values are kept on what is left of the trip: the time from the write to its op held by the app (`boundaryNs`), p99 ≤ 0.2 ms, and each op's bytes ×10 ≤ the full tree's `treeBytes`. The crossing itself has no counterpart, so the owner should confirm this reading.

## The surface the implementer provides

All of it is #1491's surface with the panel host taken out: the same commands, replies and plants, now answered in the app's process through `deep-panel-runtime`. Everything not listed here is #4375's README's section 2 (`deep-app panel-check` with no `--host`, its flags, output and `--serve` protocol: `ready` with no `hostPid`).

### `deep-app panel-check --panel <dir> --origin agent_built --window 1512x982 --panel-area 40,40,1400,900 --updates 1 --out <file> --author-page <file> --serve [--planted NAME]`

- A panel directory is just `main.js`. A panel's id, used in the author page's `panel` field, is the `--panel` path as given. That is the base's own fallback when there is no manifest (`panel_check.rs`, `Author::of`).
- `@deepbuild/panel` exports `signal(initial)`. `.value` reads the value. A signal passed as a text (`.child(sig)`) binds that text node. Signals are numbered `0, 1, 2…` in creation order.
- Every node in a `shown` or `invalidate` tree carries `key`, a non-empty string unique in its tree and stable across renders.
- `{"cmd":"write","signal":N,"value":V}` answers `{"written": true, "ops": [{key, prop: "text", value}…]}`, with one op per bound node whose value changed. A write of the value a node already shows answers `ops: []`, enters no render and draws no frame. The op objects have exactly those three fields.
- `{"cmd":"stats"}` answers `{"renders": n, "frames": n}`:
  - `renders` counts every entry into the script's render since the check opened.
  - `frames` counts every frame the app drew of the panel's tree after the first.
- `{"cmd":"op","op":{key,prop,value}}`, `{"cmd":"shown"}` (`{panel, stale, tree}`) and `{"cmd":"invalidate"}` (the rebuild) are as #1491's README has them. So are the author-page lines `{panel, error}` for a refused op and `{panel, node, error}` for a signal read by value inside render.
- Plants, each named by `--planted`. The old host plants move here, since no host is left to wrap:
  - `renders_on_write`: makes the op, then enters render as well.
  - `sends_every_write`: makes an op for a write of the same value.
  - `unbound_read_silent`: a write to a signal read by value makes nothing, keeps the old text, and tells the author nothing.
  - `drops_op` and `drops_stale_mark`: as at the base.
- The 192 MiB and 320 MiB panels in `limits.test.mjs` run through this same check. An update the heap stops answers `invalidate` with `{error: text}`, and the text names `256 MiB`.

### `deep-app panel-bench --origin agent_built --panel <dir> --runs 1 --updates 1 --writes N --out <file> [--planted NAME]`

- With no `--host`, the panel runs in the app's process.
- `--writes N` and its report fields are #1491's:
  - `nodes`;
  - `treeBytes`, the bytes of the full `panel.tree@1` encoding;
  - `writes.opBytes[N]`, the bytes of each op's encoding;
  - `writes.boundaryNs[N]`, from the write to its op held by the app;
  - `writes.frames[N]` `{viewsRendered, elementsBuilt, cpuNs, frameNs}`.
- Plants: `rebuilds_native_tree` (the base's) and `sends_whole_tree`. `sends_whole_tree` answers each write with the whole tree, counted in `opBytes`.

## How to run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci
sh scripts/lease node --test --test-concurrency=1 tests/acceptance/1491-redraft-4375/*.test.mjs
```

- `harness.mjs` builds `cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check`. A failed build is `BLOCKED`.
- `DEEP_1491_SEED=<n>` replays the property test's seed.
- `timed.test.mjs` is judged by `judgeLimit`. Off a reference Mac it skips as `INCONCLUSIVE … this is not a pass`.
- Every check also asserts that no second process runs the panel (`hostPid` null, no child process).

## Registration

The implementer adds these lines to `scripts/lanes-lists.mjs`:

```js
Object.assign(redrafted, Object.fromEntries([
  ...['renders', 'boundary', 'timed', 'applied-ops', 'failed-op', 'limits', 'app-frame', 'same-value', 'value-read'].map((name) => `tests/acceptance/1491/${name}.test.mjs`),
  'tests/acceptance/1491/harness.mjs', 'tests/acceptance/1491/host-writes.mjs',
  'tests/acceptance/1491-redraft-r1/applied-ops.test.mjs', 'tests/acceptance/1491-redraft-r2/applied-ops.test.mjs',
  'tests/acceptance/1491-redraft-r3/limits.test.mjs', 'tests/acceptance/1491-redraft-r4/limits.test.mjs',
].map((path) => [path, 'tests/acceptance/1491-redraft-4375/'])));
byHand.push(...Object.keys(redrafted).filter((path) => /^tests\/acceptance\/1491(-redraft-r[1-4])?\/[^/]+\.test\.mjs$/.test(path) && !byHand.includes(path)));
```

This folder's own `lane.json` makes it run alone, with `timed.test.mjs` timed.

## Base run

`BASE-FAILURE.txt`. Nineteen tests fail as `BLOCKED`, because the base has no `deep-panel-runtime` package. `applied-ops.test.mjs` doesn't load, because `fast-check` isn't installed in this worktree. The two text tests of `limits.test.mjs` pass, and they should at the base: the limits there are unchanged. The lease gave no grant in 15 minutes, so the run was bare. Its only cargo step stops at package resolution.

## What a reviewer may revisit

- The two `no_counterpart` readings above: AC2's "across the process boundary", and the retired `main.rs` heap line.
- **Ops in the `write` reply.** In the old suite, ops were separate stdout lines before the reply. Here they ride in the reply, since there is no stream left between processes. `sends_whole_tree` is judged on `panel-bench`'s `opBytes`.
- **The panel id is its directory.** Panels here have no manifest, and #4375's suite writes only `main.js`.
- **`stats.frames` replaces the frame lines** for AC7's "draws 0 frames". The test reads the change in `frames` across each same-value write.
