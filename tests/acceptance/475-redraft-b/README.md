# Blind redraft b of #475's AC7, AC9 and AC11 tests

A fresh draft of the tests for three criteria of issue #475 (Ray-traced light), written blind: no implementation, no other
branch or worktree was read. Its input was the issue, its design sections, the base commit and the first draft in
`tests/acceptance/475/`, which this folder imports and never edits.

## What was read

- Issue #475, live (`gh issue view 475`): its Scope, Fields and criteria AC7 `#475.732f1610`, AC9 `#475.c12b387e`
  and AC11 `#475.796c19c5` (added in a second commit).
- Its design sections (`node scripts/design-section.mjs --issue 475`): Ray-traced light and Decided
  (`docs/technical-design.md`), Light and the light policy and Light: ray traced (`docs/canvas-primitives.md`).
- The first draft, `tests/acceptance/475/`: README.md (its Assumed surfaces), helpers.ts, fixtures.ts, meshes.ts,
  reference.ts, twins.json, arm.ts, ac7-discards.test.ts, ac9-pane-candidates.test.ts, ac11-taste.test.ts;
  `tests/acceptance/419/helpers.ts` for its APNG writer; `tests/acceptance/526/gpu/helpers.ts` for the arm's `walkDoc`.
- At the base, `2f549b7ecb`, for what today's light draws: the two `mesh.asset@1` arms in
  `crates/deep-canvas-scene3d/src/scene.rs`, `asset_scene`, `asset_mesh` and `asset_has_materials` in
  `crates/deep-canvas-scene3d/src/scene/scattered.rs`, `gltf::mesh` in `crates/deep-canvas-scene3d/src/gltf.rs`, the
  shadow modes in `crates/deep-canvas-scene3d/src/light.rs`, the passes in `crates/deep-canvas-scene3d/src/passes.rs`,
  the operator shadow pipelines in `crates/deep-scene3d-render/src/op.rs`, the step names in
  `crates/deep-canvas/src/steps.json`; and, for working fixture forms only, `tests/acceptance/3025/holes.test.ts` (a
  uv0 discard cutting a shadow map), `tests/acceptance/446/caster-t.test.ts` and `tests/acceptance/448/` (a glass pane
  under `shadow: colored`).

## Run them

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/475-redraft-b \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/475-redraft-b/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease` (the first draft's `useGpu`) into this checkout's
`target/`. `lane.json` runs the folder alone: both files draw on the Metal GPU. Off macOS a test reads INCONCLUSIVE; on
an adapter that grants no ray queries it reads BLOCKED, naming what the adapter granted. Nothing here passes unrun.

## Surfaces

The first draft's, unchanged: `deep-gpu run --ray-verdicts <file>` (the hardware class's verdict planted yes) and
`--planted <name>`, the `adapter` call's `granted` holding `ray_query`, a `view3d` call with `receipt: true` whose
`receipt.light` is `rays` or `without_history` and whose `receipt.maps_kept` lists `{light, item, reason}` with the
reason `discard_if_reads_view`, the call field `rays: 'off'` drawing the same revision with rays off, the document's
`light_policy: {rays, effects, per_sample}`, and the planted names `candidate_ignores_discard` and
`candidate_applied_twice`.

## Fixtures, and where they differ from the first draft's

Both documents are built in `scenes.ts` on the first draft's builders: a Z-up floor (ρ 0.8) under a sun straight down
(rot [0, 0, 0], π lx), a dark sky, and an orthographic camera 0.5 m up looking down, so it sees the floor and never the
plate or pane 1 m up. The plate and the pane are `gridGlb` sheets from the first draft's `meshes.ts`, in the XY plane
with u = x + 0.5. Three things differ from the first draft's fixtures, each found by drawing them at the base:

1. **Placement.** The first draft places its plates and pane with `params.node.scene`. At the base such an item draws its
   file's own materials through `asset_scene` (the arm at `crates/deep-canvas-scene3d/src/scene.rs:1655`,
   `crates/deep-canvas-scene3d/src/scene/scattered.rs:835`), so the item's `material`, its operator and its transmission
   never reach it: the pane in that form casts a solid shadow at the base. Here each is placed with `params.node: 0`, its
   file declaring no materials, so the later arm (`scene.rs:1754`, through `asset_mesh`) draws it with the item's
   `material`, as a box's.
2. **The operator.** `mul@1` straight on `uv0.x` is refused at the base (`operator_compile`: the step can overflow on an
   unbounded input). Here `clamp@1` to [0, 1] comes first; on the plate u already lies in [0, 1], so the stripes are the
   criterion's.
3. **Two sides.** Today's colored pass leaves out a one-sided sheet whose front faces the sun: a one-sided pane casts no
   shadow at the base. Here the pane's glass and both plates' materials are `double_sided`, as a real sheet is.

## Criteria to tests

| AC | ID | File | Tests |
|---|---|---|---|
| 7 | `#475.732f1610` | `ac7-discard-stripes.test.ts` | The plate with rays and with rays off: at rows y = −0.25, 0, 0.25 m, the four stripe centres (x = −0.3125, −0.0625, 0.1875, 0.4375 m) read at most 1% of the full sun, the three gap centres between them (x = −0.1875, 0.0625, 0.3125 m) the full sun within 1%, every one of those points within 1% of the full sun of the frame with rays off, and the shadow's half-sun crossings along each row make four stripes 0.125 m wide at those centres, within 0.005 m. A second plate, whose discard reads `screen_uv`: `receipt.maps_kept` holds `{light: sun, item: screen_plate, reason: discard_if_reads_view}` and nothing for `stripe_plate`, and the floor under it reads with rays as with rays off within 1% of the full sun. Twin `candidate_ignores_discard` casts a solid shadow and fails, naming the gap centre at x = 0.0625 m, y = 0 m |
| 9 | `#475.c12b387e` | `ac9-pane-transmittance.test.ts` | A 1 m pane of 10,000 triangles (`gridGlb` 100 × 50 cells), glass of base colour 0.5 under `shadow: colored`, 1 m over a floor under a sun straight down; the floor seen 500 × 200 px at one sample and `per_sample.shadow` 1, all of it under the pane: the mean over the 100,000 pixels of the floor with the pane over the floor with the pane removed is 0.5 within 1%. Twin `candidate_applied_twice` reads 0.25 within 0.025 and fails the same check. AC9's report part is the first draft's test, left as it is |
| 11 | `#475.796c19c5` | `ac11-taste.test.ts` | One run of `deep-gpu run` with rays draws, 960 × 640 at 64 samples, the first draft's rect light over its 0.3 m box and its 1 m cube under the white sky (both top-down), this folder's striped plate (top-down) and the first draft's figure raising its arm (20 frames at 20 fps); every receipt names `rays`. It writes the final targets' PNG bytes, as the renderer wrote them, to `docs/evidence/475-redraft-b/` as `rect-penumbra.png`, `ao-foot.png`, `arm-shadow.png` (frame 10, 0.5 s), `discard-stripes.png` and `arm-raise.apng` (the 20 frames), and prints each SHA-256. Then it reads `TASTE.json` here: missing, INCONCLUSIVE; made on other SHA-256s than this run's, INCONCLUSIVE; `looks_wrong`, FAIL; `looks_right` on exactly these five, PASS |

