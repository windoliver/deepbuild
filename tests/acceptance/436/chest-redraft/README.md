# Blind acceptance tests for #436, part chest-redraft: the chest's files, profiles, walk, decisions and manifest

Written blind by a job that saw only issue #436, the design and the base commit `874ba19346` (main `688ae8c4f2` with
#141's import lane merged in), with the owner's brief for this part. No implementation of #436 was read and no other
folder under `tests/acceptance/436/`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #436: scope, fields, the criteria and the Proof line.
- `node scripts/design-section.mjs --issue 436`: Export: glTF and the engine export profile, Check input: asset kinds,
  the as-built notes of #1916 and #437, and the parity suite and lanes in `docs/technical-design.md`.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/434/export/` (the `export` scenario, receipt readers and the pinned Khronos
  validator), `tests/acceptance/1938/helpers.ts` (`deep-show run`), `tests/acceptance/141/` (the import lane, its stub
  importer and `ensureDeepShow`), `tests/acceptance/1916/helpers.ts` (a real hub running job tools),
  `docs/evidence/437/record.test.ts` (the chest's asset jobs), `tests/acceptance/1914/` (the chest and its document,
  PNG and KTX2 readers, `ktx validate --gltf-basisu`), `tests/acceptance/526/gpu/walker.ts` (the rigged walker),
  `tests/acceptance/1990/helpers.ts` and `~/.deepbuild/private-runner/README.md` (the private runner), `scripts/import-lane.mjs`,
  `scripts/parity-suite.json`, `crates/deep-show/src/export/gltf.rs` and `crates/deep-show/src/kinds/replies.rs`.

## The acceptance manifest

The design's only words on one are in `docs/technical-design.md`: "A lane's runner is required only where an
acceptance manifest names it ... and there a missing runner leaves that acceptance BLOCKED." This suite's manifest is
`manifest.json` in this folder. It names one runner, `private` (`~/.deepbuild/private-runner`, moved by
`DEEP_PRIVATE_RUNNER`), and requires it for AC4 and AC6 only. `runnerNamedOrBlocked` reads it: without that runner the
AC4 import test and the AC6 test throw one `BLOCKED: ... Unblock: ...` error each and never pass, while AC4's validator
test, AC5, AC7 and AC10 still decide.

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed); AC
numbers are the checkbox's place in the issue.

