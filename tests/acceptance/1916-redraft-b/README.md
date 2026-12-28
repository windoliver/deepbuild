# Blind redraft B for #1916 criterion 2: a converted .glb's outside imports, run headless and parsed

Written blind, at base commit `d80cb4477`, from issue #1916, the design and the base code only, by a job that never
saw an implementation of #1916, a diff of one, `tests/acceptance/1916/`, or any other branch, worktree or pull
request. It redrafts one sentence of criterion 2 (design: Dogfooding). The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to another blind redraft.

## What was read

- Issue #1916 (`gh issue view 1916`): Scope, Fields, the three criteria, Proof.
- `AGENTS.md`, its Proof section above all.
- Design (`node scripts/design-section.mjs --issue 1916`): `docs/canvas-primitives.md` "Asset job" and its "As built"
  notes, "Asset job: modeling, simulation and render kinds" (#444's runner kinds), "Check input: asset kinds" (asset
  checks "run headless as runner jobs on the files an export or a generation job wrote: ... free outside importers'
  headless imports, each parsed rather than trusted for its exit code").
- The owner's surface brief for #1916 (the kinds `convert` and `import.headless`, `runner: true`, their inputs and
  outputs, and the check kind `asset.import` as `import.headless`'s output check).
- At the base, for surfaces only: `packages/hub/src/jobs.ts` (deep_job's run: `done` with outputs by hash, `failed`
  with `check` and `reason` naming each output check failure, an off-machine tool's inputs only by hash, the send
  gate), `packages/extension-host/src/{job-kinds.ts,jobs.ts}` (`run {url}` on the host the manifest names, the POST
  of `{params, inputs}` answered `{outputs}` in base64, a runner kind refusing a tool that runs on this machine, a
  tool's `outputs`), `packages/evidence/src/index.ts` (origin from the writer's connection; a file you chose leaves for
  a job without an ask), `packages/hub/src/core.ts` (job outputs kept with origin deepbuild),
  `packages/jobs/asset-tools` (the plug-in these kinds join).
- Suites, copied and adapted, never imported: `444` (the hub world, `deep_job` over `deep mcp`, the runner stand-in
  joined at `run {url}`), `1914` (a planted package's digest), `1924` (a file seeded in the store before the hub
  starts).

## Criterion and file

The ID is `#1916.` and the first 8 hex digits of SHA-256 of the checkbox's text after `- [ ] `, trimmed, white space
collapsed.

| AC | ID | File | Tests |
|---|---|---|---|
| AC2 (its sentence "With it on, a converted .glb's outside imports run headless and are parsed") | `#1916.6c477da2` | `ac2-imports.test.ts` | two importers import the converted .glb; the twin: planted importers that exit cleanly yet log error lines, or report an error and a wrong triangle count |

## The world (`helpers.ts`, `assets.ts`)

One real hub (`deep hub run`) in a temp home under `/tmp/dh1916b-*`, with `DEEP_HUB_TEST_CONFIRM`, and its own
`deep mcp` for every `deep_job` call. Before the hub starts, the source file, a two-part OBJ (a crate of 12 triangles
and a roof of 6, two materials), is put in its evidence store as a file you chose (`role: you, via: picker`).
`packages/jobs/asset-tools` is installed with `deep install`. The private runner is a stand-in: an HTTP server of the
test process on 127.0.0.1, joined by a plug-in built in the temp folder (`test/private-runner`) whose tools run at
`run {url}` on that host, its manifest naming the host: `outside-modeler@1.0.0` for `convert` (it parses the OBJ and
writes a binary glTF 2.0 with one mesh, node and material each, outputs `mesh` and `receipt`), and
`free-importer@1.0.0` and `second-importer@2.1.0` for `import.headless` (each reads the .glb it is sent and answers
`report` as `{importer, meshes: [{name, triangles}], materials, skins, animations, errors, warnings}` and `log` as its
text, outputs `report` and `log`).

1. `convert {from: obj, to: glb}` on the chosen file's hash is `done`; the runner was sent that file, and the kept
   `mesh` is what it wrote.
2. `import.headless` (params `{}`) on the converted .glb's hash, on each importer, is `done`; each importer was sent
   that .glb, and its `report` and `log` are kept by hash as it wrote them.
3. The twin: a second plug-in (`test/planted-importers`) on a second stand-in. `error-log-importer@1.0.0` reports
   the true counts and answers 200 (a clean exit), its log holding an `ERROR`, an `Error` and a `Traceback` line;
   `miscount-importer@1.0.0` has a clean log, a report listing an import error and its roof 7 triangles over the
   truth (25 in total where the .glb holds 18). Each run is `failed` with `check: asset.import`, its reason naming
   each error line, the errors entry, `triangles` with 18 and 25; nothing either wrote is kept.

A wrong program each test catches: `import.headless` or `convert` missing, or a runner tool for them refused (both
tests); an `asset.import` that trusts the exit code or never runs, so the planted imports come back `done` (the
twin); an `asset.import` that fails honest imports, or a hub that sends another file than the converted .glb (the
first test).

## Run them

macOS, the repo's Node (24.22.0) first on `PATH`:

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
npm ci
npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo build --locked -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1916-redraft-b --testTimeout=1800000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1916-redraft-b/tsconfig.json
```

The folder runs alone (`lane.json`): the hub starts sandboxed plug-ins through the supervisor. Every process the
suite starts is stopped by its PID after the file, and its temp folders removed. Nothing leaves 127.0.0.1, and no
model is called.

## Choices where the brief left room

- **One sentence only.** The plug-in-off BLOCKED and the planted canvas build are other parts of criterion 2 and
  aren't drafted here.
- **The surface:** `deep_job` runs of `convert` and `import.headless`, the smallest real surface on which an import
  runs headless and its output check parses it. The definition-check route (`{kind: asset.import, tool, files}`) is
  not used: it adds the check-run path and nothing this sentence needs.
- **"Outside imports", plural:** two importer tools on the runner, each a `name@version` of `import.headless`.
- **The source file** is seeded as a file you chose, so it leaves for the runner without a send ask (#1924's gate is
  not under test here); the converted .glb is a job output, which leaves without one too.
- **Params:** `convert {from: obj, to: glb}`; `import.headless` `{}`, since the brief names no params for it.
- **Tool descriptors:** params schema `{type: object}`, `qualification: {}`, no `needs`, `outputs` naming what each
  tool writes. If the implementation gives `convert` or `import.headless` qualification fixtures, the stand-ins answer
  them as they answer any call: a real OBJ conversion and an honest reading of the .glb.
- **Counts:** one primitive per mesh and no instancing, so meshes (2), triangles in total (18), materials (2), skins
  (0) and animations (0) read the same however a reader counts them. The twin miscounts triangles only.
- **Simplify's holder:** the brief notes that `deepbuild/engine` holds `simplify`, so where the issue says "the
  asset-tools plug-in" for simplify, the engine package is the holder. That concerns criterion 1, not drafted here.
- **The world proved on the base:** a probe, run once in the base run and then deleted, joined a tool built the same
  way to the base's runner kind `render` and ran it on the seeded file to `done` (BASE-FAILURE.txt).

## What wasn't used

The 1916 acceptance folder, the definition-check route, `deep-show` and the canvas plant, the budgets task, and any
outside tool: none is installed on this Mac, and the stand-ins are the runner.
