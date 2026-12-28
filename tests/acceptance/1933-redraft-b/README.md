# Blind acceptance tests for #1933, redraft b: criteria 4 and 5

Written blind by a job that saw only issue #1933, the design, the base commit `a98f272d5d` and the owner's surface
brief. No implementation of #1933 was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1933: scope, the 5 criteria and the Proof line.
- `node scripts/design-section.mjs --issue 1933`: Export: glTF, Constraint: bones, Clip and Skinned playback.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/434/motion/` (the export scenario, the .glb reader, `nearF32`),
  `tests/acceptance/434/export/helpers.ts` (`receiptOf`, the pinned validator `validate` and `VALIDATOR_TOOL`),
  `tests/acceptance/527/constraints/` (reach2 and look_at spellings on `item#bone` owners),
  `tests/acceptance/527/placements/helpers.ts` (`from_asset` clips, placements, the `mesh.asset@1` rig item),
  `tests/acceptance/5416/reference.ts` (`rigGlb`, the skinned .glb writer), `tests/acceptance/1938/helpers.ts`
  (deep-show's build, `run`, the evidence store); at the base `crates/deep-show/src/export/gltf.rs` (how
  `gltf.clips` is read today).

Helpers come read only from `../1938/helpers.ts`, `../434/motion/helpers.ts`, `../434/export/helpers.ts` and
`../5416/reference.ts`. `rig.ts` here holds the character; `helpers.ts` the scene document, the export scenario and a
byte-level reader of animation channels.

## The fixture

`rig.ts` writes one skinned .glb with `rigGlb`: joints `root` at the origin, `upper` (the shoulder, at the origin),
`lower` 0.30 m along +x, `wrist` 0.25 m further, and `head` 1.5 m above the root. Its one animation `hold` twists
`upper` about x at 0, 0.7, 1.3 and 2 s by 0°, 20°, −10° and 5°, which holds the arm straight along +x while giving the
pass-through check keys off any 120 Hz grid. The pinned validator reads the fixture with no error (a first draft with
two root joints failed `SKIN_NO_COMMON_ROOT`, so `root` was added).

The document places it as item `figure` (`mesh.asset@1`, `params: {sha256, node: {scene: 0}}`), declares
`clips.hold = {from_asset: {asset: 'rig', animation: 'hold'}}` and places it on `figure` from 0 s. Markers `cup`
(keyed from (0.35, 0, 0) to (0.50, 0, 0) m over 2 s), `hint` at (0, 1, 0) m and `ball` (keyed from (−2, 1.5, 2) to
(2, 1.5, 2) m) carry the targets. The constrained document adds, in this order, `constraints.reach` (reach2 owned by
`figure#upper`, chain upper, lower, wrist, target `cup`, pole `hint`) and `constraints.look` (look_at owned by
`figure#head` at `ball`, limits ±30°). These are AC1's arm and AC2's head on one character, which is what "both
constraint paths" and "the same character" read as.

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed).

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC4 | `#1933.def29a04` | `ac4-receipt-and-keys.test.ts` | One export of the constrained character with `arm_reach` `{clip: hold, targets: joints, span: [0, 2], sample: 120, loop: false}` and `arm_cycle` (the same, `loop: true`), and a second export of the same document with `gltf: {}`: `receipt.baked.arm_reach` is `{samples: 241, constraints: ['constraints/reach', 'constraints/look']}` and `arm_cycle`'s `samples` is 240 with the same paths; the pinned validator reads 0 errors in the written file and `receipt.validator` is that tool with 0 errors; the file's `extensionsUsed` holds nothing the unbaked export's doesn't; every channel of `arm_reach` has 241 LINEAR keys at k/120 s (f32) and of `arm_cycle` 240, with rotation channels on `figure#upper`, `figure#lower` and `figure#head`. Twin `drops_closing_key`: `failed`, `asset.roundtrip`, a `roundtrip.keys` issue with `clip: 'arm_reach'` and `keys: 240` |
| AC5 | `#1933.ed6e62ed` | `ac5-pass-through.test.ts` | The same character with no `constraints`, exported with `arm_reach` alone: `receipt.baked` is `{}`; animation `arm_reach` holds exactly the delivered `hold`'s channels, each on `figure#<bone>` with the same path and interpolation, its input and output accessors of the same type and component type and their bytes equal. Twin `resamples_every_clip`: `failed`, `asset.roundtrip`, a `roundtrip.keys` issue with `clip: 'arm_reach'`, `expected: 4` and `keys` other than 4 |

`twins.json` lists each criterion's planted switch.

## Run them

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<worktree>/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1933-redraft-b --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1933-redraft-b/tsconfig.json
```

Each file builds `deep-show` (`cargo build --locked --bin deep-show --no-default-features --features full`, through
`../1938/helpers.ts`). Nothing draws and nothing needs the GPU. The validator comes from its pinned cache, fetched and
hash-checked once by `../434/export/helpers.ts`. Each test writes into its own temporary evidence store and deletes it.
The suite strips `GIT_*` from its environment.

## At the base

`BASE-FAILURE.txt` records the run. The base's `export` reads `gltf.clips.<name>` as `{span, sample: [num, den], loop}`
only, so `sample: 120` is refused `bad_gltf` ("takes span [from s, to s] and sample [num, den]"), and its planted list
holds neither `drops_closing_key` nor `resamples_every_clip`. Nothing here credits the base's export.

## Surfaces this job invented beyond the brief (mine)

- AC4's "the arm's clip" and AC5's "the same character" are one rig carrying AC1's arm and AC2's head, so its clip's
  `constraints` are the two paths `constraints/reach` and `constraints/look`, in the document's order.
- "No extension beyond the profile's", with no engine profile named, reads as: the baked file's `extensionsUsed` adds
  nothing to what the same document exports with `gltf: {}`.
- The animated joints the bake must key in this fixture are `figure#upper`, `figure#lower` (the reach2's chain) and
  `figure#head` (the look_at); each has a `rotation` channel.
- A skin's joint node keeps its delivered name as the bone ID, so `hold`'s channel on node `upper` is written on
  `figure#upper`.
- "As delivered" means the exported animation holds exactly the delivered animation's channels, no more.
- The document's `requires.modules` carries `motion: '^1'` beside `scene3d` because it has channels and constraints,
  as 434's motion suite writes it; `transport.frame_rate` is `[120, 1]`.
- A look_at's `limits` carries `pitch: [-30, 30]` beside the ±30° yaw, as #527's suite writes both; the ball stays level
  with the head, so pitch never reaches it.
