# #5493 AC1: blind redraft b

Written from the issue text, `AGENTS.md`, `GLOSSARY.md`, the design (`#arch`, `#dogfooding`) and base `3e6297ec75` only. No implementation, other worktree, branch, pull request or later commit was read. AC2 and AC3 are not drafted here.

## What counts as core, extension and outer composition

- **Core**: `packages/hub/src/core.ts`, which the issue and the #1687 boundary name, and every module it reaches. A hub helper, a barrel, a type import or a core package is not a way out: the walk goes through them.
- **Extension**: the #1687 role map's extension packages (`tests/acceptance/1687/ac3-redraft/graph.mjs`, reused unchanged), plus `briefs` and `checks-exposure`, whose own READMEs call them the extension layer and a plug-in on the core, and the package folders `checks`, `jobs`, `sources` and `channels`. The four providers the issue names (`github`, `otlp`, `checks-command`, `checks-review`) are among them.
- **Outer composition**: whatever supplies the core its capabilities from outside its reach, such as `packages/hub/src/hub-runtime.ts` at the base. The tests name no file, class, port or method of it: any program where the core reaches no extension passes.

At the base the core reaches exactly the four providers, through exactly the paths the issue lists, and no other extension, so holding the core to every extension asks nothing beyond the issue there.

## Criterion → tests → twin

| AC1 part | Test (`ac1.test.mjs`) | Planted twin, rejected by the same assertion |
|---|---|---|
| The core can no longer reach these providers in source | `AC1: the hub core reaches no extension in its source, types and literal dynamic imports counted, or in its emitted JavaScript` walks the source from `core.ts`: static imports, re-exports, `import type`, `import()` with a literal, `require`, import-type queries, relative paths into another package | `twin: a hub helper that brings every provider back into the core ...`: the tree under test plus `packages/hub/src/planted-providers.ts` (a re-export of `@deepbuild/github`, a type-only re-export of `@deepbuild/checks-review`, literal dynamic imports of `@deepbuild/otlp` and `@deepbuild/checks-command`) imported by `core.ts`. All four providers are reported from the planted file. |
| ... and in emitted JavaScript | The same test walks the built `dist/` from `packages/hub/dist/core.js`, following relative imports and each workspace package's runtime export (`node`, `import`, `default`) into its `dist/`. A missing or stale build is `BLOCKED`, never a pass. | The same twin's emitted half: `packages/hub/dist/planted-providers.js` with the four providers as a static re-export and literal dynamic imports, imported by `dist/core.js`, in memory. |
| Keeping lazy startup | `AC1: a fresh hub start loads neither the command nor the review provider before a check needs them`: the built `deep hub run` on a fresh temporary home, every thread's module loads logged by a `module.registerHooks` preload, read 10 s after the ready line. A start that never loaded `packages/hub/dist/core.js` is `BLOCKED`. | `twin: a hub start that loads the command and review providers eagerly is rejected`: the same start with a second preload that imports both providers' entries before the hub's own modules, as an outer composition with static imports of them would. |

## Runs

Both runs were on base `3e6297ec75`, once each, under `scripts/throttle.mjs test`, after the builds below. Records: `BASE-RUN.txt`, `TWINS-RUN.txt`.

| Test | Base | What it showed |
|---|---|---|
| AC1 boundary, source and emitted | **FAIL**, as expected | Source: 11 crossings, from `numbers`, `forge`, `landing`, `github-source` and `work` to `@deepbuild/github`; `doctor-tasks` to `@deepbuild/otlp`; `shared-runs` to `@deepbuild/checks-command`; `rules` (twice), `review-passes` and `session-memory` to `@deepbuild/checks-review`. Emitted: 8 crossings on the same paths; the type-only review imports drop out of the JavaScript. No other extension is reached. |
| AC1 lazy start | PASS | 519 modules over 3 threads; `core.js` loaded; neither command nor review module loaded. `github` and `otlp` modules were loaded at the start. |
| Twin: helper brings the providers back | PASS (wrong program rejected) | All four providers reported from the planted helper in both source and emitted JavaScript; the boundary assertion throws. |
| Twin: eager start | PASS (wrong program rejected) | Both providers' modules loaded; the start assertion throws. |

No test was INCONCLUSIVE; each run got its grant. After the runs, two exports of `reach.mjs` that no test imports (`EXTENSIONS`, `packageOf`) were made private to it; no logic changed, and the runs were not repeated.

**Decided here, since the issue and design do not settle it:** the base start already loads `@deepbuild/github` and `@deepbuild/otlp`. Besides the core's own static imports, the base outer composition (`hub-runtime.ts`) imports `@deepbuild/github` statically, and its telemetry factory imports `@deepbuild/otlp` when the core opens the receiver at start (unless refused: safe mode, or not the installed hub). Which of these loaded them in the recorded start was not traced. So "keeping lazy startup" is held as: the providers the base start leaves unloaded, `checks-command` and `checks-review`, stay unloaded. Requiring `github` and `otlp` unloaded too would reject a right program that leaves the outer composition's existing loads as they are.

## How to run

```sh
DEEP_LEASE_WAIT=60 scripts/lease npm ci --no-audit --no-fund
DEEP_LEASE_WAIT=60 scripts/lease cargo build -p deep-hook
DEEP_LEASE_WAIT=60 scripts/lease npm run build -w @deepbuild/contracts -w @deepbuild/evidence -w @deepbuild/adapters -w @deepbuild/record -w @deepbuild/asks -w @deepbuild/budget -w @deepbuild/leases -w @deepbuild/supervisor -w @deepbuild/verdicts -w @deepbuild/conformance -w @deepbuild/gate -w @deepbuild/runner -w @deepbuild/extension-host -w @deepbuild/readings -w @deepbuild/wiki -w @deepbuild/reading -w @deepbuild/briefs -w @deepbuild/archive -w @deepbuild/checks-command -w @deepbuild/checks-host -w @deepbuild/checks-numbers -w @deepbuild/checks-review -w @deepbuild/checks-work -w @deepbuild/config-eval -w @deepbuild/env-local -w @deepbuild/github -w @deepbuild/otlp -w @deepbuild/resolver-decisions -w @deepbuild/workspaces -w @deepbuild/hub -w @deepbuild/cli
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/5493-redraft-b/ac1.test.mjs
```

`--test-name-pattern=^AC1` runs the criterion's two tests alone (as `BASE-RUN.txt`), `--test-name-pattern=^twin` the twins (as `TWINS-RUN.txt`). Each start test starts one hub on a fresh home under `/tmp` and stops it by its own PID.

The boundary test and its twin need the hub and every core package its emitted core reaches built after the last source change; otherwise they stop `BLOCKED`. The start tests need the CLI, the hub and their runtime packages built, and `deep-hook` under this checkout's `target/`.

## What this suite does not prove

- That the contracts are narrow, or that the outer composition supplies the same behavior: AC2's existing tests and AC3's review own those.
- Computed loaders (`import(variable)`, `createRequire`, `eval`): only literal specifiers are edges. A core that names a provider through a computed loader is AC3's loader review, as #1687's `REVIEWED-LOADERS.md` left it.
- An extension's code copied into a core file, or a new package with no role in the map: the walk goes through it and finds only the extensions it imports.
- Lazy startup for `github` and `otlp`: see Runs. The start test holds the providers the base start left unloaded.
- That a provider loads when it is needed: AC2's tests run those paths.
- A start on a home with repos, claims or telemetry settings: the start test reads a fresh home only. Its twin is a preload, not an edited outer composition; it shows the assertion sees eager loads, whichever module causes them.
