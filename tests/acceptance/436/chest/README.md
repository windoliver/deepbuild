# Blind acceptance tests for #436, part "chest": the chest per profile, refused extensions, the rigged walk, decisions and the manifest

Written blind by a job that saw only issue #436, the design sections it links and the base commit `874ba19346` (main at
`688ae8c4f2` with #141's import oracle lane merged in), with the coordinator's brief and its surface note. No
implementation of #436 existed or was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding). Five other parts write the rest of `tests/acceptance/436/`.

## What was read

- Issue #436: opening, Scope, Fields, the 22 criteria, Proof and Depends on.
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; the Decided rows on game-engine import
  checks, FBX, outside renderers as local test oracles, asset jobs that run an outside modeling tool and oracle lanes;
  Engine export profile; Engine export profile: OMI physics. In `docs/canvas-primitives.md` also Export: glTF, Check
  input: asset kinds and #1916's As built note. In `docs/technical-design.md` the parity-suite paragraph that holds the
  design's only words on an acceptance manifest.
- For surfaces only: `tests/acceptance/434/export/` (the export through `deep-show run`, its receipt readers and the pinned
  Khronos validator), `tests/acceptance/1938/helpers.ts` (the `deep-show` build, `run`, claims and `verdict`),
  `tests/acceptance/307/helpers.ts` and `tests/acceptance/510/` (`deep_kinds`, profile rows with dated sources),
  `crates/deep-canvas-media/src/profiles.rs`, `crates/deep-show/src/export/gltf.rs` (the base's export fields and receipt),
  `scripts/import-lane.mjs`, `scripts/import-oracle/runner.gd`, `scripts/parity-suite.json` and `tests/acceptance/141/`
  (the import lane, its fixtures, sidecar, record and asks), `~/.deepbuild/private-runner/README.md`, `serve.mjs` and
  `tools.mjs` (the private runner's protocol), `tests/acceptance/1990/helpers.ts` and `tests/acceptance/1988/README.md`
  (BLOCKED without a private runner), `tests/acceptance/1914/` (`chestGlb`, `chestDocument`, `ktx`),
  `docs/evidence/437/record.test.ts` (the chest's asset-job chain), `tests/acceptance/526/gpu/walker.ts` (the rigged
  walker with its `walk` clip), `packages/jobs/asset-tools/` (`import.headless`, `asset.import`).

Helpers come read only from `../../1914/`, `../../1938/helpers.ts`, `../../434/export/helpers.ts` and
`../../526/gpu/walker.ts`. Every expected value comes from the issue's text (three LODs, one material, one collision
body, no error line, 0.5°, a looping walk, BLOCKED with one unblock ask) or from this suite's fixtures.

## The acceptance manifest

The design: "A lane's runner is required only where an acceptance manifest names it ... and there a missing runner leaves
that acceptance BLOCKED." This suite's acceptance manifest is **`manifest.json` in this folder**. It names the private
runner (`DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`, holding `serve.mjs`) for AC4 `#436.304bfece` and AC6
`#436.83ac3ec4` and for no other criterion here. `privateRunnerFor` in `helpers.ts` reads it: a test of a criterion the
manifest names ends with an error starting `BLOCKED:` and one `Unblock:` line when that runner is missing, never PASS.

## Criteria and tests

| AC | ID | File | Tests |
|---|---|---|---|
| AC4 | `#436.304bfece` | `ac4-chest-per-profile.test.ts` | (1) `deep_kinds` lists `profile.engine@1` with `gltf`, `godot`, `blender`, `unity`, `unreal`; the chest (#1914's mesh with its `wood` look, a static box body, three LOD levels from #437's jobs, the maps through `texture.encode`) exports one written file per importer profile, each named in `receipt.outputs.<p>.file`; each row's `validator` is 2.0.0-dev.3.10 with 0 errors; the file it read (kept in the evidence store) uses no compression or KTX2 extension, the pinned validator run here reads 0 errors in it, and the stored report says 0; every KTX2 image in every delivered file passes `ktx validate --gltf-basisu` run here, and at least one exists. (2) needs the private runner: the `godot` and `blender` files go through the import lane, each row PASS, and the importer's stored reply holds 3 distinct LOD levels, 1 material, 1 body and a log with no `Error`, `ERROR` or `Traceback` line |
| AC5 | `#436.f6b46e1f` | `ac5-profile-rules.test.ts` | (1) each importer profile's `geometry.refuses` is a list, each entry with a dated source; an instancer of four crates exports with no refused extension in any file, and in each profile refusing `EXT_mesh_gpu_instancing` (at least one must) as four drawing nodes over one mesh. (2) every profile with `geometry.max_triangles` gets a grid of cap + 2 triangles and keeps the grid with every mesh at or under the cap; every profile with `textures.orm: separate` gets the chest with `receipt.outputs.<p>.maps` naming a `roughness` and a `metallic` image, two different images of the file whose bytes hash as named, and no `orm`; with no capped or no separate profile the test fails INCONCLUSIVE |
| AC6 | `#436.83ac3ec4` | `ac6-rigged-walk.test.ts` | (1) #526's generated walker (14 bones, 2,400 vertices, `walk` looping over 1 s) exports for every importer profile with one skin whose joints are its bones in order, its inverse bind matrices and every walk channel's interpolation, key times and values equal to the source within 1e-6 (the clip may carry a loop suffix). (2) needs the private runner: the `godot` and `blender` files through the import lane, each row PASS, each import making one skeleton of 14 mapped bones and a walk with `loop: true` whose last frame turns every bone at most 0.5° from its first |
| AC7 | `#436.ca9d9474` | `ac7-decisions.test.ts` | (1) `unity` and `unreal` hold `check: {free: false, decision: true}` and no profile makes a paid or signed-in check a default; an export with a `unity` FBX output writes the glTF and no `.fbx`, its row waiting `{written: false, question}`; in a claim's definition the `unity` and `unreal` import checks and the `unity` FBX import are each BLOCKED on one `decision_needed` question naming the profile, three distinct questions. (2) `blender`'s import through the lane: with an empty private-runner folder it is BLOCKED with one ask naming the private runner; with a stub runner holding no tool, BLOCKED with one ask naming `blender`'s `check.tool`; with a stub holding it, the stub is sent the file at `/<tool name>` |
| AC10 | `#436.b4fb0565` | `ac10-manifest.test.ts` | the manifest names the private runner for exactly AC4 and AC6; with an empty private-runner folder the chest's and walker's `godot` and `blender` exports keep validator rows of 0 errors, their `blender` imports are BLOCKED, their `godot` imports PASS, and the lane's record holds exactly one ask |

`twins.json` is empty: none of these five criteria names a planted program. Each test fails a wrong program by its own
assertions.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/chest --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/chest/tsconfig.json
```

Each file builds `deep-show` through `../../1938/helpers.ts` into `$CARGO_TARGET_DIR` (else `target/`), where the import
lane also finds it. The validator is fetched by hash on first use into `~/.cache/deepbuild-acceptance/`, as #434's suite
does. The lane uses the free headless importer at `~/.deepbuild/import-oracle/importer` and the private runner the
manifest names; the stub runner (`fixtures/stub-runner.mjs`) is stopped by the PID it logs. `lane.json` runs the folder
alone. No network past the validator fetch, no model and no paid tool.

## The base run: not run

The run above, at `874ba19346` with only this folder added, waited 38 minutes for a test grant without getting one and
was stopped by its PID so the job could report; it never started vitest and was not run without a grant, so there is no
`BASE-FAILURE.txt`. The first run that gets a grant records it. Probed, not run: at the base, `deep-show run` answers
`{call: deep_kinds, op: list, registry: profile.engine@1}` with `registries: []`. Every test's first step after the
manifest is `profileRows`, so each of the nine should fail there, at `deep_kinds lists the registry profile.engine@1; it
lists none`, before any export, import or lane run.

## Surfaces invented here

From the coordinator's note, used as written: the registry `profile.engine@1` and its profile names; `gltf.outputs.<name>:
{profile, file, format?}`; one receipt row per output under `receipt.outputs.<name>` beside its `file`. Everything below is
this job's own spelling:

1. **Profile row fields** beyond the issue's Fields: `geometry.max_triangles` (a triangle cap), `check.tool` naming
   `name@version` with the private runner's route `/<name>`; `sources[].value` naming the extension or `geometry.refuses`.
2. **The chest's document**: #1914's mesh as `mesh.asset@1` with item-level `material: wood`, an `assets` row, a
   `physics.world@1` `props` with one static `chest` body of a box `hull`; the export's `lods: {from: jobs, levels}`,
   `collision: {from: props, body: chest}`, `textures` and `jobs: {ID → {kind, tool, params, inputs}}` following #437's
   chain, an input named `<job ID>.<output>`, `chest` or `document`.
3. **An output row's `validator`** `{tool, errors, report, file}`, its `file` the bytes before compression and KTX2 encoding,
   kept in the evidence store by that hash. **`maps`** `{map → {image, sha256}}` on an output row, `image` an index into the
   file's images.
4. **A waiting FBX output's row** `{written: false, question}`; **a definition check** `{kind: asset.import, profile,
   format?}` and its verdict row BLOCKED with one `blocked` entry `{code: decision_needed, question}`.
5. **The import lane, per profile**: a fixture's `profile` picks that profile's importer; `godot` runs through the lane's
   runner script, `blender` through the private runner (`DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`, started
   by its `serve.mjs`, `GET /report` for its tools, `POST /<tool name>` with the file as `inputs.file` in base64). The lane
   reads a .glb. New comparisons `lods`, `materials`, `log` and `loop`. A missing runner or tool is a BLOCKED row with one
   ask in the record's `asks`, naming the private runner or the tool.
6. **The importer's stored reply** (`oracle.evidence`) adds `lods: [{level, …}]`, `materials: [name]`, `log` (its text)
   beside #141's `bodies`, `skins` and `clips`, and a clip's `loop`.
7. **The sidecar** beside each exported file is a copy of #141's `parity/io/import-settings.import.json`.
8. **The walker's export**: `skin: {from: rig}` and `clips: {walk: {from_asset: {asset: rig, animation: walk}, loop: true}}`;
   a delivered clip named `walk`, or `walk` with a `-loop`, `_loop` or `cycle` suffix.
