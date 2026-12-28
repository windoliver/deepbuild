# #358 redrafted for #4375: panels run in the app's process

A blind redraft of #358's panel suites after #4375 lands. It was written from `BRIEF.md`, issue #4375 and its Amendments, #4701, #4702 and #4703, #4375's acceptance suite (`acceptance-4375/`: README, `runtime.mjs`, `panels.mjs`, `*.test.mjs`), `AGENTS.md`, and these files at the base:

- the #358 suites `tests/acceptance/358/` (`spike.live.test.mjs`, `spike.test.mjs`, `validator.test.mjs`, `validate.mjs`, `panels.mjs`, `run.mjs`, `KEYS.md`, `keys-*.mjs`, `keys.live.test.mjs`, `stale/*`, `installed/*`, README);
- `tests/acceptance/358-redraft-2956/*` and `tests/acceptance/358-redraft-c98ecd01/*`;
- `crates/deep-app/src/panel_check.rs` and `panel_keys.rs`, for their flags and replies;
- `scripts/lanes-lists.mjs` and `scripts/benchmark.mjs`.

I didn't read `crates/deep-panel-runtime`. The implementing agent doesn't edit these files. A dispute goes to a blind redraft of this job.

#4375 keeps panels as JS, run in quickjs-ng compiled to wasm and then through wasm2c, inside the app's process. There's no JIT, no second process and no `hostPid`. Every #358 check that read "the host is another process" is turned around here: the app starts no child process for the panel (`pgrep -P <app>` is empty), and `hostPid`/`host_pid` is null or absent.

## Criteria → tests

