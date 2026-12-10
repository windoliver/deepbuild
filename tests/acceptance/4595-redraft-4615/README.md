# Acceptance tests for #4595, redrafted for #4615: xatlas unwraps the chest as a .glb

A blind redraft of #4595's one criterion with binary glTF (.glb) meshes, written by a job that never saw an implementation of #4615. #4615 changes the `unwrap` kind's mesh, in and out, to .glb, so the first draft (`tests/acceptance/4595/`, which unwraps #1911's chest as a JSON mesh and plants its twin by editing the stub's JSON output) can no longer pass on a right program and is retired. This draft keeps the first draft's world and changes only the mesh. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4595: its scope and its one criterion. Issue #4615: the unwrap reads and writes .glb, uv1 as `TEXCOORD_1`, `unwrap.charts`'s checks unchanged.
- `docs/canvas-primitives.md`, the paragraphs "As built (#1911)" and "As built (#4595)".
- The owner's brief for this redraft: the .glb surface of the unwrap kind after #4615 (input and output `mesh` as `model/gltf-binary`, items are the default scene's nodes that place a mesh, the output adds `TEXCOORD_1` (FLOAT VEC2) and `_SOURCE`, the receipt unchanged, the kind's qualification fixture a one-plane .glb of two faces).
- The first draft, `tests/acceptance/4595/` (README, `helpers.ts`, the test, `twin/`), whose world, params, twin and failure pattern this draft keeps.
- `tests/acceptance/1911-redraft-4615/` (README, `glb.ts`, `fixtures.ts`): the chest as a .glb is imported from its `fixtures.ts`.
- `packages/jobs/README.md`, "What it may import": a tool reads only its own folder.
- Not read: `packages/jobs/unwrap/tool/*`, `packages/jobs/unwrap/xatlas/*`, any implementation of #4615, any pull request or diff.

## Criterion and file

| AC | File | Tests |
|---|---|---|
| AC1 | `ac1-xatlas-joins-and-passes.test.ts` | `deep install packages/jobs/unwrap` exits 0 and `deep_job {op: list}` lists `xatlas@1.0.0` for `unwrap`; `xatlas@1.0.0` on the chest .glb at `texel_density: 256`, `resolution: 1024` is `done` (every output check, so `unwrap.charts`, passed) with its `mesh` and `receipt` in the hub's evidence store |
| AC1 twin | the same file | a copy of the plug-in whose `xatlas@1.0.0` halves the chest's `TEXCOORD_1` joins `unwrap` and its chest run is `failed` by `unwrap.charts` with a texel density of 128 px/m against 256, storing nothing |

At the base (origin/main with #1911's redraft cherry-picked) the first test fails: `xatlas@1.0.0` still reads a JSON mesh, so its run on the chest .glb is refused ("the mesh isn't JSON"). The twin fails there too, at install: the base's qualification fixture is a JSON mesh, which the twin's entry can't read as a .glb (`BASE-FAILURE.txt`).

| File | Holds |
|---|---|
| `helpers.ts` | the world (a hub in a temp home, `deep mcp`, `deep install`), the chest run with `xatlas@1.0.0`, the planted copy, the proof |
| `twin/` | the planted copy's `index.ts` (`index.ts.fixture`) and its tool's entry (`twin.mjs.fixture`) |

## Run them

```sh
npm ci
node scripts/throttle.mjs build --wait 60 -- npm run build --workspaces
node scripts/throttle.mjs build --wait 60 -- cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4595-redraft-4615 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4595-redraft-4615/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that runs sandboxed plug-ins and job tools through the supervisor.
- **Needs:** a shell that may start the supervisor's sandbox, and `deep-evidence` built: without it the hub's parser fails and closes `deep install`'s connection.
- **Safety:**
  - Every folder is under `/tmp/dh4595r-*` and is removed after the file.
  - The hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder, and without the caller's `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`.
  - Every process this suite starts is stopped by its PID.
  - Nothing leaves 127.0.0.1, and no model is called.
- **The proof** is written to `$TMPDIR/deep-4595-redraft-4615-proof/`, one JSON file per test: the params, the tools listed for `unwrap`, the run's reply and whether each output is stored.

## The world (`helpers.ts`)

As the first draft opens it:

1. `deep hub run` in a temp home, with `DEEP_HUB_TEST_CONFIRM` naming a file that holds `confirmed`.
2. A `deep mcp` in a project folder, spoken to as an agent's MCP client (`deep_job`).
3. `deep install <plug-in>`, then `deep_job {op: 'list'}`.
4. `deep_job {op: 'run', kind: 'unwrap', tool: 'xatlas@1.0.0', params: '{"uv":"uv1","texel_density":256,"resolution":1024}', inputs: [{name: 'mesh', path}]}`, where `path` is `chest.glb`, written from `chestGlb()` of `../1911-redraft-4615/fixtures.ts` (a body box and a lid box in one primitive, 24 faces, one node `chest`).

An output is stored when its hash names a file in the store's layout, `evidence/<first 2 hex>/<rest>`, under the hub's root.

## The planted twin

`unwrapCopyWhoseXatlasHalvesTheChestsUvs()` makes a plug-in at test time:

- It copies `packages/jobs/unwrap` whole and keeps its `index.ts` as `right.ts`.
- Its new `index.ts` calls `right.ts` with a `deep` that drops any `xatlas@1.0.0` the right plug-in registers and registers `xatlas@1.0.0` as the stub's descriptor (`planar-unwrap@1.0.0`) with its entry changed.
- That entry, written into the stub's own folder, runs the stub's entry on the same request (stdin `{params, inputs: {mesh: base64}}`, stdout `{outputs: {name: base64}}` or `{refused}`). When the input .glb holds more than two faces (indices, or else `POSITION` count, ÷ 3, summed over every mesh's primitives) it halves every float of each `TEXCOORD_1` accessor in the output .glb's BIN chunk in place, keeping every other byte, the JSON chunk included. So the chest's charts read 128 px/m, and the kind's qualification fixture (one plane, two faces) gets the stub's bytes and the copy joins at install.
- The manifest lists `xatlas@1.0.0` in `job_tools` and is sealed with the extension host's `packageDigest`.

It is installed in a world of its own, in place of `packages/jobs/unwrap`, so it never meets the real `xatlas@1.0.0`.

## Choices where the brief left room

- **The stub is not required**, as in the first draft: the suite asks only for `xatlas@1.0.0`. The twin is built from the stub's descriptor and entry, which #1911's redraft keeps.
- **"Passes `unwrap.charts`"** is read from the hub's reply: a `done` run means every output check passed, and after #4615 that check reads the output .glb. The suite doesn't parse the stored mesh itself; #1911's redraft measures the .glb.
- **The twin's face count** reads the input .glb's accessor counts directly; the twin's entry imports nothing outside its folder, so it carries its own few lines of .glb reading rather than `../1911-redraft-4615/glb.ts`.
- **The halved accessor's `min`/`max`**, if the tool writes them, are left as they were, since the brief keeps every byte but the `TEXCOORD_1` floats.
- **`padding`** is left at the kind's default (4), and halving uv1 also halves the gaps; the twin's failure is matched on its texel density text alone, as the first draft's was.
- **Names**: the temp prefix `dh4595r-`, the twin's entry `deep-4595-redraft-twin.mjs` and its plan `deep-4595-redraft-twin.json`, and the proof folder differ from the first draft's so both suites can sit side by side.
