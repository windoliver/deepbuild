# Acceptance tests for #5509: Alembic convert rejects changed face connectivity

Written blind by a job that saw only issue #5509, its design sections and the base commit (`24996ee784`). No implementation of #5509 exists there. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #5509 (`gh issue view 5509`): scope, the three criteria, the Proof and the Oracle lines. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md` (Proof) and `docs/technical-design.md` ("Tests written first", "Dogfooding").
- `node scripts/design-section.mjs --issue 5509`: "Asset job" (an Alembic convert takes indices from the first sample; a mesh whose topology changes is refused naming the object and the first such sample, and no asset is written; an output enters only after the kind's output checks pass; with no qualified tool the job is BLOCKED with one unblock ask), "Mesh sequence `mesh.sequence@1`" (per-frame positions for one topology) and "Carried state: the cache manifest" (a frame's topology is the sha256 of its index buffer, never its counts).
- At the base, for surfaces only: `packages/jobs/asset-tools/index.ts` (its default export registers `convert` with `input_checks: ['convert.side']` and `output_checks: ['convert.glb', 'convert.units']`, and the checks' spec), `packages/hub/src/jobs.ts` (`judged`: the spec the hub hands each output check, outputs kept only after every check passes), `packages/jobs/asset-tools/check/abc.mjs` and `check/outside.mjs` (the Ogawa fields the job reads, the one-file sequence it reads), `tests/acceptance/1990/` (its README, `helpers.ts`, the one-file layout and the end-to-end route), `tests/acceptance/1990-redraft-b/README.md`, `tests/acceptance/3569/helpers.ts` (loading asset-tools' entry with a stub `deep`), and the repo's Alembic-written `packages/jobs/asset-tools/fixtures/convert/cloth.abc`.

## Criteria and tests

Each test first checks the fixture, then requires every planted twin to fail its criterion, then runs the criterion on the job's own checks, then (AC1, AC2) the real convert job. "The job's checks" are asset-tools' registered `convert` checks, reached through the extension's entry (`packages/jobs/asset-tools/index.ts` default export, a stub `deep` recording `registerCheck`/`registerJob`) and called with the spec the hub passes: every input check, then, when those pass, every output check, on params `{from: abc, to: glb}`. A finding "names /sheet at 0.5 s" when one message holds `/sheet` and `sample 1`, `frame 1` or `0.5 s`.

