# Blind redraft A of #1916 criterion 2's import sentence: a converted .glb's outside imports run headless and are parsed

Written blind by a job that saw only issue #1916, its design sections and the base commit (`d80cb4477`). No implementation of #1916 exists there: asset-tools registers no job kind `convert` or `import.headless` and no check `asset.import`, so both tests fail at the base (BASE-FAILURE.txt). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

This folder covers one sentence of criterion 2 (`#1916.6c477da2`): "with it on, a converted .glb's outside imports run headless and are parsed". The criterion's other two sentences (the plug-in off, and the planted canvas build) are not tested here.

## What was read

- Issue #1916 (`gh issue view 1916`): scope, fields, the three criteria and the Proof line. The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `docs/canvas-primitives.md` "Check input: asset kinds" (asset.import is the asset-tools extension's, registered through `deep.registerCheck`; asset checks run headless as runner jobs; importers' headless imports are "each parsed rather than trusted for its exit code") and the export section naming the free headless imports as asset.import; `docs/technical-design.md`'s rows on game-engine import checks (free headless importers, outside tools only through private runners kept outside the public repo).
- The owner's surface brief for this redraft: the job kinds `convert` and `import.headless`, both `runner: true` in `deepbuild/asset-tools`; convert's inbound params `{from, to: "glb"}`, its input `file`, its outputs `mesh`, `fbx` and `receipt`, a tool naming the outputs it writes, and the output check `convert.glb`; import.headless's input `file` (a .glb), its outputs `report` (`{importer, meshes: [{name, triangles}], materials, skins, animations, errors, warnings}`) and `log`, and its output check `asset.import`, which fails naming each error line in the log (`Error`, `ERROR` or `Traceback`), each `errors` entry, and each count that differs from asset-tools' own .glb reader, naming the count and both values.
- At the base, for surfaces only: `tests/acceptance/444` (the world: a hub, `deep mcp`, `deep install`, `deep_job` runs, a runner stand-in joined at `run {url}` with `host` in the plug-in's `job_tools`), `tests/acceptance/1924` (a file seeded in the evidence store before the hub starts; a hosted call's body `{params, inputs: {name: base64}}` and its answer `{outputs: {name: base64}}`), `tests/acceptance/1914` (the .glb layout); `packages/hub/src/jobs.ts` (the runner BLOCKED reply, off-machine inputs by hash only, the send gate that asks only for an agent's file, output checks run before anything is kept, the `failed` reply with `check` and `reason`), `packages/extension-host/src/jobs.ts` and `job-kinds.ts` (a tool at `run {url}`, its host from the manifest, `outputs` a tool writes, a runner kind with no fixtures), `packages/evidence/src/index.ts` (`send` asks only for origin `agent` when the way is `job`), `packages/jobs/asset-tools` (the `render` kind's `runner: true`).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC2 | `#1916.6c477da2` | `ac2-converted-imports.test.ts` | **the right program:** deck.obj (a 5 × 4 grid, 40 triangles) is converted to .glb on `outside-convert@1.0.0` through the runner stand-in, then imported headless on two free outside importers, `free-importer-a@1.0.0` and `free-importer-b@2.3.1`, each through `import.headless`: each run is done, the runner got the converted .glb's bytes once per importer, and the evidence store holds each report and log exactly as the importer wrote them. **The twin:** three planted importers answer success: `importer-error-line@1.0.0` writes an `ERROR:` line in its log, `importer-error-entry@1.0.0` lists an error in its report, `importer-wrong-count@1.0.0` reports 38 triangles for the .glb's 40; each run is `failed` with `check: "asset.import"`, its reason naming that line, that error, or the triangle count with both 40 and 38, and keeps no output |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install`), your source file seeded in the evidence store, `deep_job` runs, stored outputs, the runner stand-in and its plug-in, the OBJ grid, the stand-in's .glb writer and the importer stand-in's reading of a .glb |
| `ac2-converted-imports.test.ts` | the two tests above and the runner stand-in's answers |

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1916-redraft-a --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1916-redraft-a/tsconfig.json
```

`lane.json` runs the folder alone: its file starts a real hub that loads asset-tools and a plug-in, so it shares the sandbox log stream. Every folder is under `/tmp/dh1916a-*` and removed after the file; every process it starts is stopped by its PID; the runner stand-in is an HTTP server of the test process on 127.0.0.1, closed after the file. Nothing leaves 127.0.0.1 and no model is called.

## The world

One hub for the file, opened by the first test and reused by the second. Before the hub starts, the source file `deck.obj` is put in its evidence store by a writer connected as you (`{role: "you", via: "drop"}`), so its send to the runner needs no ask (a file leaves for a job without one unless an agent put it there). Then `deep install packages/jobs/asset-tools`; `deep_job {op: "list"}` must list `convert` and `import.headless` from `deepbuild/asset-tools`; the runner stand-in starts; and the plug-in `test/runner-stand-in` installs, joining through `deep.registerJobTool` the convert tool and the five importer tools, each at `run {url}` on the stand-in (`/convert`, `/import/<tool>`), its manifest's `job_tools` naming the stand-in's `127.0.0.1:<port>` as each tool's host. The stand-in answers `GET /report` with `{weights: [], capabilities: [every tool]}` and each `POST` with `{outputs: {name: base64}}`.

## Choices where the brief left room

1. **The surface.** The sentence is tested through `deep_job` runs of `import.headless`, the job kind whose output check is asset.import: the smallest real surface the brief names. The definition-check route (`{kind: "asset.import", tool, files}`) is not used: it runs the same job per file, and reaching it needs a task definition and a claim on top of this world.
2. **"Imports", plural.** Read as one import per free outside importer: two honest importers each import the one converted .glb.
3. **"Parsed".** The right program's runs are done only if asset.import passes them, and the twin shows the check reads the log and the report rather than the answer's success: an importer that answers 200 with an error line, an error entry or a wrong count is failed by asset.import, naming it.
4. **One plug-in for every runner tool,** the honest and the planted importers together, installed once; each importer's behaviour is chosen by its path on the stand-in.
5. **Params.** Convert is `{from: "obj", to: "glb"}`; import.headless takes `{}` (the brief names no params for it). Each tool's own params schema is `{type: "object"}`. The convert tool names its outputs `["mesh", "receipt"]`; the importer tools name none, so they write every declared output (`report`, `log`). No tool declares `needs`: the stand-in holds every tool, and the brief names no capability.
6. **Counts.** The converted .glb holds one mesh `deck` of 40 triangles, one material, no skin and no animation. The report's `materials`, `skins` and `animations` are numbers; `meshes` is `[{name, triangles}]`. The wrong-count twin changes only the triangles; its reason must hold the word `triangles` and the numbers 40 and 38 as whole words.
7. **The error line.** The planted line is `ERROR: mesh deck: index 9001 is past the vertex buffer (planted e7c1)`; the reason must hold its text after `ERROR: ` (so quoting the line whole or without its tag both count).
8. **No canvas build and no runner kept outside the repo** are needed for this sentence; the runner is the stand-in above. Nothing here moves kinds between packages, so the `simplify` holder (`deepbuild/engine`) doesn't arise.

## What wasn't used

The planted deep-show build (`test-asset-import-in-canvas`), the plug-in-off route and `host.runCheck` (the criterion's other sentences); `fbx` and MaterialX converts; `preview` and `bake.occlusion`; the budgets (criterion 3); the chest.
