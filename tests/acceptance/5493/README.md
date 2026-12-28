# Acceptance tests for #5493: the hub core's provider boundary for forge, telemetry, command and review helpers

Written blind from issue #5493 as the brief quoted it, `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (#arch, Composition and Hub slots, #dogfooding) and the base commit `3e6297ec75` alone: the package READMEs, `packages/hub/src`, and `tests/acceptance/1687/` (read, and its `graph.mjs` reused as a library, never edited). No implementation, branch, worktree, pull request or network was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## How to run

```sh
DEEP_LEASE_WAIT=60 scripts/lease npm ci --no-audit --no-fund
DEEP_LEASE_WAIT=60 scripts/lease npm run build -w @deepbuild/contracts -w @deepbuild/evidence -w @deepbuild/record -w @deepbuild/adapters -w @deepbuild/asks -w @deepbuild/budget -w @deepbuild/leases -w @deepbuild/supervisor -w @deepbuild/verdicts -w @deepbuild/gate -w @deepbuild/conformance -w @deepbuild/runner -w @deepbuild/readings -w @deepbuild/extension-host -w @deepbuild/wiki -w @deepbuild/reading -w @deepbuild/github -w @deepbuild/otlp -w @deepbuild/checks-command -w @deepbuild/checks-review -w @deepbuild/checks-host -w @deepbuild/checks-numbers -w @deepbuild/checks-work -w @deepbuild/config-eval -w @deepbuild/env-local -w @deepbuild/archive -w @deepbuild/briefs -w @deepbuild/resolver-decisions -w @deepbuild/workspaces -w @deepbuild/hub -w @deepbuild/cli
DEEP_LEASE_WAIT=60 scripts/lease cargo build -p deep-hook
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 --test-reporter=tap tests/acceptance/5493/ac1-boundary.test.mjs tests/acceptance/5493/ac1-startup.test.mjs tests/acceptance/5493/ac2-telemetry-doctor.test.mjs tests/acceptance/5493/ac3-review.test.mjs
```

The source checks (`ac1-boundary` test 1, `ac3-review`) need only `npm ci`. The emitted check reads every built `packages/*/dist`; it is BLOCKED while `packages/hub/dist/core.js` is missing, while a core package has no `dist`, or while a hub module in the core's closure is newer than its built file. The two hub tests need `deep-hook` built (the hub stops at start without it) and start the real hub, `deep hub run` from the built CLI, on fresh homes under `/tmp`, and stop each by its PID. No fixed port, model or network is used, so the suite needs no `lane.json`.

## What counts as core, extension and outer composition

