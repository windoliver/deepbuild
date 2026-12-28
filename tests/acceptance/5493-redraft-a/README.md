# #5493 AC1, blind redraft a: the hub core reaches no forge, telemetry, command or review provider

Written blind for AC1 of #5493 only:

> Supply these capabilities from outer composition through narrow contracts. Confirm the core can no longer reach
> these providers in source and emitted JavaScript, keeping lazy startup.

The implementing agent never edits these files (AGENTS.md, Proof). A dispute goes to a fresh blind redraft.

## What was read

- The issue body of #5493, `AGENTS.md`, `GLOSSARY.md` and the design's `arch` (One hub per user), Building blocks,
  Composition and Dogfooding sections, all at base `3e6297ec75`.
- At the base, to find where the boundary sits and never for an expected value: `packages/hub/README.md`,
  `packages/hub/src/core.ts`, `core-providers.ts`, `hub-runtime.ts`, `core-worker.ts`, `core-link.ts`, `paths.ts`,
  and the package manifests.
- `tests/acceptance/1687/ac3-redraft/` (README, `graph.mjs`, `reviewed-loaders.*`), which the issue links.
  `graph.mjs`'s `snapshot`, `graph` and `imports` are imported unchanged as a library; nothing there is edited.
- `tests/acceptance/2332/closure-redraft/lib.mjs` and `tests/acceptance/2077/boundary.mjs`, for how a test starts
  `deep hub run` in a fresh home and how a Node load hook reaches the hub's core worker. Nothing is imported from them.

## Core, providers and outer composition

- **Core.** `packages/hub/src/core.ts`, the module the issue names, and everything it can reach: every file its
  imports lead to, through hub helpers, barrels and other packages (other extensions included), by static, type-only
  and re-exporting imports, `import('…')` type queries, `require` and literal dynamic imports. Renaming or adding a
  helper cannot hide an edge, nor can routing it through another package. In emitted
  JavaScript the same holds from `packages/hub/dist/core.js`, through every package's built entry as Node resolves
  it (`node`, `import`, `module-sync`, `default` conditions, never `development`).
- **Providers.** The four concrete extensions the issue names: `@deepbuild/github` (forge), `@deepbuild/otlp`
  (telemetry), `@deepbuild/checks-command` (command) and `@deepbuild/checks-review` (review). Any file under their
  package folders counts, whether named by package, by subpath or by a relative path. The design makes each of them
  an extension: everything beyond the core and the trusted ring.
- **Outer composition.** Whatever constructs the core and hands it its providers: at the base,
  `packages/hub/src/hub-runtime.ts` (`createCore`), which the worker and the inline server load. It may import the
  providers. The check never names it: a composition reached from the core is just more of the core's reach, so a
  core that imports its composition fails.
