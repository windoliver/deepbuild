# Acceptance tests for #1985: convert-in guards on side files, units and contents

Written blind by a job that saw only issue #1985, its design section and the base commit (`1dd40ad06a`). No implementation of #1985 exists there: convert's params take no `expect` or `units`, it declares no qualification fixture, and a side file named by a URI that leaves the folder is converted like any other. Four tests fail at the base (BASE-FAILURE.txt). Two pass there: the in-folder texture's key (the base already keys side inputs by hash) and the five contents rows (the private runner outside the repo, changed on Dec 7, already writes `contents`). Their twins fail them (TWINS-RUN.txt). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1985 (`gh issue view 1985`): scope, the three criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `node scripts/design-section.mjs --issue 1985` (Device gate, capture and export: a convert job brings OBJ, STL and the rest in as glTF; outside tools run only as your own installs, through private runners kept outside the public repo).
- The owner's surface brief: `convert` is `runner: true`, its tools run only at `run {url}` and take files only by hash; a convert's side files are its input `side` (many), with params `side: [uri]` in the same order; the private runner's tools and their default units; a tool joins a kind at `deep install` only after the kind's qualification fixtures its params take.
- At the base, for surfaces only: `tests/acceptance/1984-redraft-a` (the world, the private runner, the BLOCKED reasons, the .glb reader), `tests/acceptance/1916-redraft-a` and `tests/acceptance/1916/helpers.ts` (a stand-in tool joined to `convert` by a plug-in at `run {url}`), `packages/jobs/asset-tools/index.ts` (convert's params, inputs and its check `convert.glb`), `packages/extension-host/src/jobs.ts` `qualify` and `job-kinds.ts`, `packages/hub/src/jobs.ts` for the answer's shape (`status`, `check`, `reason`, `outputs`, `receipt: {key, cache, inputs}`), `docs/canvas-primitives.md`. Outside the repo, the private runner's `README.md`, `serve.mjs`, `tools.mjs` and `plugin.mjs` for its contract.

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1985.18e8876f` | `ac1-side-files.test.ts` | a .gltf whose image URI is `../outside.png`, one with `/tmp/outside.png` and one with `file:///etc/hosts`, each given its side file under that URI, converted on `gltf-decode@1.0.0`: each fails, its reason naming the URI; no mesh is answered and no .glb lands in the evidence store; and no converter is sent a side file named by that URI. A .gltf whose image is `textures/panel.png` converts to a .glb holding the texture's bytes, its hash in the receipt's inputs; with one byte of the texture changed it converts again: a new key, `cache: miss`, the changed hash in the inputs, and an asset holding the changed texture and not the first |
| AC2 | `#1985.41b6bd17` | `ac2-units.test.ts` | a binary STL box of 4.7244 × 1 × 0.25 units (a 120 mm bracket drawn in inches) converted on `mesh-import@5.3.0` with `expect: {size: 0.12}` and default units fails with `check: "convert.units"`, its reason naming `0.0047… m`, `0.12 m` and inches, with no mesh and no new .glb; the same file with `units: "in"` is done, its .glb's largest world extent 0.12 m within 1e-6 relative |
| AC3 | `#1985.623e2f0d` | `ac3-contents.test.ts` | `handle.obj` (mesh `handle`, MTL materials `steel` and `rubber`, texture `grip.png`, a B-spline `curv` in object `rail`) converted on `mesh-import@5.3.0`: done; its receipt's `contents` has five rows, one per path; one row is dropped, the curve, with a `why`; `handle`, `steel`, `rubber` and `grip.png` each have one kept row. A stub tool `stub-reader@1.0.0` (params take `from: obj` only) whose reading leaves the curve out is refused at `deep install`: qualification ran it on an OBJ fixture holding a `curv`, the refusal names the qualification at a fixture and the curve's name in that fixture, and `convert` doesn't list the stub |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and the private runner's plug-in), your files seeded in the evidence store with a license, the private runner started and stopped by its PID behind a recording proxy on 127.0.0.1, a stand-in tool's plug-in, `deep_job` convert runs, stored outputs and the BLOCKED reasons |
| `fixtures.ts` | the .gltf, PNG, STL, OBJ and MTL writers, and a reading of an OBJ's entries used by the stub and the twins |
| `gltf.ts` | a .glb reader: world-space triangle corners, the largest extent, the embedded images |
| `twins.ts` | the planted converters, selected by `PLANT_1985`, and the stub's reading that leaves the curve out |

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1985 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1985/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub, installs asset-tools and the private runner's plug-in, and starts the private runner. Every folder is under `/tmp/dh1985-*` and removed after the file; every process it starts is stopped by its PID; the proxy is a server of the test process on 127.0.0.1. Nothing leaves the machine and no model is called.