The full sun is read in the same frame, on the floor 0.12 m past the plate's edge (x = 0.62 m), so no test leans on the
look's exposure. "No direct sun" is at most 1% of it.

## The taste record

The owner's call goes in `tests/acceptance/475-redraft-b/TASTE.json`, in the first draft's shape: `{"issue": 475,
"criterion": "#475.796c19c5", "verdict": "looks_right" | "looks_wrong", "who", "when" (an ISO 8601 time), "screenshots":
{<name>: <sha256>, … all five}}`. The pictures and the recording never enter main's tree: `docs/evidence/**/*.png` and
`*.apng` are ignored by git, and they go on `refs/evidence/475` with `node scripts/evidence-media.mjs push 475 <file>…`.
No other test here reads a picture to judge it.

An oblique perspective camera in the first draft's Z-up rect and cube scenes came out rolled at the base, so those two
stills look straight down: the rect light's penumbra is the soft ring round the black box top, and the occlusion is the
darkening round the cube's top face. Under today's light the cube's still is one even grey; only rays show its foot.

## What the base shows

`BASE-FAILURE.txt` holds the real output; this checkout's `deep-gpu` was built at the base with the test seam.

- **Today's light carries what the criteria compare rays against.** A probe outside the repo drew this folder's
  documents through the base's `deep-gpu run`, with the light policy's ray fields taken out and no `--ray-verdicts`.
  The plate's operator cuts today's sun map into four stripes 0.1257 m wide at half sun, centred within 0.0013 m of
  −0.3125, −0.0625, 0.1875 and 0.4375 m, reading 0 of the full sun at their centres and 1.0000 at the gaps' centres. The
  screen_uv plate draws (its operator compiles in the shadow pass) and its map shadows part of the floor under it. The
  pane's colored shadow passes 0.5000 of the sun at every one of the 100,000 pixels.
- **The suite fails at the base, every test, for the expected reason.** The base's `deep-gpu run` answers the unknown
  `--ray-verdicts` with `{"ok":false,"code":"bad_input"}` and exits 2, before anything is drawn: 5 tests, 5 failed.
  AC11's test, run on its own after it was added: 1 test, 1 failed, nothing written to `docs/evidence/475-redraft-b/`.
- **AC11's subjects draw under today's light.** The same probe drew the four, framed as the test frames them: all four
  are drawn (the arm's 20 frames too), the stripes show as four black bars and the arm's shadow falls beside its feet.

## Not covered here

AC9's report on the M1 and the M3 (the first draft's test); the other View-step and derivative reasons, caster sets past
the mask, deforms and `shadow_filter`; every other criterion of #475.
