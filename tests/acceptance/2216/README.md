# Acceptance tests for #2216: Alembic on convert-in, a contents row for every array an object carries

Written blind by a job that saw only issue #2216, its design section and the base commit (`02d51e66c0`). No implementation of #2216 exists there. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #2216 (`gh issue view 2216`): scope, the three criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md` (Proof) and `docs/technical-design.md` ("Tests written first", "Dogfooding").
- `node scripts/design-section.mjs --issue 2216`: "Asset job: imports" (every output passes the probe and its kind's checks before an item names it; what a convert can't hold is listed in `dropped`).
- At the base, for surfaces only: `packages/jobs/asset-tools/index.ts` (convert's `input_checks: ['convert.side']`, `output_checks: ['convert.glb', 'convert.units']`; `convert.glb` runs `contentsHold`), `check/outside.mjs` (`contentsHold`: rows `{path, kind: object | material | clip | image, state, why}`, a kept row the probe must find, a source entry with no row fails), `check/abc.mjs` (`alembicEntries`, `sequenceHolds`: a mesh with `uv` needs a `TEXCOORD_0`), `tests/acceptance/5509/` (its README, `helpers.ts`, `abc.ts`) and `tests/acceptance/1990/` (README, `helpers.ts`, `twins.ts`: the real hub, the private runner behind a proxy that plants an answer for one file's hash), and the repo's Alembic-written `packages/jobs/asset-tools/fixtures/convert/cloth.abc`.

## Criteria and tests

The check steps call asset-tools' registered `convert` checks through the extension's entry (the default export of `packages/jobs/asset-tools/index.ts` with a stub `deep` recording `registerCheck`/`registerJob`), with the spec the hub passes: every input check, then, when those pass, every output check, on params `{from: abc, to: glb}`. A finding "names" an array when one message holds `/cloth/clothShape` and the array's name (`uv`, `velocities`, `Cd`, `wetness`).

| AC | ID | File | Check step | Real convert step | Twins it requires to fail |
|---|---|---|---|---|---|
| AC1 | `#2216.f7b4b2ad` | `ac1-four-array-rows.test.ts` | On the cloth with uv, velocities, `Cd` and `wetness`, the job's checks pass the honest convert (#1990's object row, `uv` kept, the other three dropped, each `kind: attribute`) and fail the plant without the velocities row, naming their path | `cloth-arrays.abc` converts `done` with the object row and four more: `uv` kept, velocities, `Cd`, `wetness` dropped, each `kind: attribute`, its path `/cloth/clothShape` with the array's name, each dropped `why` saying "mesh sequence"; the planted convert (the proxy removes the velocities row) fails, naming them, with no mesh output | `arraysUnread`, `unnamed` |
| AC2 | `#2216.22564d4b` | `ac2-planted-colour-kept.test.ts` | The same cloth: the honest convert passes, the plant marking `Cd` kept with no colour written (no `COLOR_0`) fails, naming `Cd` | The planted convert (the proxy marks the `Cd` row kept) fails, naming `Cd`, with no mesh output | `keptUnprobed`, `unnamed` |
| AC3 | `#2216.65cab5d5` | `ac3-plain-cloth-unchanged.test.ts` | On the plain cloth (positions, indices, one UV set), the job's checks pass #1990's object row plus `uv` kept, and fail the plant without the `uv` row, naming it | `cloth-plain.abc` converts `done` with the object row and one `uv` kept row; its sequence holds 120 frames at 24 fps, `extras.sequence {24, 0, 120}`, every frame `POSITION` and `TEXCOORD_0` only, one shared `indices` and one shared `TEXCOORD_0`; its bytes equal those of the cloth with arrays (what it drops changes no byte); the planted convert without the `uv` row fails, naming it | `arraysUnread`, `refusesKeptArrays` |

### The twins (`helpers.ts`, `TWINS`)

Each is a wrong check program built on the job's own checks, so it stays wrong whatever the right program becomes:

| Twin | Does |
|---|---|
| `arraysUnread` | reads the source as the cloth with no array beyond positions and indices, so it asks for no array row |
| `keptUnprobed` | turns every `attribute` row dropped before checking, so it never probes a kept array |
| `unnamed` | the job's findings with `/cloth/clothShape` and every array name blanked |
| `refusesKeptArrays` | the job's findings plus a refusal of any kept `attribute` row, the first UV set too |

## The fixture: a written Alembic file, no Alembic library

#1990's cloth (its README): Xform `/cloth`, PolyMesh `/cloth/clothShape`, 120 samples at 1/24 s from 0, a 40 × 25 grid (1,000 vertices, 936 quads, vertex 40 j + c), at (0.5 t + 0.025 c, 1 + 0.1 sin 2π(t + 0.025 c), 0.025 j). `uv` is face-varying (`geoScope=fvr`, as `cloth.abc` stores it), vertex (c/39, j/24) at every corner, so no vertex splits. The cloth with arrays adds `.geom/.velocities` (the closed form's derivative, `geoScope=vtx;interpretation=vector`) and `.geom/.arbGeomParams` holding `Cd` (float32 × 3, `interpretation=rgb`, a constant colour) and `wetness` (float32 × 1, changing each sample). `abc.ts` writes the Ogawa layout as 5509's writer does, generalised to nested objects and compound properties; `checkFixture()` reads both files back with 5509's reader and holds them to `cloth.abc`: the header, root layout and library version, the Xform and PolyMesh metadata, and the kind, POD, extent, metadata and homogeneity of `.selfBnds`, `P`, `.faceIndices`, `.faceCounts` and `uv`; then the property list, the sample count and rate, sample 7's points and the arrays' sizes. Not validated here: that Alembic's own C++ reader opens them (no library on this machine).

## Choices where the issue left room

1. **The path form.** "the object's path with the array's name as the pinned tool's reading gives it" doesn't fix the separator or whether `.geom`/`.arbGeomParams` appear. The check steps try four forms (`/cloth/clothShape/uv`, `…/.velocities`, `…/Cd`; the same with `velocities`; with `.arbGeomParams/` before `Cd` and `wetness`; with `.geom/` before every name) and require the honest convert to pass in at least one and every plant to fail in each form whose honest convert passes. The real convert's rows are matched by a path starting `/cloth/clothShape` whose rest holds the array's name.
2. **Winding.** As in 5509, the quads' fan is tried in Alembic's order and reversed; the same rule applies.
3. **The transform.** The cloth's translation (0.5 t, 1, 0) is written into `P` with a static Xform, where #1990 writes it as the Xform's samples: #2216 is about the arrays, and `sequenceHolds` already covers transforms.
4. **"The sequence's bytes are what #1990 writes"** is read end to end as #1990's contract (frames, timing, `POSITION` and `TEXCOORD_0` only, shared `indices` and `TEXCOORD_0`) and as byte equality between the plain cloth's sequence and the cloth-with-arrays' sequence, since a dropped array may change no byte. A comparison with a stored #1990-era output isn't possible here: none is in the repo.
5. **"Writes no colour"** (AC2) is a mesh with no `COLOR_0`; "the probe doesn't find it" is left to the job's checks, the test requiring only that they fail naming `Cd`.
6. **The planted converts end to end** go through 1990's proxy, which rewrites the real tool's receipt for a planted file's hash; the check steps show each plant failing on the job's checks first.

## Run them

```sh
npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2216
node node_modules/typescript/bin/tsc -p tests/acceptance/2216/tsconfig.json
```

The check steps need nothing else. The real convert steps need the private runner at `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`, `npm run build --workspaces` and `cargo build --locked -p deep-hook -p deep-evidence`, as in 1990's README; without the runner each ends `BLOCKED:` with one unblock ask, never PASS. `lane.json` runs the folder alone for them. Nothing leaves the machine and no model is called.

`BASE-FAILURE.txt` holds the run at the base: the fixture checks hold, every twin fails its criterion, and each check step then fails for the expected reason (the base's contents check refuses every `kind: attribute` row, and nothing else of the honest converts); each real convert step ends `BLOCKED` (no private runner here). Not run: the real convert steps, and the twins against a right check (none exists yet).