- **No waiver.** The paths the issue names are not allowed, by type or at runtime. Reaching another extension is not
  itself judged here (#1687's AC3 judges that); only a route from it on to one of the four counts.
- **A computed import** (`import(name)`, `require(name)` with a non-literal name) the core reaches could name a provider
  and cannot be read, so it fails the check unless it is in the extension host (`packages/extension-host/`), the
  core's one loader of extension packages under the contract. At the base the core reaches three such sites, all there.
- **Lazy startup.** At the base, `deep hub run` in a fresh home reaches its ready line with `@deepbuild/github` and
  `@deepbuild/otlp` already loaded (BASE-RUN.txt), and without `@deepbuild/checks-command` or
  `@deepbuild/checks-review`. Keeping lazy startup is read as: those two still are not loaded at ready, when nothing
  has needed them. Forge and telemetry loads at start are not judged, since the base's own composition loads them at
  start.

## Criterion → tests → twins

| Criterion | Test | Wrong programs it rejects |
|---|---|---|
| AC1 boundary | `ac1.test.mjs`: `AC1: the hub core reaches no forge, telemetry, command or review provider in its source or its emitted JavaScript` | The base itself (10 source routes, the issue's paths). Twins in `twins.test.mjs`: review types still named in `review-passes.ts` (emitted JavaScript clear, source not); `shared-runs` loading the command provider by a computed name, once in source and once in emitted JavaScript. |
| AC1 lazy startup | `ac1.test.mjs`: `AC1: hub startup loads neither the command nor the review provider before anything needs it` | Twin in `twins.test.mjs`: an outer composition that imports the command and review providers at its top (`twin-eager-composition.mjs`, a Node load hook laid over the built `hub-runtime.js`), which passes the boundary but loads both at start. |
| Qualification | `twins.test.mjs`: `control: the tree with every provider import moved to the outer composition meets the boundary check` | Not a twin: shows the boundary check can pass. Every provider import in `packages/hub/src` and `packages/hub/dist`, except the composition's, is cut in memory, and source and emitted JavaScript then both read clear. |

Each twin is shown rejected by the very assertion AC1 uses (`holdsBoundary`, `holdsLazyStartup`), matched on its
`AC1:` message. A specifier that can't be resolved, a missing build, a hub that doesn't reach its ready line or a load
record that doesn't show the core starting fails as `BLOCKED`, which never counts as a twin's rejection.

## How it reads

- Source: `graph.mjs` parses every production file under `packages/` and `adapters/` with TypeScript and resolves
  workspace packages through their manifests. `boundary.mjs` walks from `core.ts` and reports each route to a provider
  as `core.ts > … > <specifier>`, every computed import outside the extension host (AC1 fails), and every local
  specifier it can't resolve (BLOCKED, never a pass).
- Emitted JavaScript: the same walk over the built `dist/` files from `packages/hub/dist/core.js`. A missing build is
  BLOCKED.
- Startup: `deep hub run` (`packages/cli/dist/main.js`) in a fresh home holding the shipped guard entries, with
  `record-loads.mjs` preloaded through `NODE_OPTIONS`. It records every module each thread of the hub process loads,
  the core worker's included. At the hub's own ready line the record must show `dist/core.js` and
  `dist/hub-runtime.js` (else BLOCKED), and no file of the command or review provider. The hub is stopped by its PID.

## Run it

```sh
DEEP_LEASE_WAIT=60 scripts/lease npm ci --no-audit --no-fund
DEEP_LEASE_WAIT=60 scripts/lease npm run build --workspaces --if-present
DEEP_LEASE_WAIT=60 scripts/lease cargo build -p deep-hook
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/5493-redraft-a/ac1.test.mjs tests/acceptance/5493-redraft-a/twins.test.mjs
```

`boundary.mjs` holds the reads and assertions both test files use, `record-loads.mjs` the load hook the startup test
preloads, and `twin-eager-composition.mjs` the startup twin's hook.

The startup test and its twin each start one hub in their own temporary home; nothing is shared, so the folder has
no `lane.json`.

## Results at the base

Run once each, under a test grant, at base `3e6297ec75` with every workspace package and `deep-hook` built.

| Record | Result |
|---|---|
| `BASE-RUN.txt` (`ac1.test.mjs`) | 1 pass, 1 fail, exit 1. The boundary test fails for the expected reason: the source shows the issue's ten routes (`numbers`, `numbers > forge`, `landing`, `github-source` and `work` to `@deepbuild/github`; `hub-control > doctor-tasks` to `@deepbuild/otlp`; `admission > shared-runs` to `@deepbuild/checks-command`; `landing > rules`, `review-passes` and `session-memory` to `@deepbuild/checks-review`), and the emitted JavaScript the eight that survive type erasure, the literal dynamic imports in `shared-runs.js` and `rules.js` included. No computed import outside the extension host, nothing unresolved. The startup test passes: `@deepbuild/github` and `@deepbuild/otlp` are loaded at the ready line, the command and review providers are not. |
| `TWINS-RUN.txt` (`twins.test.mjs`) | 4 pass, exit 0: the control meets the boundary check, and each of the three twins is rejected with the `AC1:` message. |

No test was INCONCLUSIVE or BLOCKED.

## Not settled by the issue or the design

- **Which providers must stay lazy.** The base loads the forge and telemetry providers before ready: its core imports
  both statically, its composition imports the forge package, and its telemetry receiver loads the telemetry package
  at start on an installed hub (read from the source; the run does not say which importer loaded them). This
  suite holds only the command and review providers to lazy startup. If the owner means all four must be unloaded at
  ready, the startup test is too weak.
- **Where a contract's types live.** A core that imports a type from a provider package (`@deepbuild/github/types`,
  say) fails here, since it still names the provider in source. The criterion's "in source" was read that way.
- **What the core is.** `core.ts` and its reach, as the issue words it. Core packages outside that reach, and the hub
  files the core does not reach, are not judged.

## What this suite does not prove

- AC2 (forge refresh and delivery, the telemetry doctor, shared-run keys with controls and rubric coverage behave as
  before) and AC3 (independent review of loader and package roles) are not tested here.
- That the contracts are narrow, or that the outer composition supplies them, is not read: only that the core cannot
  reach the providers. A provider's code copied into a core file passes.
- Process and worker launches (`new Worker(url)`, `spawn`) are not followed, nor are aliased loaders such as
  `createRequire(...)` kept in a variable, `eval`, or third-party packages.
- The emitted check reads `dist/` as built. A `dist/` older than its source is not detected; build before running.
- Startup is read once, at the ready line, in a fresh home with no traffic. A provider loaded after ready by deferred
  start work, or under another configuration (safe mode, an installed hub at the real home, a spool to replay), is not
  read.
