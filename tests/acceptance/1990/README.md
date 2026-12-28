# Acceptance tests for #1990: Alembic on convert-in

Written blind by a job that saw only issue #1990, its design sections and the base commit (`8be041a6ef`). No implementation of #1990 exists there: convert has no Alembic qualification fixture, so the private runner's plug-in leaves `abc-convert@1.8.12` out of convert (the runner's report already lists it), and every test here ends `BLOCKED` at the base (BASE-FAILURE.txt), never PASS. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1990 (`gh issue view 1990`): scope, the three criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `node scripts/design-section.mjs --issue 1990` (Device gate, capture and export: convert jobs, outside tools only through private runners kept outside the public repo; Blocks for extensions that do real work), and in `docs/canvas-primitives.md` the asset job section (`convert` also takes `from: abc`; an Alembic convert takes uv0 and indices from the first sample, `frame_rate` from the file's sample times, positions in world space with each transform read at the shape sample's own time; a topology change or uneven sample times refused naming the object and the first such sample; curves, points and cameras listed as dropped; the convert-in `contents` check) and "Mesh sequence `mesh.sequence@1`".
- The owner's surface brief: `convert` is `runner: true`, a job is `deep_job` kind `convert` with params `{from: "abc", to: "glb"}` and input `file` by hash; the Alembic tool is `abc-convert@1.8.12` in the private runner; a tool joins at `deep install` only after the kind's qualification fixtures; the output contract (one root node per frame in `scenes[0].nodes`, a child per kept mesh object named by its full Alembic path, shared `indices` and `TEXCOORD_0`, a `POSITION` per frame, world space in metres +Y up with no node transform, vertex i of every frame vertex i of the Alembic `P` when its uvs need no split, `extras.sequence` and the receipt's `{frame_rate, start, frames}`, frame f at start + f / frame_rate, `contents` rows by full object path with kind `object` and no row for transforms, a refusal naming the object's path and `sample <i>` 0-based with no mesh output and no new .glb).
- At the base, for surfaces only: `tests/acceptance/1985` and `tests/acceptance/1984-redraft-b` (the world, the private runner behind a proxy, the BLOCKED reasons), `packages/jobs/asset-tools/index.ts` (convert's params already take `from: abc`; its check `convert.glb`). Outside the repo, the private runner's `README.md`, `serve.mjs` and `plugin.mjs` for its contract.

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1990.8c593dd7` | `ac1-cloth-sequence.test.ts` | `cloth.abc` converts on `abc-convert@1.8.12`: done; every frame's `/cloth/clothShape` positions within 1e-5 m of the closed form at start + f / frame_rate; 120 frames; `extras.sequence` and the receipt `{frame_rate: 24, start: 0, frames: 120}`; 1,000 vertices a frame; one shared `indices` and one shared `TEXCOORD_0` accessor; a `POSITION` accessor per frame; no node carrying a transform. Twins: the 30 fps convert and the transform-sample-k convert each fail at sample 1, by more than 0.005 m and by 0.0104–0.0105 m (or their job fails naming `sample 1`) |
| AC2 | `#1990.dc86c6af` | `ac2-topology-refused.test.ts` | `blob.abc`, `/blob/blobShape` with 4, 5 and 4 vertices: `failed`, the reason naming `/blob/blobShape` and `sample 1`, no mesh output, no new .glb in the evidence store. Twin: the first-topology convert is done with three 4-vertex frames, and the same refusal findings are not empty |
| AC3 | `#1990.5403c12c` | `ac3-contents.test.ts` | `mixed.abc` (the cloth, curves `/rope/ropeShape`, points `/spray/sprayShape`): done; three `contents` rows, `/cloth/clothShape` object kept, `/rope/ropeShape` and `/spray/sprayShape` object dropped each with a `why`; the first frame draws the cloth. Twins: the points left out of `contents`, and the curves marked kept with nothing written: each `failed` with `check: "convert.glb"`, the reason naming the path |

| File | Holds |
|---|---|
| `alembic-writer.cpp` | the fixtures' writer, built at test time against Homebrew's Alembic 1.8.12 (Ogawa): `cloth`, `blob` and `mixed` |
| `helpers.ts` | the Alembic files written, the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and the private runner's plug-in), your files seeded in the evidence store with a license, the private runner behind a proxy that plants a twin for one file's hash, `deep_job` convert runs, stored outputs and the BLOCKED reasons |
| `sequence.ts` | a .glb reader and writer, the mesh sequence reading (world positions per frame and object), the cloth's closed form and its per-sample errors |
| `twins.ts` | the planted converts |

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), Alembic under `/opt/homebrew` (`brew install alembic`) and `/usr/bin/clang++`, and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1990 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1990/tsconfig.json
```

`lane.json` runs the folder alone: each file builds the writer, starts a real hub, installs asset-tools and the private runner's plug-in, and starts the private runner. Every folder is under `/tmp/dh1990-*` and removed after the file; every process it starts is stopped by its PID; the proxy is a server of the test process on 127.0.0.1. Nothing leaves the machine and no model is called.

## The fixtures

- **Cloth** (`cloth`): Xform `/cloth`, 239 samples at 1/48 s from 0, translation (0.5 t, 1, 0) m; under it the PolyMesh `/cloth/clothShape`, 120 samples at 1/24 s from 0, a 40 × 25 grid (1,000 vertices, 936 quads), vertex i = 40 j + c at local (0.025 c, 0.1 sin 2π(t + 0.025 c), 0.025 j), uvs face-varying and indexed by the vertex index, so no vertex splits. The closed form in world space is (0.5 t + 0.025 c, 1 + 0.1 sin 2π(t + 0.025 c), 0.025 j). At sample 1 a 30 fps reading is 0.0067 m off (0.5 m/s and the wave over 1/120 s); transform sample 1 on shape sample 1 is 0.5/48 = 0.0104 m off.
- **Blob** (`blob`): a static Xform `/blob` and the PolyMesh `/blob/blobShape`, three samples at 1/24 s: a quad, a pentagon, a quad (4, 5 and 4 vertices, one face each).
- **Mixed** (`mixed`): the cloth, Xform `/rope` with the linear Curves `/rope/ropeShape` (one curve of 4 points), Xform `/spray` with the Points `/spray/sprayShape` (5 points).
- Each file's writer name differs (`acceptance 1990 <file name>`), so the twins' copies have their own hashes and job keys, and no run reads another's cached output.

## The twins

Each twin is a copy of the fixture whose hash the proxy plants: the call goes to the real `abc-convert@1.8.12` and the proxy changes its answer, so the twin passes `deep install` and reaches the job.

| Twin | Does | Test |
|---|---|---|
| `writesThirtyFps` | sets `frame_rate` to 30 in `extras.sequence` and the receipt | AC1, 30 fps |
| `appliesTransformSampleKToShapeSampleK` | moves frame k's cloth by x(k/48) − x(k/24), the transform's sample k in place of its value at the shape's time | AC1, sample k |
| `keepsFirstSampleTopology` | answers the refusal with a three-frame 4-vertex sequence (the first sample's topology, sample 1's first four points) and a receipt keeping the mesh | AC2 |
| `leavesOutOfContents` | drops the `/spray/sprayShape` row from `contents` | AC3, points left out |
| `marksKeptWritingNothing` | marks the `/rope/ropeShape` row kept, the .glb unchanged | AC3, curves kept |

TWINS-RUN.txt holds a run of the twins on a sequence built from the closed form outside the hub (at the base no Alembic tool joins convert).

## Choices where the issue left room

1. **"Each fails, naming the sample"** (AC1): the hub can't know the cloth's closed form, so the twin test passes when the planted convert's job fails naming `sample 1`, or when it is done and the closed-form check's first failing sample is 1 with the issue's error.
2. **"Passes the probe"** (AC2): the planted answer is `done`, the job's checks passing it.
3. **"Naming the object and the second sample"**: the full path `/blob/blobShape` and `sample 1` (0-based) in the reason.
4. **"Writes no asset"**: no `outputs.mesh`, and the set of .glb files in the evidence store is unchanged.
5. **Positions** are read through each node's transform (none expected), and a separate assertion checks that no node carries one.
6. **Contents rows** are read from the stored `receipt` output, else from the answer's `receipt`.

## What wasn't used

Uneven sample times, face-count-only changes and cameras (in the scope, not in a criterion); the BLOCKED answer with its unblock ask where no Alembic tool is installed (no criterion names it); the qualification fixtures' own source lists.