| AC | ID | File | Asserts | Twins it requires to fail |
|---|---|---|---|---|
| AC1 | `#5509.f57aa0cf` | `ac1-lifted-corner.test.ts` | On the valid sheet the job's checks pass the honest sequence in at least one winding; in each such winding they fail an output whose corner 2 stays down at 0.5 s, and one drawing the diagonal 1-3 at 0.5 s, each naming `/sheet` at 0.5 s. Then the real job (`abc-convert@1.8.12`) is `done`, its stored .glb has 2 frames at frame_rate 2, frame 1 holds the lifted corner (1, 0.5, 1) and draws the triangles of (0,1,2),(0,2,3) on the lifted points (corners compared by position, any winding or vertex order). Logs the source faces, receipt and decoded triangles | `firstFrameIndicesOnly`, `framePositionsUnread`, `unnamed` |
| AC2 | `#5509.3d302ffc` | `ac2-changed-triangles-refused.test.ts` | On the changed sheet, two sequences a tool could write (the first sample's triangles kept; each sample's own triangles), in both windings, each fail the job's checks naming `/sheet` at 0.5 s, so neither is kept; the valid sheet's honest sequence still passes in some winding. Then the real job answers `failed`, its reason naming `/sheet` and sample 1 at 0.5 s, no `mesh` output, and the evidence store gains no .glb | `cornersFromFirstSample`, `unnamed`, `refusesEveryChange` |
| AC3 | `#5509.bc93013d` | `ac3-planted-diagonal.test.ts` | The plant (frame 1's triangles (0,1,3),(1,2,3), in the winding of the honest sequence) has, decoded here, every position, the vertex count, the index count and frame 0's indices of the honest sequence, and the counts of the source (4 vertices, 2 triangles a sample); for each winding whose honest sequence passes the job's checks, the plant fails them naming `/sheet` at frame 1 | `firstFrameIndicesOnly`, `unnamed` |

### The twins (`helpers.ts`, `TWINS`)

Each is a wrong check program built on the job's own checks, so it stays wrong whatever the right program becomes:

| Twin | Does |
|---|---|
| `cornersFromFirstSample` | reads every sample's corners as sample 0's (the counts-only source comparison of the issue) |
| `firstFrameIndicesOnly` | reads every frame with frame 0's triangles (the output check that compares positions and the initial index count) |
| `framePositionsUnread` | reads each frame's positions as the source's sample there, so it never sees the output's lift |
| `unnamed` | the job's findings with the path, the sample and frame numbers and the times blanked |
| `refusesEveryChange` | the job's findings plus a refusal of `/sheet` at sample 1 for any source that moves |

## The fixture: a written Alembic file, no Alembic library

`/sheet` is a PolyMesh directly under the top, two samples at 0 and 0.5 s (time sampling 1: uniform, 0.5 s a cycle, from 0): vertices (0,0,0), (1,0,0), (1,0,1), (0,0,1) m; at 0.5 s corner 2 lifted to (1, 0.5, 1). Faces `[3,3]`, corners `[0,1,2, 0,2,3]` in both samples (valid), or `[0,1,3, 1,2,3]` at 0.5 s (changed). Neither the private runner nor an Alembic library is on this Mac or the project's Linux box, and nothing may be installed, so `abc.ts` writes the Ogawa layout itself: the header (`Ogawa`, frozen, version 1), the root group's six children (archive version 0, library 10812, the top object, archive metadata, time samplings, indexed metadata), `.geom` with `.selfBnds`, `P`, `.faceIndices` and `.faceCounts` as Alembic stores them (sample 0, then the first to last changed samples; a property whose samples all equal sample 0 stored once and flagged constant, so `.faceCounts` is a constant reused at 0.5 s in both files and `.faceIndices` is constant in the valid file and two stored samples in the changed one).

`checkFixture()` reads both files back with the folder's own Ogawa reader (`readOgawa`, written from the layout, not from the job's reader) and holds them to the repo's Alembic-written `cloth.abc`: the same header bytes, root layout and library version, the same PolyMesh object and `.geom` metadata, and each property's kind, POD, extent, metadata, homogeneity flag and time sampling as cloth.abc's `/cloth/clothShape` has them; then the times `[0, 0.5]` and every sample's points, face sizes and corners. That reader is the oracle for the source's faces and sample times. Not validated here: that Alembic's own C++ reader opens the written file (no library available); sample keys are MD5 of the data and object hashes are SHA-256 bytes, where Alembic writes its own hashes, which readers don't check.

The .glb (`glb.ts`) follows the one-file layout in `tests/acceptance/1990/README.md`: one root node per frame in `scenes[0].nodes`, a child named `/sheet`, a `POSITION` per frame, frames with the same triangles sharing one `indices` accessor, `extras.sequence {frame_rate: 2, start: 0, frames: 2}`, vertex i the Alembic vertex i (no uvs, so no split). The receipt lists `/sheet` kept.

## Choices where the issue left room

1. **Winding.** The converter's documented winding isn't in the design, so the checks may accept either Alembic's order or each triangle reversed; a test requires the honest sequence to pass in at least one, and the plants to fail in every winding whose honest sequence passes.
2. **"Observes"** (AC1) reads as: the check fails an output without the lift and an output with the other diagonal at 0.5 s; the real output's frame 1 is also read here by position.
3. **"Stores no verified asset"** (AC2) is read at the checks (every output a tool could write for the changed sheet fails them, so the hub keeps none) and end to end (no `mesh` output, no new .glb in the evidence store). A refusal by an input check satisfies the check-level reading too.
4. **Naming the sample**: `/sheet` and one of `sample 1`, `frame 1` or `0.5 s` (0-based, as #1990's refusals count) in one message.
5. **The real job** runs through `tests/acceptance/1990/helpers.ts` (a real hub, `deep install` of asset-tools and the private runner's plug-in, `deep_job` convert with `abc-convert@1.8.12`), imported, not copied. With no private runner at `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`, AC1 and AC2 end `BLOCKED:` with one unblock ask; 1990's helpers add their own BLOCKED reasons (CLI or deep-hook unbuilt, tool not joined). AC3 needs no tool: its observable is the job's output check.

## Run them

```sh
npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5509
node node_modules/typescript/bin/tsc -p tests/acceptance/5509/tsconfig.json
```

The check steps need nothing else. The end-to-end steps of AC1 and AC2 need the private runner, `npm run build --workspaces` and `cargo build --locked -p deep-hook -p deep-evidence`, as in 1990's README; `lane.json` runs the folder alone for them. Nothing leaves the machine and no model is called.

At the base (`BASE-FAILURE.txt`) every twin fails its criterion and every test then fails at the job's checks for the expected reason (no finding: the base compares counts and positions only). Not run: the end-to-end steps (no private runner here) and the twins against a right check (none exists yet).
