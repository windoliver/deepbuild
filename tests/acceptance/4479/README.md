# Acceptance tests for #4479

Written blind at `d26dfa8e4`, from the issue, the design (`node scripts/design-section.mjs --issue 4479`: Extensions,
Add anything, Dogfooding, safe mode), AGENTS.md and GLOSSARY.md. Base code was read for surfaces only; every expected
value comes from the issue. Suites 4476 (TLC test), 1788 (host world and fixture stamping), 1879 (real `--safe` hub),
103 and 148 (the hub's ask and trusted-path answer) were read for conventions only.

## Criteria and tests

| Criterion | Test |
| --- | --- |
| `#4479.de19b1e0` TLA+ model, 0 violations | `model.test.ts` |
| `#4479.3b2f387b` zero leftovers after `disable` / `leaveProject`, 20 cycles, flat RSS | `teardown.test.ts`: the `disable(id)` cycle and the `leaveProject(folder)` cycle |
| `#4479.1c09098d` `--safe` over corrupted manifests boots and answers asks | `safe.test.ts`: the safe hub test |
| `#4479.6eb2dba5` agent self-extension, 1 card, hot-load, v2 crash rollback | `extend.test.ts` |
| `#4479.c0c5255a` planted leftovers or failing `--safe` boot fail the tests | `teardown.test.ts`: the mixed 20-cycle test; `safe.test.ts`: the boot test; plus the twins below |

## How to run

```sh
npm ci && npm run build --workspaces
PATH=~/.rustup/toolchains/stable-aarch64-apple-darwin/bin:$PATH cargo build --locked --offline -p deep-hook
JAVA=/path/to/java TLA2TOOLS=/path/to/tla2tools.jar NO_COLOR=1 \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4479 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4479/tsconfig.json
```

The hub tests start `packages/cli/dist/main.js hub run [--safe]` in a temp HOME under `/tmp/dh4479-*`. Children get
no `DEEP_*`, `CLAUDE*`, `CODEX*`, `AI_AGENT`, `VITEST*` or `NODE_OPTIONS`. The OS confirmation is stubbed with
`DEEP_HUB_TEST_CONFIRM`. Only PIDs this suite started are killed. Nothing leaves the machine and no model is called.

## Surfaces and readings

- **The model.** `formal/tla-ext/ModularCleanUnloadAndIsolation.tla` and `.cfg` are found next to 4476's model. Each
  of the four invariants must be defined and listed in the `.cfg`. `tlc2.TLC` with one worker must report
  `Model checking completed. No error has been found.` A missing `JAVA` or `TLA2TOOLS` is `BLOCKED:`.
- **"Zero timers, schedules, routes, views, processes".** This is read on the real host (`openExtensionHost` from
  `@deepbuild/extension-host`'s `src/index.ts`, on a real record, asks, supervisor, trust and lease table):
  - the package's `tally()` row slots and handlers
  - its `schedules()` rows (its timers)
  - its `installedViews()` and `projectViews()` entries
  - its `ext:<id>` leases in the lease table that are held
  - its sandbox processes still alive, found by `process.tracked` pids for each run
  - its route, read as the HTTP answer of the address `turnOn(id, ['GET /ping'])` gave while it was loaded
  The issue's `resourcesOf(id)` is read as an optional method on `ExtensionHost`. When it is there, the handles it
  returns are counted and must be 0. When it is absent, the test still judges by the readings above. `teardown(id)`
  is not called directly: the issue says `disable()` and `leaveProject()` call it, so those two are what the tests run.
- **"Restores the exact initial state".** Every cycle's readings while loaded equal cycle 1's readings exactly: route
  answer `200 pong <name>`, one schedule, one view, one held lease, and a running sandbox process.
- **Flat RSS.** The bound is the test process's RSS (`process.memoryUsage().rss`). It may grow less than **64 MiB**
  from after cycle 1's unload to after cycle 20's. The host, record and sandbox client all run in this process.
- **Re-enable.** This is `host.load(pkg)` of the same installed package after `disable(id)`. Re-enter is
  `enterProject(folder)` of a trusted project whose `.deepbuild/packs.json` names the pack.
- **Corrupted manifests.** Under the hub's root:
  - `extensions/installed.json` is cut-off JSON
  - an extension folder `extensions/acme/broken/1.0.0-x/` holds a cut-off `deepbuild.json`
  - `packs/acme-broken.json` is cut-off JSON
- **"Starts cleanly and answers asks".** For this criterion:
  - `deep hub run --safe` prints its ready line with `safe: true`
  - the app role gets answers to `hub.health` and `inbox.read`
  - an authority ask is raised over the app socket: `agents.propose` for a stdio MCP server to `claude-code`, whose
    ask is the sync's approval
  - its card is read with `ask.card`
  - it is answered on the trusted path with `deep inbox answer <ask> <deny option>`
  - `inbox.read` then shows it closed
  - the hub is still running
  "Hub + app" is read as the hub with the app's own socket role. No desktop app window is started.
- **Self-extension.** `extension.stage` → `extension.verify` → `extension.activate` are read as hub socket methods
  on the `cli` role, the names the issue gives. `extension.rollback` is read as what happens on its own after v2
  crashes. The test needs:
  - exactly one `ask.created` naming the package per version, answered yes on the trusted path
  - the view `tiny.board` in `views.installed` and the check kind `ext.tiny.probe` in `checks.kinds` with no hub restart,
    meaning the same pid and start in `hub.health` and the hello
  - after v2.0.0, whose code exits its sandbox process 50 ms after mounting, an event whose kind names a rollback
    for the package, with the view back at 1.0.0
  The params `{from, digest, built_by}`, then `{stage, id, version}`, are this job's guess. Only the method names come
  from the issue.

## Planted twins

`twins.json` maps each criterion to the twins it must fail on. Each `twins/<name>/lines.json` patches the base source:

| Twin | Patch | Must fail |
| --- | --- | --- |
| `unload-keeps-route` | `unload` drops its `turnOff`: the route server stays open | `3b2f387b`, `c0c5255a` (route answers after the unload) |
| `unload-keeps-leases` | `unload` drops its `releaseLeases`: the lease stays held | `3b2f387b`, `c0c5255a` (lease held after the unload) |
| `unload-keeps-timer` | `unload` drops its `scheduler.drop`: the schedule timer stays | `3b2f387b`, `c0c5255a` (schedule row after the unload) |
| `safe-boot-fails` | `runHub` throws before `hub.open` when `--safe` | `1c09098d`, `c0c5255a` (no ready line) |
| `rollback-refused` | `host.rollback` always refuses | `6eb2dba5` (v1 never comes back) |

## Base run

See `BASE-FAILURE.txt` (home folders written as `~`). Of 7 tests, 4 fail and 3 pass, each for the expected reason:

- `model.test.ts` fails: `formal/tla-ext/ModularCleanUnloadAndIsolation.tla` doesn't exist.
- `safe.test.ts`, both tests fail: `deep hub run --safe` exits 1 with `the core stopped: SyntaxError: Unexpected end
  of JSON input at HostFiles.read`, because the cut-off `installed.json` stops the safe hub's core.
- `extend.test.ts` fails: `The hub serves no method extension.stage.`
- `teardown.test.ts`, all 3 tests **pass at the base**: the `disable(id)` cycle and the `leaveProject(folder)` cycle
  (`3b2f387b`), and the mixed cycle (`c0c5255a`). The base already tears down this package's route, schedule, view,
  lease and process on both paths, matching the issue's evidence banner (no confirmed defect) and the owner's comment.
  These tests guard against regressions. They aren't vacuous: run once on each teardown twin, all 3 fail, naming what
  was left behind:
  - `unload-keeps-route`: `route: "405 "`, the server still answers
  - `unload-keeps-leases`: `leases: 1`, then 2
  - `unload-keeps-timer`: `schedules: ["ext.res.tick"]`

  Each twin run took about 200 s a test, against about 4 s at the base, because the settle wait runs out every cycle.
  The `safe-boot-fails` and `rollback-refused` twins were not run: their tests already fail at the base.
