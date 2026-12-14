# #5530's blind redraft b: criteria 1 and 2

Written blind at the base `2f4303fcdd` from issue #5530 (its criteria and its Proof paragraph), the design sections it
links (Light and the light policy; Light policy: cascades; Light policy: soft shadows), AGENTS.md and ADR 0001, by a
job that never saw an implementation, another worktree, branch or pull request. It covers criteria 1 and 2 only; it
plants no program and holds no `twins.json`. Surfaces and readers come from `../448/helpers.ts`, imported unchanged.
Conventions were learned from `../422/`, `../432/`, `../1297/`, `../448/` and `../448-redraft/`, and from the base's
`crates/deep-gpu-layer` (`view3d`, its frame `notices`, `view3d/budget_notices.rs`),
`crates/deep-canvas-scene3d/src/light.rs` (the policy and the shadow budget) and `scene.rs`.

| Criterion | File | Tests |
|---|---|---|
| AC1 `#5530.b4408776` | `ac1-brighter-sun-owns-the-shadow.test.ts` | 1 |
| AC2 `#5530.67e836f9` | `ac2-illuminance-picks-the-shadow.test.ts` | 2 |

## The scene (`helpers.ts`: `duelDoc`)

- **Receiver:** `plane`, a `mark.box@1` 6 × 0.2 × 6 m with its top at y = 0, and `post`, an upright opaque
  `mark.box@1` 0.3 × 1 × 0.3 m standing on it at the origin, both of `material@1` `white`: base color 0.5, roughness 1,
  `specular_level` 0 (`../448`'s `matte`), so the plane reflects ρ ÷ π of its irradiance toward any view.
- **The suns:** two `light.sun@1`, both at 45° elevation, `priority: 0`, on opposite sides of the post along x:
  `sun_a` at `rot (−45, 90, 0)`, toward (cos 45°, sin 45°, 0), tint (1, 0.5, 0.25), `angle` 0.5°; `sun_b` at
  `rot (−45, −90, 0)`, toward (−cos 45°, sin 45°, 0), tint (0.25, 0.5, 1), `angle` 2°. So `sun_a`'s shadow can fall
  only west of the post (−x) and `sun_b`'s only east (+x): the two possible shadows are disjoint.
- **Nothing else lights it:** `sky@1` black with zero `ambient_top` and `ambient_low` (`../448`'s `DARK_SKY`), no
  other light, and `light_policy: {}`, which turns on PCSS (the design's default `soft`) and names no `contact`.
- **Order:** the items are `cam, sky, white, plane, post`, then the two suns, `sun_a` first or `sun_b` first.
- **View:** an orthographic `camera@1` at (0, 10, 0) looking straight down at the origin, `view_width` 4 m over
  400 × 300 px: 100 px a metre, screen right +x, screen down +z. Every plane pixel faces the same view direction, so a
  directional light lights every unoccluded one alike.
- **The call:** `view3d` with the `../448` acceptance look at scale 1 (`PLAIN_LOOK`), `size [400, 300]`, `capture [0]`,
  `targets ['linear']`, one sample per frame (view3d's default), `frames` 1 or 3, at the call's default fps.

## How each quantity is read

- **Lux on the plane** (`luxOver`): from frame 0's `linear` target, which is scene-referred (written before the look's
  exposure), per channel π × the median radiance ÷ ρ over the pixels whose centres fall in a patch. Three patches:
  - east, x 0.35 to 0.95 m, z −0.07 to 0.07 m, inside where `sun_b`'s hard shadow lands (the post's top edge throws it
    to x = 1.15 m, its sides to z = ±0.15 m), clear of both penumbrae and of the post's base;
  - west, its mirror, where `sun_a`'s shadow lands;
  - open, x −0.95 to 0.95 m, z 0.55 to 0.85 m, where no shadow of either sun can land.
- **Expected values** (`litBy`): a sun of E lx and tint c lights the plane with E × c × sin 45° lx per channel. Where
  the owner's shadow falls the plane reads the other sun alone; the other side and the open patch read both suns.
- **Tolerance:** each channel within 5% of the open plane's closed form for that channel. The closest wrong reading
  differs by at least 50% of it in some channel (in AC1, east lit by both suns instead of `sun_a` alone differs by
  50%, 80% and 94% in red, green and blue). On the base every patch is uniform (its least and greatest pixel equal
  its median), each lit patch reads its closed form within 0.1% (70.69 against 70.71 lx), and with one casting sun
  its shadowed patch reads 0.00 lx, so the black sky leaves no ambient.
- **The report:** frame 0's `notices` with `code: lights_over_budget`; its `shadows` is the list of lights that lost a
  shadow, its `lights` the list left out of shading. Where a shadow is lost, frame 0 must carry exactly one such
  notice whose `shadows` is the loser alone and whose `lights` is empty.

## The tests

- **AC1:** `sun_a` 100 lx, `sun_b` 400 lx, both `shadow: true`, `sun_a` first, then `sun_b` first, in one process.
  Each order: east reads `sun_a` alone, west and open read both suns, and frame 0 reports `sun_a` alone.
- **AC2, exchanged:** `sun_a` 400 lx, `sun_b` 100 lx, both casting, each order, `frames: 3`. West reads `sun_b` alone,
  east and open read both, frame 0 reports `sun_b` alone, and frames 1 and 2 (the same view, unchanged) carry no
  `lights_over_budget` notice.
- **AC2, one request:** the exchanged illuminances, `sun_a` first with `shadow: false`, `sun_b` with `shadow: true`.
  East reads `sun_a` alone (`sun_b`'s shadow falls although `sun_a` is brighter and first), west and open read both,
  and no `lights_over_budget` notice of frame 0 names either sun in `shadows` or `lights`.

## What a failure names

- A patch off its expected value: the order, the patch and what it shows, e.g. `sun_a first: the plane east of the
  post (…) reads (141.4, 176.7, 300.4) lx, as lit by both suns; there sun_b's shadow leaves sun_a's light alone,
  (70.7, 35.4, 17.7) lx within 5% of the open plane's (…)`. "As lit by" names the nearest of both suns, `sun_a` alone,
  `sun_b` alone and neither, so a shadow on the wrong side, no shadow, two shadows and a sun that stopped lighting
  each read as what they are.
- A wrong report: the lights it names as losing a shadow or left out, and the notice count when frame 0 holds more
  than one; a repeated notice: its frame and the notice; a dropped report where none is due: the names and the
  notice.
- `BLOCKED:` when there is nothing to judge: deep-gpu answers no replies, view3d refuses the document, a frame is
  missing, frame 0 wrote no `linear` target of 400 × 300 f32 RGBA pixels, or frame 0 carries no
  `lights_over_budget` notice where a lost shadow is due. Off macOS every test fails `INCONCLUSIVE:` (`requireMetal`).

## Wrong programs these reject

- The base: the scene binds the first sun in item order to the cascades while the budget keeps the brighter one. AC1
  with `sun_a` first draws `sun_a`'s shadow (west dark, east lit by both) while reporting `sun_a` dropped; AC2
  exchanged with `sun_b` first draws `sun_b`'s; AC2 with one request takes `sun_a` (first, `shadow: false`) as the key
  sun and draws no shadow at all.
- A renderer that always binds the first sun: AC1 `sun_a` first and AC2 exchanged `sun_b` first.
- One that binds a fixed sun by ID or by last item: one order of AC1 or AC2.
- One that binds the brightest sun whatever it asked: AC2 with one request.
- A report that swaps the IDs, names both, names none, or repeats each frame: the report checks.
- A program that stops lighting with the sun that lost its shadow: the shadowed patch reads neither sun.

## On the base

`BASE-FAILURE.txt` is one run at `2f4303fcdd`: all three tests fail. AC1 with `sun_a` first reads east lit by both
suns and west lit by `sun_b` alone while frame 0 reports `sun_a` dropped; AC2 exchanged with `sun_b` first reads
`sun_b`'s shadow east; AC2 with one request reads no shadow at all. The parts that pass there are guards: AC1 with
`sun_b` first, AC2 exchanged with `sun_a` first, every report check and every open patch.

## Run them

```sh
scripts/lease npm ci --ignore-scripts
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own target folder>
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5530-redraft-b --testTimeout=1800000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5530-redraft-b/tsconfig.json
```

Each file builds `deep-gpu` through `scripts/lease` by `../448`'s `useGpu`, so the folder runs alone (`lane.json`).
