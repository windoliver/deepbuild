# Blind redraft A of #1990's AC2: a changing topology is refused

Written blind by a job that saw only issue #1990, its design sections, the base commit (`8be041a6ef`), the first draft's files in `tests/acceptance/1990/` (commit `e5685b824d`) and the dispute below. No implementation of #1990 exists there. These tests cover AC2 only and replace the first draft's `ac2-topology-refused.test.ts`. The implementing agent doesn't edit them (AGENTS.md, Proof).

## Why this redraft exists

The first draft's twin test required the planted convert's job to answer `status: "done"`. AC1 requires the job's own output check (`convert.glb`) to read the Alembic source and hold the mesh sequence's positions to the source at every sample time, failing a wrong sequence and naming the sample. So when the planted tool answers a 4-vertex sequence for a source whose sample 1 holds 5 vertices, a right program fails that job (`status: "failed"`, `check: "convert.glb"`), and no right program can make it `done`. "Passes the probe" in the issue means the planted .glb is a well-formed mesh the mesh probe reads, not that the job's checks pass it.

This redraft splits the twin in two: the planted tool's own answer, as the hub received it, is a well-formed 4-vertex sequence that this criterion's refusal rejects; and the hub, not the tool, is what refuses it, at convert's output check, keeping no asset.

## What was read

- Issue #1990 (`gh issue view 1990`): AC2 and the Proof line. The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- `node scripts/design-section.mjs --issue 1990`; in `docs/canvas-primitives.md` "An Alembic convert takes uv0" (a mesh whose vertex or face count changes is refused, naming the object and the first such sample, and no asset is written) and "Mesh sequence `mesh.sequence@1`" (per-frame positions for one topology, probed once).
- The owner's surface brief: `convert` is `runner: true`; a job is `deep_job` kind `convert` with params `{from: "abc", to: "glb"}` and input `file` by hash; the Alembic tool is `abc-convert@1.8.12` in the private runner, joined by its plug-in only where the checkout has an Alembic qualification fixture; the output contract (one root node per frame, a child per mesh object named by its full path, shared `indices` and `TEXCOORD_0`); a refusal answers `status: "failed"` with a `reason` naming the object's full path and `sample <i>` (0-based), no mesh output and no new .glb in the evidence store.
- At the base, for surfaces only: the first draft's helpers, writer and twin; `packages/hub/src/jobs.ts` (a tool's outputs are held until every output check passes; a failed check answers `{status: "failed", check, reason}` and keeps nothing); `packages/jobs/asset-tools/index.ts` (convert's output checks `convert.glb` and `convert.units`). Outside the repo, the private runner's `README.md`, `serve.mjs` and `plugin.mjs`.

## Criterion and tests

| AC | ID | File |
|---|---|---|
| AC2 | `#1990.dc86c6af` | `ac2-topology-refused.test.ts` |

| Test | Asserts |
|---|---|
| a mesh with 4, 5 and 4 vertices in its three samples is refused, naming the object and the second sample, and writes no asset | `blob.abc` converts on `abc-convert@1.8.12` to `status: "failed"`, a reason naming `/blob/blobShape` and `sample 1`, no `mesh` output, and no new .glb in the evidence store |
| a planted convert that keeps the first sample's topology answers a 4-vertex sequence the probe reads, which this criterion's refusal rejects | the hub called the planted tool; its answer's .glb reads as a well-formed sequence (glTF 2.0 binary, accessors inside their views, min/max bounding POSITION, indices under the vertex count, one shared `indices` and `TEXCOORD_0`) with 4 vertices in each of 3 frames; the same refusal findings the first test requires empty name it answered 200, not a refusal, and wrote a mesh |
| the hub fails the planted convert's 4-vertex sequence at convert's own output check and keeps no asset | the planted job answers `status: "failed"` with `check: "convert.glb"`, names no `mesh` output, and the evidence store gains no .glb |

## Files

| File | Holds |
|---|---|
| `alembic-writer.cpp` | the blob's writer, built at test time against Homebrew's Alembic 1.8.12 (Ogawa) |
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and the private runner's plug-in), your files seeded with a license, the private runner behind a proxy that plants a twin for one file's hash and records its answers, `deep_job` convert runs, the evidence store's .glb files, the BLOCKED reasons |
| `glb.ts` | a .glb reader and writer and the sequence probe reading |
| `twins.ts` | the planted first-topology convert |

## The fixture and the twin

- **Blob**: a static Xform `/blob` and the PolyMesh `/blob/blobShape`, three samples at 1/24 s from 0: a quad, a pentagon, a quad (4, 5 and 4 vertices, one face each), face-varying uvs indexed by the vertex index. Each copy's writer name differs (`acceptance 1990 redraft a <file name>`), so the twin's copy has its own hash and job key.
- **`keepsFirstSampleTopology`**: for the planted copy's hash, the proxy answers in the tool's place with a three-frame sequence on the first sample's topology (sample 0, sample 1's first four points, sample 2), one shared quad index list and uv set, `extras.sequence` `{frame_rate: 24, start: 0, frames: 3}`, and a receipt keeping `/blob/blobShape`. It plants after `deep install`, so the tool still qualifies and joins.

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), Alembic under `/opt/homebrew` and `/usr/bin/clang++`, and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1990-redraft-a --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1990-redraft-a/tsconfig.json
```

`lane.json` runs the folder alone. Every folder is under `/tmp/dh1990a-*` and removed after the file; every process it starts is stopped by its PID; the proxy is a server of the test process on 127.0.0.1. Nothing leaves the machine and no model is called. At the base every test ends `BLOCKED` (BASE-FAILURE.txt), never PASS.

## Choices where the issue left room

1. **"Passes the probe"**: the planted .glb is a well-formed mesh sequence the probe reads, checked on the planted tool's own answer as the hub received it; the job's checks needn't pass it.
2. **"Fails this criterion"**: the refusal findings of the first test, applied to the planted answer, are not empty; and the hub fails that job at `convert.glb` with no asset. The hub's reason isn't asserted to name the object or the sample: which sample a source check names first belongs to AC1.
3. **"Naming the object and the second sample"**: the full path `/blob/blobShape` and `sample 1` (0-based) in the reason.
4. **"Writes no asset"**: no `outputs.mesh`, and the evidence store's .glb files are unchanged.
