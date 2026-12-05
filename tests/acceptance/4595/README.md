# Acceptance tests for #4595: xatlas as a tool of the unwrap kind

These tests were written first and blind, by a job that never saw an implementation of #4595. None exists at the base (`9ed09eace`): `packages/jobs/unwrap` registers only `planar-unwrap@1.0.0`. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4595: its scope and its one criterion. It links no design section (`node scripts/design-section.mjs --issue 4595`).
- The owner's surface brief: the tool `xatlas@1.0.0` in the plug-in `deepbuild/unwrap`, registered for `unwrap` by `deep.registerJobTool` and listed in the manifest's `job_tools`, with the same JSON mesh input and `mesh` and `receipt` outputs as the stub.
- At the base, for surfaces only: `tests/acceptance/1911/` (its world, its planted tools, `meshes.ts`), `packages/jobs/unwrap` (the stub's run protocol, the check's density message, the kind's qualification fixture) and `packages/hub/src/jobs.ts` (a failed check's reply).

## Criterion and file

| AC | File | Tests |
|---|---|---|
| AC1 | `ac1-xatlas-joins-and-passes.test.ts` | `deep install packages/jobs/unwrap` exits 0 and `deep_job {op: list}` lists `xatlas@1.0.0` for `unwrap`; `xatlas@1.0.0` on the chest at `texel_density: 256`, `resolution: 1024` is `done` (every output check, so `unwrap.charts`, passed) with its `mesh` and `receipt` in the hub's evidence store |
| AC1 twin | the same file | a copy of the plug-in whose `xatlas@1.0.0` halves the chest's uv1 joins `unwrap` and its chest run is `failed` by `unwrap.charts` with a texel density of 128 px/m against 256, storing nothing |

At the base the first test fails: `xatlas@1.0.0` isn't listed for `unwrap` (`BASE-FAILURE.txt`).

| File | Holds |
|---|---|
| `helpers.ts` | the world (a hub in a temp home, `deep mcp`, `deep install`), the chest run with `xatlas@1.0.0`, the planted copy, the proof |
| `twin/` | the planted copy's `index.ts` (`index.ts.fixture`) and its tool's entry (`twin.mjs.fixture`) |

## Run them

```sh
npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4595 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4595/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that runs sandboxed plug-ins and job tools through the supervisor.
- **Needs:** a shell that may start the supervisor's sandbox, and `deep-evidence` built: without it the hub's parser fails and closes `deep install`'s connection.
- **Safety:**
  - Every folder is under `/tmp/dh4595-*` and is removed after the file.
  - The hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder, and without the caller's `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`.
  - Every process this suite starts is stopped by its PID.
  - Nothing leaves 127.0.0.1, and no model is called.
- **The proof** is written to `$TMPDIR/deep-4595-proof/`, one JSON file per test: the params, the tools listed for `unwrap`, the run's reply and whether each output is stored.

## The world (`helpers.ts`)

As #1911's suite opens it, with the plug-in folder as an argument and no tool required beyond `xatlas@1.0.0`:

1. `deep hub run` in a temp home, with `DEEP_HUB_TEST_CONFIRM` naming a file that holds `confirmed`.
2. A `deep mcp` in a project folder, spoken to as an agent's MCP client (`deep_job`).
3. `deep install <plug-in>`, then `deep_job {op: 'list'}`.
4. `deep_job {op: 'run', kind: 'unwrap', tool: 'xatlas@1.0.0', params: '{"uv":"uv1","texel_density":256,"resolution":1024}', inputs: [{name: 'mesh', path}]}` with #1911's `chest()`.

An output is stored when its hash names a file in the store's layout, `evidence/<first 2 hex>/<rest>`, under the hub's root.

## The planted twin

`unwrapCopyWhoseXatlasHalvesTheChestsUvs()` makes a plug-in at test time:

- It copies `packages/jobs/unwrap` whole and keeps its `index.ts` as `right.ts`.
- Its new `index.ts` calls `right.ts` with a `deep` that drops any `xatlas@1.0.0` the right plug-in registers and registers `xatlas@1.0.0` as the stub's descriptor with its entry changed.
- That entry runs the stub's entry on the same request. On a mesh of more than two faces it halves every uv1 coordinate, so the chest's charts read 128 px/m. The kind's qualification fixture (one plane, two faces) gets the stub's bytes, so the copy joins at install.
- The manifest lists `xatlas@1.0.0` in `job_tools` and is sealed with the extension host's `packageDigest`.

It is installed in a world of its own, in place of `packages/jobs/unwrap`, so it never meets the real `xatlas@1.0.0`.

## Choices where the brief left room

- **The stub is not required.** The issue's title says "in place of the planar stub"; this suite asks only for `xatlas@1.0.0`, so it neither requires nor forbids `planar-unwrap@1.0.0`. The twin is built from the stub's descriptor and entry, which #1911's suite keeps.
- **"Passes `unwrap.charts`"** is read from the hub's reply: a `done` run means every output check passed. This suite doesn't measure the charts itself; #1911's suite covers the check.
- **`padding`** is left at the kind's default (4).
