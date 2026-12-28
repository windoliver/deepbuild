# #5530's blind redraft a: criteria 1 and 2

Written blind at base `2f4303fcdd` from issue #5530 (its criteria and Proof paragraph, read live before writing), the
design sections it links (Light and the light policy; Light policy: cascades; Light policy: soft shadows), AGENTS.md
and ADR 0001, by a job that never saw an implementation of #5530, another worktree, branch or pull request. It covers
criteria 1 and 2 only. Criterion 3 (the controls, the seek) and the Proof's two planted programs are not here, and this
folder plants nothing.

| Criterion | File | Tests |
|---|---|---|
| AC1 `#5530.b4408776` | `ac1-brighter-sun-owns.test.ts` | 1 |
| AC2 `#5530.67e836f9` | `ac2-exchanged-and-single-request.test.ts` | 2 |

## What was read at the base, for surfaces only

`tests/acceptance/422/` (`policy.test.ts`: `lights_over_budget` from a frame's `notices`), `432/`, `1297/`, `448/`
(`ac8-area-penumbra.test.ts`: a 10%-to-90% width across a shadow edge) and `448-redraft/` (its README: the linear target
is scene-referred; a document that names a `light_policy` gets PCSS soft shadows on the key sun, one that names none the
tent); `crates/deep-canvas-scene3d/src/light.rs` (the policy's score: a sun's illuminance × 2^priority, in buckets of
an eighth of a stop, then ID; the shadow budget keeps the first shadowed sun in that order and reports the rest),
`light/shadowing.rs` (a named policy: PCSS, no contact shadow), `scene.rs` (items in (order key, ID) order; the scene's
sun is the first `light.sun@1` in item order), `crates/deep-scene3d-render/src/lib.rs` (the cascades and the PCSS angle
follow the scene's sun), the shaders' ambient (a material under no `sky@1` and no environment takes none), and
`crates/deep-gpu-layer/src/view3d/budget_notices.rs` (`lights_over_budget {lights, shadows}` on the frame where the
lists change, from empty lists at the call's start).

## Surfaces

`deep-gpu run`, one JSON line in and one out; `view3d` with `frames: 3`, `capture: [0]`, `targets: ['linear']`; each
frame row's `notices`; the frame-0 `linear` target (f32 RGBA, named by its SHA-256). All exist at the base. The build,
the run, the documents' shape and the readers are imported unchanged from `../448/helpers.ts` and
`../448-redraft/helpers.ts` (`sceneLuxAt`: π L ÷ ρ per channel over 3 × 3 pixels, look scale 1).

## The scene

| | |
|---|---|
| View | 960 × 600, perspective camera at (0, 6, 4) on (0, 0, 0), 40° across the width; the shared look of `../448` (tone map none); one call per configuration, all of a test in one process |
| Plane | `mark.box@1` 8 × 0.1 × 8 m, top at y = 0, `material@1` base color 0.8, roughness 1, specular level 0 |
| Post | `mark.box@1` 0.6 × 2 × 0.6 m standing on the plane at the origin, the same material |
| A | `sun_a`, `light.sun@1`, tint (1, 0.2, 0), `angle: 0.5`, `priority: 0`, at 45° elevation shining from −X (`at.rot` (−45, −90, 0)) |
| B | `sun_b`, tint (0, 0.2, 1), `angle: 6`, `priority: 0`, at 45° elevation shining from +X (`at.rot` (−45, 90, 0)) |
| Policy | `light_policy: {}`: PCSS on the key sun, no contact shadow, the base's one-sun shadow budget |
| Ambient | none: no `sky@1`, no environment, no other light |

Each sun owns one channel the other doesn't light (A red, B blue) and they share green. A's shadow would fall on +X,
B's on −X, 0.3 m to either side of z = 0 out to |x| = 2.3 m, so the two possible shadows are disjoint. At 45° each sun
gives the plane its illuminance × tint × sin 45°.

| Configuration | Items in order | Owner | Notice due at frame 0 |
|---|---|---|---|
| AC1 `a-first` | A 100 lx, B 400 lx, both `shadow: true` | B | `shadows: [sun_a]`, `lights: []` |
| AC1 `b-first` | B 400 lx, A 100 lx | B | `shadows: [sun_a]`, `lights: []` |
| AC2 `exchanged-a-first` | A 400 lx, B 100 lx | A | `shadows: [sun_b]`, `lights: []`, and none at frames 1 and 2 |
| AC2 `exchanged-b-first` | B 100 lx, A 400 lx | A | as above |
| AC2 `only-b-requests` | A 400 lx `shadow: false`, B 100 lx `shadow: true` | B | none naming a light or a shadow, at any frame |

"Exchange only the illuminances" is read as both of AC1's item orders with 100 and 400 swapped. The single-request case
keeps the exchanged illuminances, so B casts while A is first, brighter and unshadowed.

## How each quantity is read

All readings are lux from the frame-0 linear target, `sceneLuxAt` at a projected plane point.

- **Unoccluded plane, both suns light it:** at (±1.8, 0, 1.2), each channel within 5% of the sum of both suns'
  illuminance × tint × sin 45° (AC1: (70.7, 70.7, 282.8) lx; AC2: (282.8, 70.7, 70.7)).
- **The side of the post and the attenuated channel:** at (±1.8, 0, 0), beside the post on each side. On the side away
  from the owner it reads the other sun's light alone (AC1, −X: (70.7, 14.1, 0)); on the side away from the loser it
  reads both suns, as the unoccluded plane does. Each channel within 5% of that channel's unoccluded value. So the
  shadow is on the owner's far side, the channel it removes is the owner's, and the loser casts nothing. A failure names
  the side, the reading, the expected lux, the channels off and the most attenuated channel with its drop.
- **The edge width:** along z from 0 to 0.9 m at x = ±1.8 on the owner's shadow side, the owner's own channel over its
  unoccluded value, with `penumbraWidth` (10% to 90% from the deepest point outward). Its predicted width is 0.69 × D ×
  tan(angle), D = (1.8 − 0.3) ÷ cos 45° the distance from the plane to the post's vertical edge along the sun, 0.69
  the 10%-to-90% share of a uniform disk's penumbra: 12.8 mm for A's 0.5° and 154 mm for B's 6°. The measured width
  must lie nearer, by ratio, the owner's prediction than the other sun's (the threshold is their geometric mean, 44 mm).
  On the base, where the first sun casts with its own angle, B's edge read 190.0 mm and A's 28.0 mm (the shadow map's
  texels and the 3 × 3 pixel reading widen the narrow one); each test logs the width it reads. A failure names both
  predictions and the measured width.
- **The report:** frame 0's `lights_over_budget` lists exactly the loser in `shadows` and nothing in `lights`. The
  unchanged view's frames 1 and 2 hold no `lights_over_budget`. With only B asking, no frame's notice names a light or a
  shadow.

## BLOCKED and INCONCLUSIVE

A run that gives no frames, a refused view, a missing frame row or a frame 0 with no linear target reads `BLOCKED:`
naming the configuration. A frame 0 with no `lights_over_budget` where a loser is due reads `BLOCKED:`. Off macOS each
test fails `INCONCLUSIVE:` (`requireMetal`) before it draws.

## Wrong programs these tests reject

- The base: the cascades bind the first sun in item order while the budget keeps the brightest. AC1 `a-first` draws A's
  shadow on +X (red removed) while the notice names `sun_a`; AC2 `exchanged-b-first` draws B's shadow; AC2
  `only-b-requests` draws no shadow, since the first sun asks for none.
- A renderer that binds the right sun's direction with the first sun's angle: the edge width.
- A report that names the wrong sun or both, or repeats the notice on an unchanged frame.
- A renderer that casts both suns' shadows or drops a sun's light: the side readings and the unoccluded plane.

## Run

`node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5530-redraft-a --testTimeout=1800000 --no-file-parallelism`.
`lane.json` keeps the folder alone: its files build `deep-gpu` with cargo.

`BASE-FAILURE.txt` is one run on the base under a test grant: all 3 tests fail, each on the configurations where the
first sun in item order isn't the budget's winner (AC1 `a-first`, AC2 `exchanged-b-first`, AC2 `only-b-requests`), and
every report check holds. No test passes on the base, so none is a guard.
