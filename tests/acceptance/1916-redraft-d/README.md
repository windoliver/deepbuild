# #1916 AC2, blind redraft D

AC2 (`#1916.6c477da2`): "With the asset-tools plug-in off, a check input naming asset.import is BLOCKED, naming the plug-in, never PASS; with it on, a converted .glb's outside imports run headless and are parsed; and a planted build that registers asset.import in a canvas module runs it with the plug-in off and fails, naming the kind."

Written against base `6a7effecc9` and run at `33ab8f9383`. That commit fixes the qualification `rows` matcher, which at `6a7effecc9` compared canonical bytes by identity, so no tool passed convert's fixtures. Base `6a7effecc9` added qualification fixtures with `rows` to `convert`. The earlier drafts planted a convert tool that takes any params and answers OBJ only, so `deep install` refused it at the gltf, stl, ply and fbx fixtures. This draft's stand-in convert tool declares `{type: object, properties: {from: {enum: [stl]}}, required: [from], additionalProperties: true}`. Objects are closed by default, so the schema says `additionalProperties: true`. The tool therefore runs on `stl-bracket` alone, and it answers that fixture truthfully: a .glb of the STL's two triangles, plus a receipt with one `{path, kind: object, state: kept, why}` row.

## What was read

- Issue #1916: its Scope, Fields and AC2.
- `docs/canvas-primitives.md`: the Asset job section with its "As built" paragraphs for #1916, #1984 and #1985, and the Check input section. `node scripts/design-section.mjs --issue 1916` printed nothing because the issue is closed and the open-issues list doesn't hold it.
- Surfaces:
  - `packages/jobs/asset-tools/index.ts`: convert, import.headless, the asset.import check and `CONVERT_FIXTURES`.
  - `packages/jobs/asset-tools/check/outside.mjs`.
  - `packages/extension-host/src/jobs.ts` (`qualify`, the runner call) and `job-kinds.ts` (`toolOf`).
  - `packages/hub/src/kinds.ts` (the asset.import route) and `packages/hub/src/jobs.ts` (deep_job's answers).
  - `crates/deep-show/src/verdict.rs`, plus the `test-asset-import-in-canvas` feature in `crates/deep-show/Cargo.toml`.
  - `tests/acceptance/1984-redraft-a/helpers.ts` and `tests/acceptance/550/helpers.ts`, for how a hub world and a `deep-show run` verdict are driven.

## Criterion to file

| Part of AC2 | File | Surface |
| --- | --- | --- |
| Plug-in off: a check input naming asset.import is BLOCKED naming deepbuild/asset-tools, never PASS | `ac2-plugin-off.test.ts` | `deep-show run`: an agent's `deep_show` of a board, then `verdict` on a claim whose one requirement's check input is `{kind: asset.import}`. The row must be `BLOCKED` with `{code: module_missing, kind: asset.import, plugin: deepbuild/asset-tools}`, and the claim must not be PASS. |
| Plug-in on: a converted .glb's outside imports run headless and are parsed | `ac2-plugin-on.test.ts` | A real hub (temp HOME, `deep hub run`, `deep mcp`, `deep install packages/jobs/asset-tools`) with a stand-in runner on 127.0.0.1. Its plug-in joins one convert tool and two `import.headless` tools at `run {url}`. Steps: deep_job `convert` takes the seeded STL by hash and gives a .glb. deep_job `import.headless` runs on that .glb on the runner and passes `asset.import` when the report's counts match the file. When an importer reports one triangle fewer, the job fails `asset.import`, naming triangles and the importer. |
| Planted build: asset.import registered in a canvas module runs with the plug-in off and fails, naming the kind | `ac2-plugin-off.test.ts`, run on the planted build | `DEEP_1916D_SHOW_FEATURES=full,test-asset-import-in-canvas` builds deep-show with the canvas's own asset.import, which runs and is not BLOCKED, so the test fails naming asset.import (TWINS-RUN.txt). |

## How to run

Build first: `npm ci`, `scripts/lease npm run build --workspaces`, `scripts/lease cargo build --locked -p deep-hook -p deep-evidence`. Then run:

```
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1916-redraft-d --no-file-parallelism --testTimeout=3600000
```

The twin uses the same command with `DEEP_1916D_SHOW_FEATURES=full,test-asset-import-in-canvas` and `ac2-plugin-off.test.ts` as the filter. `CARGO_TARGET_DIR` is read when set. The off test builds deep-show itself with `cargo build --locked -p deep-show --features <set>`.

## Choices where the issue left room

- "A check input naming asset.import" is the canvas's Check input on a claim's requirement, judged by `deep-show`'s `verdict`. That is the surface the planted build changes, so the off test and its twin read the same row. The hub's definition route (`{kind: asset.import, tool, files}` in a drafted check) needs a session, a task and a claim. It isn't driven here.
- "Outside imports run headless and are parsed" goes through `import.headless`, whose output check is `asset.import`. The runner and its tools are stand-ins in the test process, because the private runner lies outside the public repo. They answer truthfully: the convert tool reads the STL (millimetres, +Z up) into a .glb in metres with +Y up, and the importer counts the .glb's meshes, triangles, materials, skins and animations. "Parsed" is shown by the miscounting importer: a check that never read the report would pass it.
- The plug-in-on test uses no planted build. Its wrong program is the miscounting importer inside the test.
