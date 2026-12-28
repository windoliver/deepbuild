# Blind acceptance tests for #436, part "usd": USDZ and USD layers

Written blind by a job that saw only issue #436, the design and the base commit `688ae8c4f2`, with the owner's briefs
(the common one, this part's, and the surface note the six parts share). No implementation of #436 existed or was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). The other five parts cover the issue's other criteria in their own folders.

## What was read

- `gh issue view 436`: scope, fields, the criteria, the Amended block (the `usd` profile and its two criteria).
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; Decided; Engine export profile; Engine
  export profile: OMI physics. In `docs/canvas-primitives.md` also Export: glTF, Check input: asset kinds, Instance
  `instance@1`, Material: texture maps and the `at` and `transport` fields.
- For surfaces only: `tests/acceptance/434/export/` and `434/motion/` (the export through `deep-show run`, its planted
  programs, the forest instancer, clips as `{span, sample: [num, den]}`), `tests/acceptance/1938/helpers.ts` (the build,
  `run`, `encodePng`), `tests/acceptance/435/import/fixtures.ts` (`GlbWriter`), `tests/acceptance/1914/fixtures.ts` (the
  treasure chest's sizes), `tests/acceptance/517/scene/README.md`, `517-oracle/README.md` and `packages/jobs/import/scene/`
  (the scene import's tool `scene.mjs`, its report and its .glb), `crates/deep-show/src/export/gltf.rs` (what the base's
  `gltf` call takes and its receipt's `outputs`), `/usr/bin/usdchecker --help` and `--dumpRules`.

Helpers come read only from `../../1938/helpers.ts`, `../../434/motion/helpers.ts` and `../../435/import/fixtures.ts`.

## Criteria and tests

Each ID is the first 8 hex digits of the SHA-256 of the checkbox's text (trimmed, white space collapsed).

| AC | ID | File | Tests | Twin (`twins.json`) |
|---|---|---|---|---|
| 15 | `#436.ad023475` | `ac15-usdz-chest.test.ts` | the chest exports `chest-436.glb` and, through output `ar` with `profile: usdz`, `chest-436.usdz`; `receipt.outputs.ar.tool` is a `name@version`; `/usr/bin/usdchecker --arkit` (Apple USD Tools 0.25.11) reports 0 errors and `Success!`; the package re-imported through the scene import has world bounds equal to the .glb's within 1e-6 of the .glb bounds' diagonal, and the sorted geometry hashes of its drawn primitives equal the .glb's two | `usdz_texture_unaligned`: the export fails with an issue naming an image file in the package (`*.png` or `*.jpg`) and its alignment or offset |
| 16 | `#436.40ae623e` | `ac16-lid-clip.test.ts` | the chest with clip `lid_swing` (`span: [0, 2]`, `sample: [60, 1]`) through `profile: usdz`; re-imported, the stage reads 60 time codes a second, the lid's track holds 121 samples at k/60 s, and at every sample the lid's world transform (the first node drawing a mesh in the subtree of the node named `lid`) is the document's, translate (0, 0.55, −0.05) m then a turn about x of −30° a second, within 1e-5 per matrix entry | `usd_rate_24`: the export fails with an issue naming `lid_swing` |
| 20 | `#436.b276a1f7` | `ac20-usd-layers.test.ts` | outputs `usda` and `usdc`, `profile: usd`, `format: usda` and `usdc`; `/usr/bin/usdchecker` reports 0 errors on each; each re-imports as its format with `upAxis` Y, `metersPerUnit` 1 and world bounds equal to the .glb's within 1e-6 of its diagonal | `usd_meters_per_unit_default`: the export fails with an issue naming `chest-436.usda` |
| 21 | `#436.5b8f5ebc` | `ac21-point-instancer.test.ts` | `crates`, an `instance@1` of 1,000 `crate` boxes, through `profile: usd` to `crates-436.usda`; re-imported, the node named `crates` has 1,000 PointInstancer rows over 1,000 distinct indices, every row draws one shared mesh, and the stage re-imports as fewer than 1,000 meshes | `usd_flattens_instancer`: the export fails with an issue naming `crates` |

Every expected value comes from the issue's text and this suite's own fixtures: the chest's boxes, the hinge, the
key values, the sample rate and the crate count. None is read from a receipt.

## Fixtures

- **The treasure chest** (`chestDocument`): the sizes of `tests/acceptance/1914/fixtures.ts`'s chest, split at its hinge
  so the lid can turn. `body` is a `mesh.asset@1` box from (0, 0, 0) to (1, 0.6, 0.5) m; `lid` a `mesh.asset@1` box from
  (−0.05, 0, 0) to (1.05, 0.2, 0.6) m in its own frame, placed at the hinge (0, 0.55, −0.05) m, so the closed lid covers
  (−0.05, 0.55, −0.05) to (1.05, 0.75, 0.55) m as the 1914 chest's does. Each box has 24 vertices with POSITION, NORMAL
  and TEXCOORD_0, 12 triangles, and a material whose base color is its own 8 × 8 PNG (`wood`, `iron`), embedded in its
  .glb. Channel `lid_hinge` keys `items/lid/at/rot/0` linearly from 0° at 0 s to −60° at 2 s; the document's transport
  spans 2 s at its default 60 frames a second.
- **The crates** (`cratesDocument`): a 1 m `mark.box@1` `crate` and `crates`, an `instance@1` of it at 1,000 rows on a
  1.5 m grid.

A hand-written stand-in for a right writer (a .usda, its .usdc by `usdcat` and a .usdz by `usdzip`, written from the same
arrays) passed every assertion of the four main tests while writing them, and the same files with 24 time codes a
second, or with no `metersPerUnit`, failed them; nothing of it is kept.

## Run them

```sh
npm ci --ignore-scripts
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/usd --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/usd/tsconfig.json
```

Each file builds `deep-show` through `../../1938/helpers.ts` (`cargo build --locked --bin deep-show --no-default-features
--features full`) into the checkout's target folder, or `$CARGO_TARGET_DIR`. The USD checker is macOS's
`/usr/bin/usdchecker`, pinned by its `--version` line `Apple USD Tools (0.25.11)`; another version, or none, makes a test
fail INCONCLUSIVE, never pass. The scene import runs as its own tool, `packages/jobs/import/scene/scene.mjs`, one JSON
line in and out, the process the import job runs. No network, model, GPU or private runner is needed.

The base run got no test grant in its wait, so it is INCONCLUSIVE: no test ran there (`BASE-FAILURE.txt` says what
was checked instead and where each test is expected to fail at the base).

## Surfaces invented here

1. **The export call's outputs**: `gltf.outputs.ar = {profile: usdz, file}`, `gltf.outputs.usda = {profile: usd, file,
   format: usda}`, `gltf.outputs.usdc = {profile: usd, file, format: usdc}`, `gltf.outputs.layer` likewise for the crates.
   `format: usda | usdc` names the layer's encoding.
2. **`gltf.textures: {mode: as_delivered}`** on the chest's exports, so the assets' PNGs reach the files as delivered.
3. **The clip** as the base spells one, `{span: [0, 2], sample: [60, 1]}`, with the design's `channel: lid_hinge` beside it.
4. **`receipt.outputs.<name>.tool`** names the pinned writer as `name@version`, where the base writes `none`.
5. **Prim names**: the usdz, like the `usd` profile, writes one prim per item named by its item ID, so the re-import
   holds a node named `lid` and one named `crates`.
6. **The twins** `usdz_texture_unaligned`, `usd_rate_24`, `usd_meters_per_unit_default` and `usd_flattens_instancer`,
   selected by the scenario's `planted`, as the base's glTF export's are. A twin's export answers `failed` with
   `issues` naming what its criterion names.

## Readings

- "Re-imported through the scene import (#517)": the scene import's tool on the written file, its .glb and report read
  here; nodes keep their prim names, and PointInstancer rows carry `extras.instance`.
- "Bounds ... within 1e-6 relative": the world bounds of every drawn primitive at the still's time, each of the six
  numbers within 1e-6 × the glTF export's bounds' diagonal.
- "Its primitives' geometry hashes are equal": the scene import writes POSITION and NORMAL without indices and carries no
  texture coordinates, so each drawn primitive is hashed over its triangle corners in order, indices resolved, each
  corner's position and normal as f32; the two files' sorted hashes must be equal.
- "Time samples whose stage rate equals the samples' rate": the clip is sampled at 60 a second, so the stage must read
  60 time codes a second and the lid's samples fall at k/60 s, k = 0 to 120, closing sample included.
- "Naming the stage": the layer's file name; "naming the file": an image member's path in the package; "naming the
  instancer": its item ID `crates` as a word of its own, which the file name `crates-436.usda` doesn't count as.

## Not tested here

The issue's other criteria (the other five parts); the receipt's up-axis and unit rows (#436.9c443257); `max_size`,
preview-surface lobes in warnings, and the 3MF, STL, OBJ and PLY outputs.
