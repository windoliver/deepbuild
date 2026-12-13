# Blind redraft B of #1990's AC2: a changing topology is refused

Written blind by a job that saw only issue #1990, its design sections, the base commit (`8be041a6ef`), the owner's surface brief and the first draft's files at `e5685b824d`. No implementation of #1990 exists there. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Why this redraft exists

The first draft's twin in `tests/acceptance/1990/ac2-topology-refused.test.ts` required the planted convert's job to answer `status: "done"`. AC1 makes the job's own output check (`convert.glb`) read the Alembic source and hold the sequence to it at every sample, so a right program fails that planted job (`failed`, `check: "convert.glb"`), and no right program could pass the twin. "Passes the probe" means the planted .glb is a well-formed mesh the probe reads, not that the job's checks pass it.

This redraft never reads the planted job's status. "Writes no asset" is read where a convert writes: in its answers at `run {url}`, as well as in the job's answer and the evidence store. A right convert answers the blob with no mesh (or isn't called), so the criterion holds; the planted convert answers a 4-vertex sequence, so the criterion fails on it whatever the hub then does with that output.

## What was read

- Issue #1990 (`gh issue view 1990`): scope, criteria and Proof. The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- `node scripts/design-section.mjs --issue 1990`; in `docs/canvas-primitives.md` the asset job paragraph from "An Alembic convert takes uv0" (a topology change refused, naming the object and the first such sample, with no asset written) and "Mesh sequence `mesh.sequence@1`" (per-frame positions for one topology, fixed indices).
- The owner's surface brief: `convert` is `runner: true`; a job is `deep_job` kind `convert`, params `{from: "abc", to: "glb"}`, input `file` by hash; the tool is `abc-convert@1.8.12` in the private runner, joined by its `plugin.mjs` only where the checkout has an Alembic qualification fixture; a planted converter goes in after install; a refusal answers `failed` with a `reason` naming the object's full path and `sample <i>` (0-based), no mesh output and no new .glb in the evidence store; the .glb's frames are `scenes[0].nodes`, each with a child per mesh named by its full Alembic path.
- At the base, for surfaces only: `packages/hub/src/jobs.ts` (how a job answers a tool's failure and an output check's failure; outputs are kept only after every output check passes), `packages/jobs/asset-tools/index.ts` (convert's params take `from: abc`; its checks), `packages/evidence/src/index.ts` (the store's file layout). Outside the repo, the private runner's `README.md`, `serve.mjs`, `tools.mjs` and `plugin.mjs`.
- The first draft's `helpers.ts`, `alembic-writer.cpp`, `sequence.ts` and `twins.ts`, from which `world.ts`, `alembic-writer.cpp` and parts of `glb.ts` are copied and cut down.

## Criterion and tests

| AC | ID | File | Tests |
|---|---|---|---|
| AC2 | `#1990.dc86c6af` | `ac2-topology-refused.test.ts` | `blob.abc` (`/blob/blobShape` with 4, 5 and 4 vertices) on `abc-convert@1.8.12`: the job answers `failed`, its reason names `/blob/blobShape` and `sample 1`, it answers no mesh output, the evidence store gains no .glb, and no answer the convert gave for the file at `run {url}` holds a mesh. Twin: the planted convert of a copy of the blob is reached and answers a mesh, that .glb passes the mesh probe reading, its three frames draw `/blob/blobShape` with 4 vertices each, and the same refusal findings are not empty |

| File | Holds |
|---|---|
| `alembic-writer.cpp` | the blob's writer, built at test time against Homebrew's Alembic 1.8.12 (Ogawa): a static Xform `/blob` and the PolyMesh `/blob/blobShape`, three samples at 1/24 s from 0: a quad, a pentagon, a quad (one face each) |
| `world.ts` | the Alembic files written, the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and the private runner's plug-in), your files seeded in the evidence store with a license, the private runner behind a proxy that plants a convert for one file's hash and records every answer a convert gives per source hash, the `deep_job` convert run and the evidence store's .glb files |
| `glb.ts` | a .glb reader and writer, the mesh sequence reading (each frame's objects by name and their positions), the probe reading (header and chunks, accessors inside their views and buffers, float VEC3 positions whose min/max match the data, triangle indices inside the vertex count, one uv per vertex, no required extension), and the planted sequence's writer |

The twin, `keepsFirstSampleTopology`, answers every call for its file with a .glb of three frames, each `/blob/blobShape` drawn with the first sample's 4 vertices (sample 1's first four points in frame 1) over one shared index and uv accessor, `extras.sequence` `{frame_rate: 24, start: 0, frames: 3}`, and a receipt keeping the mesh. Its file is a copy of the blob with another writer name, so it has its own hash and job key; it is never a qualification fixture, so it plants after install.

## Run it

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), Alembic under `/opt/homebrew` (`brew install alembic`) and `/usr/bin/clang++`, and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1990-redraft-b --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1990-redraft-b/tsconfig.json
```

`lane.json` runs the folder alone. Every folder is under `/tmp/dh1990b-*` and removed after the file; every process it starts is stopped by its PID; the proxy is a server of the test process on 127.0.0.1. Nothing leaves the machine and no model is called.

At the base both tests are expected to end `BLOCKED`: the private runner holds `abc-convert@1.8.12`, but its plug-in leaves it out of convert, since the checkout gives convert no Alembic qualification fixture. The base run got no test grant in its 60-minute wait, so it did not run; `BASE-FAILURE.txt` records that, the plug-in's left-out line read without a grant, and the fixture and twin checks run outside the hub.

## Choices where the issue left room

1. **"Writes no asset"** is read on three surfaces: no mesh output in the job's answer, no new .glb in the evidence store, and no mesh in any answer the convert gave for the source at `run {url}`. A right program that refuses before calling the tool passes the third trivially.
2. **"Passes the probe"**: the canvas's mesh probe has no surface a Node test can call at the base, so the test reads the planted .glb with its own probe reading (`meshProbeFindings`) of what makes a mesh well-formed. The job's own checks are not consulted.
3. **"Fails this criterion"**: the same findings the honest test requires to be empty are not empty for the planted convert. The planted job's status, check and reason are not asserted.
4. **"Naming the object and the second sample"**: the full path `/blob/blobShape` and `sample 1` (0-based) in the job's reason.
5. The twin requires the job to call the planted convert: the brief's dispute fact has the job's output check fail the planted sequence, so a right program runs the tool on it.
