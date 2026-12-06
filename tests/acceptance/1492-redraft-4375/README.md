# Blind redraft of #1492 for #4375: a panel that re-renders the same thing draws nothing, with the panel in the app's process

This folder redrafts `tests/acceptance/1492/panel-host.test.ts` and `helpers.ts` against #4375's runtime. That runtime runs an agent-built panel in the app's process, so the panel host's `serve` it drove is gone. Each criterion keeps its ID and its expected values. The old suite stays as it is. The implementer doesn't edit this folder; a dispute goes to a blind redraft.

## What was read

- The brief, issue #4375 with its Amendments, #4701, #4702, #4703 and #4375's suite (`README.md`, `runtime.mjs`, `trust.test.mjs`).
- Issue #1492's three criteria.
- `tests/acceptance/1492/` (README, `helpers.ts`, `panel-host.test.ts`, `idle-energy.test.ts`, tsconfig) and `1492/redraft-3300/`.
- At the base: `crates/deep-app/src/panel_check.rs` (`--serve`), `benchmarks/canvas.mjs` (the `idle` task and `judge`, which reach no panel host) and `scripts/lanes-lists.mjs`.
- `crates/deep-panel-runtime` was not read.

## Old test → new test → criterion

| Old | New | Criterion |
|---|---|---|
| `1492/panel-host.test.ts` "a test panel with a 1 Hz timer … draws 0 frames over 60 s; a planted host …" | `frames.test.ts` "… a planted runtime that redraws on every render …" | `#1492.2e66f748` |
| `1492/panel-host.test.ts` "a change in the tree appears within one frame" | `frames.test.ts`, same title | `#1492.40149fbb` |
| `1492/helpers.ts` (`hostBinary`, `writePanel`, `startHost`, `frames`) | `helpers.ts` (`appWithRuntime`, `writeTimerPanel`, `serveInApp`, `frames`, `textsOf`) | n/a |
| `1492/helpers.ts` (`idleReport`, `judged`, `BENCH`) and `1492/idle-energy.test.ts` | not redrafted: unaffected by #4375 | `#1492.3139ba2b` |

`#1492.3139ba2b` (the idle report's energy reading) runs `benchmarks/canvas.mjs idle` and `judge`. Neither reaches the panel host, gpui-shell or a panel, so #4375 doesn't take its subject away. It stays with `1492/redraft-3300/`, which `scripts/lanes-lists.mjs` already sends `idle-energy.test.ts` and `helpers.ts` to. That redraft imports `../helpers.ts` with `export *`, which also carries the retired `hostBinary`. Its `idleReport`, `judged`, `BENCH`, `REPO` and `str` don't touch the host, so it keeps working while `1492/helpers.ts` stays in the tree. If the implementer deletes `1492/helpers.ts`, `redraft-3300` needs its own copy of those five names. That copy is a change to `redraft-3300`, and this job didn't make it.

## The surface the implementer provides

This is #1492's surface moved from `deep-panel-host serve` to `deep-app panel-check` with no `--host`. Its `--serve` protocol is #4375's README's section 2 (`ready` with no `hostPid`, `invalidate` → `{tree}` with the typed tree `{kind, text?, children}`). It adds the following:

- The panel directory is just `main.js`. A panel's id is the `--panel` path as given (the base's fallback with no manifest).
- `View.init(_props, cx)` gets `cx.timer.every(ms, fn)` and `cx.notify()`. The runtime runs the timer on the real clock while the check waits on stdin, so a 1 Hz timer really renders about once a second.
- **A frame request is one stdout line**, `{"frame": {"panel": "<id>", "hash": "<hex>", "tree": <the typed tree>}}`. After every render, whatever caused it, the check hashes the tree. It writes a frame line only when the hash differs from the last render's. A timer render that changes nothing writes nothing.
- **`invalidate`'s reply** gains `hash`. It is not a frame line, it isn't counted in `frames`, and it sets the hash the next render is compared with.
- `{"cmd":"stats"}` → `{"panel": id, "renders": n, "frames": n, "hash": "<hex>"}`. `renders` counts every script render since the check opened. `frames` counts the frame lines written. `hash` is the hash of the last tree.
- `{"cmd":"verdict","max_frames":N}` → `{"status": "PASS" | "FAIL", "panel": id, "frames": n, "reason": text}`. `frames` counts the frame lines since the last `invalidate` reply. `FAIL` when `frames > N`, with a `reason` naming the panel's id and the frame count.
- `--planted redraw_every_render` is the wrong program: a frame line after every render, changed or not.

## How to run

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci
sh scripts/lease npx vitest run --root tests/acceptance/1492-redraft-4375 --no-file-parallelism --testTimeout=600000
npx tsc --noEmit -p tests/acceptance/1492-redraft-4375/tsconfig.json
```

- `helpers.ts` builds `cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check`. A failed build is BLOCKED, never a pass.
- The 60 s test runs on the real clock.

## Registration

The implementer adds these lines to `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/1492/panel-host.test.ts'] = 'tests/acceptance/1492-redraft-4375/';
byHand.push('tests/acceptance/1492/panel-host.test.ts');
```

`1492/helpers.ts` already maps to `1492/redraft-3300/`, and that entry stays: `redraft-3300` still imports it. This folder's `lane.json` makes it run alone.

## Base run

`BASE-FAILURE.txt` says BLOCKED, not run: there is no `node_modules` (vitest) in this worktree, and the timebox was spent. The same build command fails at this base with `package ID specification deep-panel-runtime did not match any packages`, as `../1491-redraft-4375/BASE-FAILURE.txt` shows. That failure is the BLOCKED this suite would report.

## What a reviewer may revisit

- **Frame lines on `panel-check --serve`.** They stand in for the app's frame request now that the runtime runs in the app. A panel-check check never reads them as replies, and #1491's redraft ignores them.
- **The panel id is its directory.** Panels here have no manifest.
- **The 2.5 s to 3.5 s window** for the third tick is the old suite's, kept as it was.