From the design (#arch: Core, Trusted ring, Extension host, Extensions; Composition: "The core doesn't compose") and each package's base README, recorded per package in `review.json`:

- **Core roots**: every module of a `core` or `trusted-ring` package, and the issue-named `packages/hub/src/core.ts`. The whole hub is not core: the design has it host both. What `core.ts` reaches, through helpers, barrels and type-only imports, is core.
- **Extensions**: every `extension` package. Reaching one from a core root, in source (type-only imports count) or in emitted JavaScript (literal dynamic imports count), is a violation. No path is waived, the issue's included.
- **Outer composition**: `packages/hub/src/hub-runtime.ts` (`createCore`), and what only it reaches. It may import providers and hand them inward through the `CoreProviders` contracts; the core must never reach it (AC3 holds its two module loaders to that).
- `reading` is a `service`: called by the hub and the CLI, it imports `@deepbuild/wiki`. It is no root, but a core path through it is followed.

## Criterion → tests → twin → base result

| Criterion | Tests | Twin (a wrong program the test must reject) | Base result |
|---|---|---|---|
| AC1 boundary in source | `ac1-boundary.test.mjs` 1: core roots reach no extension in source | test 3: with the issue's specifiers cut from the core's hub modules the check passes; then a type re-export of `checks-review` in `hub-control.ts`, a literal `import('@deepbuild/otlp')` in `admission.ts` and `export * from '@deepbuild/github'` in `wire.ts` each fail it, naming the edge | FAIL as expected: 11 edges, exactly the issue's paths: `numbers`, `numbers → forge`, `landing`, `github-source`, `work` → github; `hub-control → doctor-tasks` → otlp; `admission → shared-runs` → checks-command; `landing → rules` → checks-review (runtime and type); `review-passes`, `session-memory` → checks-review (type). Twin: PASS |
| AC1 boundary in emitted JavaScript | `ac1-boundary.test.mjs` 2: the built `core.js` and core packages' `dist` reach no extension's `dist` | test 4: the same cut over `packages/hub/dist`, then a dynamic `import('@deepbuild/checks-command')` in `shared-runs.js` and a re-export of `@deepbuild/github` in `numbers.js` each fail it | FAIL as expected: the 8 runtime edges of the same paths in `packages/hub/dist` (the type-only ones are erased). Twin: PASS |
| AC1 keeping lazy startup | `ac1-startup.test.mjs` 1: a hub on a fresh home, its every thread's module loads logged through `module.registerHooks`, has loaded no `checks-command` or `checks-review` module by its ready line and five seconds after | test 2: the same start with both checks imported eagerly in every thread is rejected | PASS (preserved: the base loads `github` and `otlp` by ready, neither check). Twin: PASS |
| AC2 telemetry doctor through the hub | `ac2-telemetry-doctor.test.mjs` 1 (added, see AC2 below): the installed hub's `hub.health` lists `otlp.telemetry` for Claude Code exporting grpc to 127.0.0.1:4317 as `fail`, `telemetry_unreadable`, naming the protocol | test 2: a hub whose `packages/otlp/dist/doctor.js` is laid over at load to return no item fails it | PASS (preserved). Twin: PASS |
| AC3 independent review | `ac3-review.test.mjs` 1: every directory under `packages/` has its reviewed role; every computed `import()` in production code matches its reviewed expression and input; the feeds into those inputs are unchanged; outer and planted loaders stay outside the core's closure; the CLI fill loader's module is imported by nothing | test 2: a new package, a new loader, a changed input of the host provider loader, the core passing a concrete module to the host provider, and `core.ts` importing `hub-runtime.ts` each fail it | PASS: the review was drawn at this base, so the base holds to it. Twin: PASS |

Each test's title says what it is for. `BASE-RUN.txt` holds the base runs; `TWINS-RUN.txt` lists the twin tests' results cut from them (they are in-file tests, so they ran with the suite).

## AC2: existing tests that exercise the named behaviours

Run unchanged; none is duplicated here.

| Behaviour | Existing test (file › title) |
|---|---|
| Forge refresh (numbers → forge, landed readings) | `tests/acceptance/2750/landed.test.ts` › `#2750 AC1 … the reading is 6 PASS, 1 FAIL and 3 none: gate off; no session, naming the pusher; and tree not judged, naming the head's PASS and its commit`; `packages/hub/test/numbers.test.ts` › the forge's merged pull requests › `keeps what it read when the budget runs out, and reads no answer as unread` and `a forge error partway reads unread, never a short count` |
| Forge requests of the work source (github-source) | `packages/hub/test/github-source.test.ts` › `reads every page of an issue's comments: a second page's comment is a reading too`; `packages/hub/test/github-deadline.test.ts` › `cancels an unfinished JSON body with the same signal that reached the headers` |
| Delivery (landing's merges and statuses; verdict statuses) | `tests/acceptance/1331/landing.test.ts` › `lands three changes in turn; a landing of a commit the gate did not judge fails, naming the commit` and `lands one change with no run and no ask after the landing`; `tests/acceptance/1325/statuses.test.ts` › AC1 `the agents' … leaves pull request #1 blocked; the gate identity's, from a PASS, makes it clean` and its planted `rule-reads-context-alone` case |
| Telemetry doctor | CLI side: `tests/acceptance/42/doctor.test.ts` › `AC3 $name: deep doctor flags Claude Code naming the variable and exits non-zero`; `tests/acceptance/1852/hub-receiver.test.ts` › `#1852.ee6ff135 …` and `#1852.d94f17eb …`; `packages/otlp/test/receiver.test.ts` › deep doctor never shows a secret an endpoint carries (2 tests). Hub side (`hub-control → doctor-tasks`, the path the issue names): **no existing test reads the hub's own doctor list**, so `ac2-telemetry-doctor.test.mjs` is added for it |
| Shared-run keys with controls | `packages/hub/test/key-contents.test.ts` › `a key over a test file holds the same contents while runs' controls are planted in it as without them, and another change to the file still changes it` |
| Recorded rubric coverage | `tests/acceptance/1512/review.test.ts` › AC5 `a rule with a working guard stays out of the rubric, and the page keeps the guard as its enforcer` (the page reads `review` as the enforcer of a text rule the record's review runs read) and AC7 `after two send-backs naming one rule, the rules page shows 2 and how each ended; the count is a reading and never moves a verdict` |

These were named, not run, by this job: running them is the implementing job's before/after proof.

## AC3: the review in brief

Package roles (`review.json` `packages`, each with its README reason):

- core: adapters, asks, budget, conformance, contracts, evidence, extension-host, gate, leases, readings, record, runner, verdicts
- trusted-ring: supervisor
- host: hub (its `core.ts` closure is core; `hub-runtime.ts` is the outer composition)
- top: cli
- service: reading
- extension: archive, briefs, buying, channels, checks, checks-command, checks-exposure, checks-host, checks-journey, checks-numbers, checks-review, checks-work, config-eval, env-local, github, jobs, otlp, paseo, pi, proof, resolver-decisions, routing-replay, sources, wiki, workspaces

`briefs` is an extension (its README: Extension layer; the hub's intake, outside the core, imports it). `checks-exposure` is an extension (a `check.kind@1` extension).

Computed loaders (`review.json` `loaders`). A loader's identity is the AST digest of its `import()` call and of its input: the smallest enclosing node that declares every local name the import's argument reads, a block lifted to its `if` so a guard is part of it. Line moves and comments do not change either; a changed path transformation or guard does. Where the input comes from a caller, the callers are frozen as feeds:

| Loader | Kind | Input origin | Boundary |
|---|---|---|---|
| `conformance/src/bin.ts` | cli-fill | `--fill` operand in `main` | standalone bin; no module imports `bin.ts` |
| `extension-host/runtime/deep.mjs` | unused-default | `extensionSide`'s default third argument | both callers (feed) pass their own importer |
| `extension-host/runtime/runner.mjs` | sandbox | snapshot folder from argv; `index.ts` or host-enumerated tests | runs in the supervisor's sandbox |
| `extension-host/src/host.ts` `import(url)` | release | `Host.start`, `ext.place === 'hub'` branch | in-process only for a hub-placed package |
| `extension-host/src/host.ts` test importer | release | `Host.start`'s `ext.folder` join | same placement |
| `hub/src/hub-runtime.ts` host provider | outer-provider | `CoreOptions.host` ← `DEEP_HUB_TEST_HOST` (feeds) | must stay outside the core's closure |
| `hub/src/hub-runtime.ts` index provider | outer-provider | `CoreOptions.index` ← `DEEP_HUB_TEST_INDEX` (feeds) | must stay outside the core's closure |
| `hub/src/mcp.ts` | plant | `mcp-loads-hub` plant only: mcp's own dist folder | a wrong program; outside the core's closure |
| `pi/src/index.ts` | literal-cast | a constant package name | pi adapter package's external dependency |

Against the #1687 review the issue calls out: its whole-file digests of `core.ts`, `server.ts`, `host.ts` and others are why it reports changed loader inputs on any edit; this review pins each loader's own input and its feeds instead. It classifies `briefs` and `checks-exposure`. It treats the `mcp.ts` directory loader as the planted wrong program it is, held outside the core, rather than as production edges. No existing check, decision, known-failures entry or `tests/acceptance/1687/` file is changed.

## What this suite does not prove

- It is a module graph, not a typecheck or a behaviour test. Narrow contracts are not judged for narrowness; an extension's logic copied into a core file passes.
- Module-level constants an import's argument reads are not part of a loader's input digest (no current loader reads one). `eval`, `require` built by `createRequire` with a computed name, worker or child entries and aliased loaders are not followed.
- The emitted check resolves `@deepbuild/*` with Node's `node`/`import`/`default` conditions over `dist`, workspace packages only. Third-party packages are terminal.
- Lazy startup is read on one fresh home with no repo, no claim and no check; it does not measure time or memory. `github` and `otlp` may load at start: the base loads both there, the forge observer and the receiver's start decision (the installed hub opens the receiver at start, design and otlp README). Whether they could load later is not this criterion. `tests/acceptance/1898/hub-start.test.ts` (`#1898.83fded9a`) also asserts no `checks-*` module loads at start; this test names the issue's four providers on a single start.
- The added telemetry test reads one failing configuration through `hub.health`; the healthy and port-taken readings stay with #1852's tests. It does not wait on port 4318 and starts no receiver.
- AC2's existing tests were named, not run here.

## Base run

Run 1, all four files under one test grant: 10 tests, 4 passed, 6 failed. AC1 source and emitted failed for the expected reason (the core reaches the providers); both AC1 static twins and both AC3 tests passed. The four hub-start tests were BLOCKED, not failed: the hub stops at start when no `deep-hook` is built (`no deep-hook is built under <repo>/target; run cargo build -p deep-hook first`). After `cargo build -p deep-hook` under the lease, run 2 reran only those two files: 4 of 4 passed (startup and its twin, telemetry doctor and its twin). Run 1 stands for the rest.

AC3 passes on the base by construction: its roles, loaders and feeds were drawn from this base. It fails on a candidate that adds a package, adds or changes a computed loader or its input, changes a frozen feed, or pulls an outer or planted loader into the core. A legitimate change to one of those needs a fresh independent review, never an edit of `review.json` by the implementing job.

## Undecided from the issue and design

- Whether `github` and `otlp` must become lazier than at the base is not stated; the startup test holds the base's start set as the ceiling.
- Whether a check kind's provider callback the outer composition hands inward (for example a `withoutControls` port) must itself be a narrow contract is a review judgement; this suite checks reachability, not contract shape.
