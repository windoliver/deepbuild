# Blind redraft C of #1916 AC2: asset.import BLOCKED with its plug-in off, parsed with it on, against a planted canvas build

Written blind by a job that saw only issue #1916, its design sections and the base commit `6a7effecc9`, then run at `33ab8f9383`, which fixes one line of the qualification `rows` matcher (at `6a7effecc9` it compared canonical bytes by identity, so no tool could list a fixture's rows). The first draft (`tests/acceptance/1916/`) and redrafts A and B were not read. Those drafts planted a convert tool whose params schema took every format and that answered OBJ alone; since #1985, `convert` holds a qualification fixture per format with the `rows` its receipt must list, a tool runs at `deep install` on each fixture its own params schema takes, so their install was refused. This redraft plants a convert tool that declares the one format it reads (STL) and answers that format's fixture truthfully. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

## What was read

- Issue #1916 (`gh issue view 1916`): scope, fields, the three criteria and the Proof line. AC2 is the second checkbox, `#1916.6c477da2`.
- `AGENTS.md`, its Proof section above all. `node scripts/design-section.mjs --issue 1916` prints nothing for a closed issue, so the design was read in place: `docs/canvas-primitives.md` "Asset job" with its "As built" paragraphs for #1916 (asset-tools registers `convert`, `preview`, `bake.occlusion` and `import.headless`, each `runner: true`; `import.headless` writes the importer's `report` `{importer, meshes: [{name, triangles}], materials, skins, animations, errors, warnings}` and `log`; `asset.import` fails on each log line holding `Error`, `ERROR` or `Traceback`, each reported error, and each count that differs from its own .glb reader's; a document check naming `asset.import` is the canvas's BLOCKED `module_missing` with `plugin: deepbuild/asset-tools`; deep-show's feature `test-asset-import-in-canvas` plants it in the build's first canvas module), #1984 and #1985 (`convert`'s per-format qualification fixtures and their `rows`).
- At the base, for surfaces only: `packages/jobs/asset-tools/index.ts` (`convert`, `import.headless`, `CONVERT_FIXTURES`), `packages/jobs/asset-tools/check/outside.mjs`, `packages/extension-host/src/jobs.ts` (`qualify`, `hostCall`, `outputsOf`), `packages/extension-host/src/job-kinds.ts` (`toolOf`, `takes`), `packages/extension-host/src/digest.ts`, `packages/hub/src/jobs.ts` (the runner's send gate and answers), `packages/hub/src/kinds.ts` (the definition route), `crates/deep-show/src/verdict.rs` (`PLUGIN_CHECK_KINDS`), `crates/deep-canvas/src/registry/mod.rs` (the plant), `packages/jobs/speech` (a plug-in whose tools run at `run {url}`), `tests/acceptance/1984-redraft-a/helpers.ts` (the hub world) and `tests/acceptance/403/helpers.ts` (the `deep-show run` scenario with claims and requirements).

## Criterion and files

| AC | ID | Sentence | File | Test |
|---|---|---|---|---|
| AC2 | `#1916.6c477da2` | "With the asset-tools plug-in off, a check input naming asset.import is BLOCKED, naming the plug-in, never PASS" | `ac2-check-input-blocked.test.ts` | `deep-show` (default build, no plug-in): a claim on a board whose requirement's check input is `{kind: "asset.import"}`; the `verdict` row is `BLOCKED` with exactly one `module_missing` for `asset.import`, whose `plugin` is `deepbuild/asset-tools`, and the claim isn't `PASS` |
| AC2 | `#1916.6c477da2` | "with it on, a converted .glb's outside imports run headless and are parsed" | `ac2-imports-parsed.test.ts` | a real hub with asset-tools and a stand-in runner's plug-in installed: `chest.stl` (a 400 × 200 × 100 mm box, 12 triangles) converts on `stl-in@1.0.0` to a .glb (`done`); that .glb imports on `glb-import@1.0.0` (`done`, its `report` and `log` kept); the same .glb on `glb-import-drops-one@1.0.0`, which reports 11 triangles, is `failed` naming `asset.import` and `triangles` |
| AC2 | `#1916.6c477da2` | "and a planted build that registers asset.import in a canvas module runs it with the plug-in off and fails, naming the kind" | `ac2-check-input-blocked.test.ts` under `PLANT_1916C=asset-import-in-canvas` | the same test on `deep-show` built with `test-asset-import-in-canvas` fails, its message naming `asset.import` (`TWINS-RUN.txt`) |

| File | Holds |
|---|---|
| `helpers.ts` | the `deep-show` build (through `scripts/lease`, into `$CARGO_TARGET_DIR` or the checkout's `target`) and its `run`; the hub world (temp HOME, your file seeded in the evidence store with a license, `deep hub run`, `deep mcp`, `deep install` of asset-tools and of the stand-in runner's plug-in), `deep_job`, every process stopped by its PID |
| `BASE-RUN.txt`, `TWINS-RUN.txt` | both tests passing at `33ab8f9383`; the check-input test failing on the planted build, naming `asset.import` |
| `runner.mjs` | the stand-in private runner on 127.0.0.1: `stl-in@1.0.0` (ASCII STL to .glb, mm to m, +Z up to +Y up, one node named by the solid, a receipt with one `kept` `object` row), `glb-import@1.0.0` (reads the .glb's own meshes, triangles, materials, skins and animations into the report) and `glb-import-drops-one@1.0.0` (the same, one triangle short) |

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
CARGO_TARGET_DIR=<checkout>/target scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1916-redraft-c --no-file-parallelism --testTimeout=3600000
PLANT_1916C=asset-import-in-canvas NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1916-redraft-c --no-file-parallelism --testTimeout=3600000 ac2-check-input-blocked
node node_modules/typescript/bin/tsc -p tests/acceptance/1916-redraft-c/tsconfig.json
```

`lane.json` runs the folder alone: one file builds `deep-show` into the shared cargo target, the other starts a real hub and a runner on 127.0.0.1. Temp folders are `/tmp/dh1916c-*`, removed after each file. No model is called and nothing leaves the machine.

## Choices where the issue left room

1. **Plug-in off, on the canvas's surface.** "A check input" is the canvas's term (Check input), and the planted build in the same sentence is a canvas build, so the BLOCKED clause is tested where the plant can reach it: a claim's requirement in `deep-show`, which holds no plug-in. The hub's definition route (`asset.import` from a definition, BLOCKED naming the plug-in when it is off) isn't driven: it needs a drafted definition and a session's stop, which no surface here starts without an agent.
2. **Plug-in on, through `import.headless`.** asset-tools runs `asset.import` as `import.headless`'s output check on the importer's report and log, so a `done` import is one the plug-in parsed. That it parses rather than passes anything is shown by the importer one triangle short, which must fail naming `triangles`.
3. **"A converted .glb"** is the convert's own output, run first in the same world on the runner, never a .glb the test writes.
4. **The stand-in convert tool** declares `params {from: {enum: ["stl"]}, additionalProperties: true}` (a schema's object is closed unless it says so), so `deep install` runs it on `stl-bracket` alone, and it lists one `object` row for the solid it reads, as that fixture's `rows` ask. STL is read as ASCII only.
5. **The planted twin** is chosen by `PLANT_1916C=asset-import-in-canvas`, which builds `deep-show` with `test-asset-import-in-canvas`; nothing else changes.