## The twins

`PLANT_1985=<twin>` puts a planted converter in place of the honest tool for the test's own source files (a call carrying any other file, such as a qualification fixture, still reaches the honest tool):

| Twin | Stands in for | Does | The test it fails |
|---|---|---|---|
| `resolves-parent` | `gltf-decode@1.0.0` | resolves each side URI against a folder of its own, writing and reading `../outside.png` one level above it, and writes the asset | AC1, the three URIs |
| `texture-out-of-key` | `gltf-decode@1.0.0` | keys its answers by the .gltf's hash alone and answers the first asset again after the texture's byte change | AC1, the in-folder texture |
| `rescales-silently` | `mesh-import@5.3.0` | drops `expect` and `units`, converts, then scales the scene to `expect.size` under a new root node | AC2, the default units |
| `reading-without-curve` | `mesh-import@5.3.0` | converts, then writes a receipt whose `contents` lists every entry but the curve | AC3, the five rows |

The stub of AC3's second test is the same reading, joined as its own tool. TWINS-RUN.txt holds the runs.

## The world

One hub per file. Before it starts, the file's sources are put in its evidence store by a writer connected as you (`{role: "you", via: "drop"}`) with a license, so their sends to the runner need no ask. Then `deep install packages/jobs/asset-tools`; the private runner starts (`node serve.mjs`, its `listening <url>` line read) and its `GET /report` gives the tools it holds; a proxy on 127.0.0.1 records each call (path, params, the hashes of the file and side inputs) and forwards it; `node plugin.mjs <proxy url> <folder>` writes the runner's plug-in, so the hub reaches every tool through the proxy, and `deep install <folder>` installs it. A test whose tool the runner doesn't hold throws `BLOCKED: the private runner … doesn't hold <tool>`, never `PASS`.

## Choices where the issue left room

1. **"Fail the convert job"** for a URI that leaves the folder: the answer's `status` is `failed` or `refused` (a refusal before anything runs is a failed job too), its `reason` holding the URI as written.
2. **"With no file outside the input's folder opened"**: a runner tool takes files only by hash, so the hub opens no path; what could open one is the converter, which lays side files out under their URIs. The test reads it as: no converter call carries a side file named by that URI. Each such source is given its side file under the leaving URI, so a convert can't fail it merely for a missing image.
3. **The absolute URI** is `/tmp/outside.png`; the `file:` side file holds a stand-in line, never the machine's `/etc/hosts`.
4. **"Changing one byte"** flips the last byte of the PNG's `tEXt` note, leaving its CRC as it was: one byte differs, which a converter that keeps images as they came carries through. **"Changes the job key"**: `receipt.key` differs between the runs, `receipt.cache` is `miss`, `receipt.inputs` holds the new texture's hash, and the second asset holds the changed bytes and not the first.
5. **The bracket** is a box whose largest extent is 120 ÷ 25.4 = 4.72441 units (the issue's 4.724 rounded), so `units: in` makes it 0.12 m within 1e-6. `expect` is `{size: 0.12}` with the axis left to its default (largest), and the second run keeps it.
6. **"Naming 0.0047 m against 0.12 m and inches"**: the reason holds `0.0047…` followed by `m`, `0.12` followed by `m`, and inches as `inch`, `inches`, `in` in quotes or backticks, or `unit(s): in`. A bare `in` isn't enough, as the word reads in any sentence.
7. **"Contents rows"**: read from the stored `receipt` output's `contents`, else from the answer's `receipt.contents`. A row is matched to an entry by a segment of its `path` (split at `/`, `#` or `:`): `handle`, `steel`, `rubber`, `grip.png`; the curve's row by `rail` in its path or `curv` in its kind. Five rows with five distinct paths is "each exactly once".
8. **The stub's qualification.** The OBJ fixture is the implementation's, not this folder's, so the test reads the curve's name from the OBJ that qualification sent the stub (the object or group holding the `curv`) and looks for it in the refusal. The stub's params take only `from: obj`, so only OBJ fixtures run on it; it converts on the private runner's `mesh-import@5.3.0` and rewrites the receipt's `contents` without the curve.
9. **The planted converters of AC1** are the issue's own sentences; they run as twins of the honest tool (above), since a converter that resolves `../` or answers a cached asset fails the criterion only if a test running on it fails.

## What wasn't used

The FBX, PLY, glTF-binary and other formats' fixtures; the probe's check that a kept row is in the output; the planted converters as tools joined beside the honest ones (a joined tool must pass qualification after #1985, which a planted one may not).