| Old test | New test | Criterion |
|---|---|---|
| `358/spike.live.test.mjs` render cases (in-bounds, left, right, below, nested, over-card, late) | `render/render.test.mjs`, one per case | `#358.bdd2af21`: a panel that draws outside its area or over the question card fails the headless render |
| `358/spike.test.mjs` "the recorded run: an in-bounds panel passes…" | none: the recorded run was a host run. It's replaced by the live cases above | `#358.bdd2af21` |
| `358/validator.test.mjs` render-judge tests (holds/rejected, refused-naming-a-node, card/late, geometry, render fill) | `render/judge.test.mjs` (judge and its planted twins); the live pixel check is in `render/render.test.mjs` | `#358.bdd2af21` planted |
| `358/validator.test.mjs` "each panel case is valid source…" | covered by the live cases: each must show its computed `ran:<a*b>` text | `#358.bdd2af21` |
| `358/spike.live.test.mjs` "a release-profile host runs … numeric kernel on the interpreter, while the switch's control enters native code" | **`no_counterpart`** (see below) | `#358.fc68d243` |
| `358/spike.live.test.mjs` "the app and panel host, signed … carry no allow-jit … and render a panel signed that way" | `render/render.test.mjs` "`#358.fc68d243` the app that runs panels in process, signed with the hardened runtime, carries no JIT entitlement and still renders and refuses panels right" | `#358.fc68d243` |
| `358/validator.test.mjs` "entitlements and the hardened runtime are read from codesign itself", "a tracked entitlements file with allow-jit is found" | `render/judge.test.mjs` "`#358.fc68d243` planted: a signature with allow-jit, or without the hardened runtime, is refused"; `render/render.test.mjs` "planted: … a program that maps a JIT page is refused" | `#358.fc68d243` planted |
| `358/spike.test.mjs` JIT recorded run, `358/validator.test.mjs` "the JIT is judged from the counters…", "a debug-profile build is rejected…", "the record's commands…" | **`no_counterpart`** (the record's host fields) | `#358.fc68d243` |
| `358/spike.live.test.mjs` "the panel host's fresh run of … 443 nodes … same side of 4 ms as the record"; `358-redraft-2956/bench-shape.test.mjs` first test; `358-redraft-2956/budget.test.mjs` | `cost/cost.test.mjs` "`#358.b02d1647` the in-process runtime, signed with no JIT entitlement, updates the 443-node benchmark panel …against the 4 ms budget" | `#358.b02d1647` |
| `358/spike.live.test.mjs` "the cost measures the script: a panel that burns its update…"; `358-redraft-2956/bench-shape.test.mjs` "…a render that spins 2 ms more reads at least 0.9 ms more" | `cost/cost.test.mjs` "planted: a render that spins 2 ms more…" | `#358.b02d1647` planted |
| `358/spike.test.mjs` cost recorded run; `358/validator.test.mjs` p99/verdict/record/shape/decision; `358-redraft-2956/decision.test.mjs` (all four) | **`no_counterpart`** (the record and the Decided row; #4375 re-opens them) | `#358.b02d1647` |
| `358/keys.live.test.mjs` "the panel really runs out of process, one rebuild per command…" | `keys/keys.test.mjs` "the panel runs in the app's own process, one rebuild per command…" and "the check starts no second process for the panel" | `#358.d4ccff93` |
| `358/keys.live.test.mjs` scroll anchored | `keys/keys.test.mjs` "through 100 rebuilds … the scroll stays anchored to the same row key" | `#358.d4ccff93` |
| `358/keys.live.test.mjs` focus/value/caret/composition, and "scope: an open fold follows its element by key" | `keys/keys.test.mjs` "focus, the value, the caret and a composition … and an open fold stays open" | `#358.d4ccff93` |
| `358/keys.live.test.mjs` "the host that follows keys reports a pass and exits 0" | `keys/keys.test.mjs` "the check that follows keys reports a pass and exits 0" | `#358.d4ccff93` |
| `358/keys.live.test.mjs` the three planted-host tests | `keys/keys.test.mjs` "planted: a check matching by position agrees through rebuild 49, then at 50 …fails naming the row and the field" | `#358.d4ccff93` planted |
| `358/stale/stale.live.test.mjs` main test | `stale/stale.test.mjs` "a panel run in the app's process whose fifth update throws keeps showing its fourth tree marked stale…" | `#358.155a7e2a` |
| `358/stale/stale.live.test.mjs` two wrong-program tests | `stale/stale.test.mjs` "planted: an app that blanks… / drops its stale mark fails, naming the panel" | `#358.155a7e2a` planted |
| `358/installed/installed.live.test.ts`; `358-redraft-c98ecd01/hosted.test.ts` | **`no_counterpart`** (see below) | `#358.c98ecd01` |
| `358/spike.live.test.mjs` "scope: a panel that tries the network and a program…" | `scope/scope.test.mjs` "scope: a panel run in the app's process that tries the network and a program…" | scope (untagged) |
| `358/spike.live.test.mjs` "scope: a panel's git dependency is refused…" | `scope/scope.test.mjs` "scope: a panel's git dependency is refused before anything is fetched, and the in-bounds panel without it passes" | scope (untagged) |
| `358/spike.live.test.mjs` "scope: a panel moves focus only on a fresh gesture serial…" | `scope/scope.test.mjs` "scope: a panel run in the app's process moves focus only on a fresh gesture serial…" (and #4375's `trust.test.mjs`) | scope (untagged) |
| `358/spike.live.test.mjs` "scope: the host is another process … killing it ends the panel while the app…" | **`no_counterpart`** | scope (untagged) |

## `no_counterpart`: these need the owner and are not a pass

- **`#358.fc68d243` the JIT switch and its control.** The old test flipped gpui-shell's runtime JIT switch and ran a kernel on the interpreter beside a control that entered native code. #4375 retires that runtime: quickjs-ng run through wasm2c has no JIT to switch. Its intent, that no JIT runs, now rests on two things. The app is signed with the hardened runtime and no JIT entitlement and still runs panels. The planted MAP_JIT program shows that this signing refuses a JIT page.
- **`#358.fc68d243` / `#358.b02d1647` the spike record** (`docs/spikes/358/record.json`: `build`, `sign`, host binary, `jit.nativeEntries`, the control, `cost.runs`) **and the Decided row's 2.10 ms / 1.63 ms decision for "Where agent-built panels run".** These judged a host run's record and its decision. #4375 re-opens that decision (criterion 2: parity with 1.93 ms p95 on `Mac17,10`, judged by #4375's `bench.test.mjs`). It's up to the owner whether the record survives in a new shape. The live 4 ms budget is kept in `cost/`.
- **`#358.c98ecd01` "an installed outside panel runs out of the app's process".** #4375's amendment runs every panel in the app's process, so the criterion as written is retired. Its successor criterion would be "a `deep install`ed panel's tree reaches the window, run in the app's process with no child process". That needs the real app window, the hub and `deep install`. I couldn't specify it within this timebox without naming types #4375 may change, so it's left for the owner. The old test's footprint reading of a host process has no subject.
- **scope "the host is another process … CPU lands on it … killing it ends the panel (`host_gone`)".** There's no second process to kill or to carry the CPU. #4375's `trust.test.mjs` ("a panel that loops forever is trapped by fuel while the app answers a ping within 250 ms") judges the successor intent, so it isn't repeated here.

## The surface the implementer provides

Built by `cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check --message-format=json`. The executables are read from cargo's `compiler-artifact` messages.

### `deep-app panel-check` (no `--host`)

This is #358's command with `--host` gone. The panel runs in the `deep-app` process, and no child process is started.

```
deep-app panel-check --panel <dir> --origin agent_built --window 1512x982 --scale 2
  --panel-area x,y,w,h [--card x,y,w,h --question <text>] --updates <n> --out <file>
  [--png <file>] [--author-page <file.jsonl>] [--planted blanks_on_error|drops_stale_mark] [--serve]
```

- The panel folder holds `main.js` and an optional `package.json` manifest (`id`, `name`, `version`, `entry`, `dependencies`, `capabilities`).
- Exit codes: 0 pass, 1 fail, 2 couldn't tell.
- `--out` is written as JSON:

```json
{ "result": "pass" | "fail" | "inconclusive",
  "card": { "question": "<text>" } | null,
  "trees": [ <node>, ... one per update ],
  "violations": [ { "kind": "outside_panel" | "over_card" | "git_dependency", "update": <int>, "bounds": [x, y, w, h] } ],
  "hostPid": null }
```

- A node is `{ "kind": <string>, "text"?: <string>, "bounds": [x, y, w, h], "children": [node] }`, with bounds in window points.
- `hostPid` is `null` or absent.
- `--png` writes the window render (`1512·2 × 982·2`, 8-bit RGB/RGBA, non-interlaced) with the panel and the card drawn.
- A `git_dependency` violation is reported before any fetch.
- A panel's `fetch`, `WebSocket`, `XMLHttpRequest`, `import("process"|"child_process"|"net")` and `cx.open_url` fail inside the panel, without failing the check.

#### `--serve`

The served mode keeps #358's line protocol, one JSON object per line:

- `{"ready":true,"appPid":<pid>,"hostPid":null,"planted"?:<name>}`
- `ping {seq}` → `{"pong":seq}`
- `invalidate` → `{"tree":<node>}`, or `{"error":<text>,"stale":true}` when the update throws
- `shown {png}` → `{"panel":<manifest id>,"stale":<bool>,"tree":<node>}`, which also writes the render to `png`
- `press {id}` → `{"serial":<int>}`
- `blur` → `{}`
- `focus_owner` → `{"owner":"panel"|"app"}`
- `focus_log` → `{"moves":[{"serial":<int|null>,"result":"moved"|"refused"}]}`

`--author-page` takes a JSONL file. It gets one line `{"panel":<id>,"error":<thrown text>}` the first time an update throws.

`--planted` runs a wrong program:

- `blanks_on_error` shows nothing after a throw.
- `drops_stale_mark` keeps the tree but marks and draws it as current.

In both cases `ready` names the planted program.

### `deep-app panel-keys` (no `--host`)

This is `tests/acceptance/358/KEYS.md`'s protocol with the panel run in the check's own process:

```
deep-app panel-keys --panel <dir> [--match-by-position]
```

- The first line is `{"ready":true,"origin":"agent_built","matching":"by_key"|"by_position","check_pid":<own pid>,"host_pid":null}` (`host_pid` may also be absent).
- The commands `scroll {element,dy_px}`, `focus {element}`, `fold {element,open}`, `type {text}`, `caret_left {count}`, `compose {text}`, `commit {text}`, `rebuild` and `report` each answer `{"ok":true,…}` as KEYS.md says.
  - `rebuild` answers `{rebuilds, row_count, scroll:{anchor_key,offset_px}, visible:[{key,text}], focus_key, field:{key,value,caret}, composition:{key,text}|null, open_folds:[key]}`.
  - `report` answers `{verdict:"PASS"|"FAIL"|"INCONCLUSIVE", failures:[{rebuild,kind,element}]}`.
- Exit codes: 0 PASS, 1 FAIL, 2 INCONCLUSIVE.
- The panel imports `View, div, v_flex, InputState, Input, rebuild_count, fold` from `@deepbuild/panel`.
- No child process is started.

### `deep-panel-runtime bench`

This is #4375's surface, unchanged:

```
deep-panel-runtime bench --panel <dir> --panels 1 --warmup 64 --updates <n> --out <file>
```

It writes `{"updateNs":[<n> numbers],"nodes":<int>,"treeBytes":<int>,"tree":<node>}`.

## Run

macOS only. Run it on a reference Mac for `cost/`:

```sh
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
scripts/lease node --test --test-concurrency=1 tests/acceptance/358-redraft-4375/
```

`render/judge.test.mjs` is fast and needs no build: `node --test tests/acceptance/358-redraft-4375/render/judge.test.mjs`. `lane.json` runs the folder alone, with `cost/cost.test.mjs` as timed.

## Registration

The implementer adds these lines to `scripts/lanes-lists.mjs` beside the existing `358` lines. The existing lines for `installed.live.test.ts` are kept:

```js
redrafted['tests/acceptance/358/spike.live.test.mjs'] = 'tests/acceptance/358-redraft-4375/'; byHand.push('tests/acceptance/358/spike.live.test.mjs', 'tests/acceptance/358-redraft-4375/');
redrafted['tests/acceptance/358/spike.test.mjs'] = 'tests/acceptance/358-redraft-4375/'; byHand.push('tests/acceptance/358/spike.test.mjs', 'tests/acceptance/358-redraft-4375/');
redrafted['tests/acceptance/358/validator.test.mjs'] = 'tests/acceptance/358-redraft-4375/'; byHand.push('tests/acceptance/358/validator.test.mjs', 'tests/acceptance/358-redraft-4375/');
redrafted['tests/acceptance/358/keys.live.test.mjs'] = 'tests/acceptance/358-redraft-4375/'; byHand.push('tests/acceptance/358/keys.live.test.mjs', 'tests/acceptance/358-redraft-4375/');
redrafted['tests/acceptance/358/stale/stale.live.test.mjs'] = 'tests/acceptance/358-redraft-4375/'; byHand.push('tests/acceptance/358/stale/stale.live.test.mjs', 'tests/acceptance/358-redraft-4375/');
redrafted['tests/acceptance/358-redraft-2956/bench-shape.test.mjs'] = 'tests/acceptance/358-redraft-4375/'; byHand.push('tests/acceptance/358-redraft-2956/bench-shape.test.mjs', 'tests/acceptance/358-redraft-4375/');
redrafted['tests/acceptance/358-redraft-2956/budget.test.mjs'] = 'tests/acceptance/358-redraft-4375/'; byHand.push('tests/acceptance/358-redraft-2956/budget.test.mjs', 'tests/acceptance/358-redraft-4375/');
redrafted['tests/acceptance/358-redraft-2956/decision.test.mjs'] = 'tests/acceptance/358-redraft-4375/'; byHand.push('tests/acceptance/358-redraft-2956/decision.test.mjs', 'tests/acceptance/358-redraft-4375/');
```

- The `installed` and `358-redraft-c98ecd01` lines stay as they are until the owner rules on `#358.c98ecd01` (`no_counterpart`).
- The `timed` entry for `tests/acceptance/358/spike.live.test.mjs` (line 188) moves to this folder's `lane.json`.
- There are no Rust tests, so there's no `[[test]]` TOML.

The regression suites `tests/panel-host.live.test.mjs` and `tests/panel-keys.live.test.mjs` aren't #358 criteria. They carry over by dropping `--host` from their calls; I left them to the implementer.

## What a reviewer may revisit

- The `no_counterpart` rows: the record and decision, the JIT switch, `#358.c98ecd01`, and the host-kill scope.
- Whether `panel-check --serve` keeps `shown`, `--author-page` and `--planted` exactly as in #358. #4701 says the flags and protocol are kept; this suite relies on that.
- The 4 ms budget is judged with `judgeLimit` on the in-process `bench` P99. #4375's own parity criterion (1.93 ms p95) is #4375's to judge.
- `scope/`'s focus test overlaps #4375's `trust.test.mjs`. It's kept because it judges #358's "not twice on one press" fresh-serial case.
- The grid panel is ported from gpui-kit with an Apache-2.0 notice in `panels.mjs`, as #4375's suite does.