| AC | ID | File | Tests |
|---|---|---|---|
| AC4 | `#436.304bfece` | `chest.test.ts` | (1) the chest (#1914's two boxes and document) runs #437's chain on a real hub (unwrap, bake, pack, texture.encode, tangents, simplify) and exports once with one output per shipped profile: every glTF-writing profile's file is written and named in `receipt.files`; its `receipt.outputs.<profile>.validator` is `gltf-validator@2.0.0-dev.3.10` with 0 errors and its `file` is a stored file with no compression extension and no KTX2 image that the pinned validator reads here with 0 errors; the file holds the chest's looks in its profile's texture format; every KTX2 image in it exits 0 from `ktx validate --gltf-basisu`. (2) the import lane imports each free headless profile's file: verdict `PASS`, levels 0, 1 and 2 in `lods`, every material of the file in `materials`, exactly one body, a log with no `Error`, `ERROR` or `Traceback` line |
| AC5 | `#436.f6b46e1f` | `chest.test.ts`, `ac5-instances.test.ts` | (1) the chest: at least one profile has `textures.orm: separate`, and each such file holds the bake's roughness map and, in another image, its metallic map (mean difference at most 4 codes); each capped profile's meshes are at or under its cap. (2) eight crates from one `instance@1`: at least one profile refuses `EXT_mesh_gpu_instancing` and one has a triangle cap; each profile's `refuses` has a source whose `value` starts `geometry.refuses` with a page and a `YYYY-MM-DD` read date; no file uses an extension its profile refuses; where a profile refuses instancing the crates are 8 nodes sharing one mesh and no node carries the extension; every capped file's meshes are at or under the cap |
| AC6 | `#436.83ac3ec4` | `ac6-walk.test.ts` | #526's walker (14 joints, a 9-key `walk` whose last key is its first) as `mesh.asset@1` with `clips.walk.from_asset`, exported for every profile with `skin: {from: rig}` and `clips.walk: {from_asset, loop: true}`: each file keeps the joints in order, the inverse bind matrices and every walk channel's keys within 1e-7; each free headless import (lane, `PASS`) makes a skin of 14 joints and a `walk` clip whose every joint's last world frame turns at most 0.5° from its first; a `loop_suffix` profile's import marks the walk `loop: true`, and at least one import does |
| AC7 | `#436.ca9d9474` | `ac7-decisions.test.ts` | (1) a box exported for every profile, every `format: fbx` profile and one output with `format: fbx`: no `.fbx` is written or in `receipt.files`; each paid or signed-in profile has no `import` result in its output and one `asks` entry of kind `definition` naming its output and its check tool; each FBX output has one such ask. (2) the paid and signed-in profiles' files through the import lane, its importer #141's stub: with a private runner that holds no tool every fixture is `BLOCKED` and the asks name each check tool; with no runner every fixture is `BLOCKED` with one ask naming the runner; the stub never got an `import` request |
| AC10 | `#436.b4fb0565` | `ac10-manifest.test.ts` | `manifest.json` requires the `private` runner for exactly AC4 and AC6; with `DEEP_PRIVATE_RUNNER` at an empty path, the profiles whose check tool the real private runner lists are `BLOCKED`, the lane's own free importer profiles still end `PASS` or `FAIL`, all of them raise exactly one ask, naming the runner, and every profile's validator still reads 0 errors |

`twins.json` maps each ID to no twin: none of these criteria names a planted program. Each test fails a wrong program
by its own assertions.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/chest-redraft --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/chest-redraft/tsconfig.json
```

Each file builds `deep-show` through `../../141/helpers.ts` (`scripts/lease cargo build --locked -p deep-show`) into
the checkout's target folder or `$CARGO_TARGET_DIR`. The validator is fetched by hash on first use as #434's suite
does. The import tests need the free headless importer at `~/.deepbuild/import-oracle/importer` and the private runner
at `~/.deepbuild/private-runner`; without them they are `BLOCKED`, never passed.

Not run at the base: the one run got no test grant within 60 minutes (`BASE-FAILURE.txt`), so no test is shown failing
there yet. Each file is expected to stop at `deep_kinds {op: list, registry: profile.engine@1}`, which the base lacks.

## Surfaces invented here

1. **The profile registry** is `profile.engine@1`, listed by `deep_kinds {op: list, registry: profile.engine@1}`
   (paged by `cursor`/`next`), each entry `{name, origin, value}` with the issue's profile fields in `value`.
2. **A profile's `check`** is `{tool, free, decision}`: an import check is free and headless when `free` is true and
   `decision` false, and waits on you when `free` is false or `decision` true; a tool that isn't the Khronos validator
   is an import check.
3. **A triangle cap** is `geometry.max_triangles`; **separate maps** are `textures.orm: separate`; the texture
   format is `textures.format` (`ktx2` or else PNG).
4. **A profile's sources** are rows `{value, page, read}`; a refusal's source has a `value` starting
   `geometry.refuses` and `read` as `YYYY-MM-DD`.
5. **Export per profile**: `gltf.outputs.<name>: {profile, file, format?}`; a file is `<profile>.glb` unless the
   profile's format is `gltf`; `receipt.outputs.<name>.validator: {tool, errors, file}` with `file` the SHA-256 of the
   stored file before compression and KTX2 encoding; `receipt.outputs.<name>.import` absent while its check waits.
6. **Asset jobs in the export**: `gltf.jobs.<kind>: {kind, tool, params, outputs}` with outputs by SHA-256 in the
   evidence store; `gltf.lods: {from: jobs, levels: [{triangles}]}`; `gltf.textures: {maps, uv, mode}`;
   `gltf.collision: {from: <physics world>, body}`; the chest's body is a static box in a `physics.world@1`.
7. **Skin and clips in the export**: `gltf.skin: {from: <asset>}` and `gltf.clips.<name>: {from_asset: {asset,
   animation}, loop}`; the exported animation's name starts with the clip's, and node names are kept or prefixed
   `<item>#`.
8. **Instances written as nodes**: an `instance@1` item's elements are mesh nodes named by the item (`crates` or
   `crates#…`) or under a node so named.
9. **Decisions in the reply**: the export reply's `asks` holds one `{kind: definition, output, ...}` per paid or
   signed-in check and per FBX output, naming the check tool.
10. **The import lane per profile**: a fixture `{gltf, profile}` may name a `.glb`; the lane applies the profile's
   import options itself, routes a check to the private runner when the runner lists its tool, reaches the runner
   through `DEEP_PRIVATE_RUNNER` or `~/.deepbuild/private-runner`, and answers BLOCKED with one ask naming the runner
   when it is missing, or naming the tool when the runner lacks it.
11. **The import evidence** the lane keeps holds `lods: [{level}]`, `materials` (names), `bodies`, `log`,
    `skins: [{joints}]` and `clips: [{name, worlds: {joint: [matrix]}, loop}]`, a matrix flat or nested.
12. **The acceptance manifest** `manifest.json`: `{runners: {<name>: {path, env}}, criteria: {<ID>: {runner?}}}`.
