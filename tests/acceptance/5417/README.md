# #5417 blind acceptance tests: KHR_animation_pointer channels and their dropped list

Written blind from issue #5417, the design and the base commit `50492e255e269d964befb5c37abb740e6a3e52c6` (the head of
PR #5411, #526's skinned playback, which #5417 follows). No implementation of #5417 was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5417: its Field still open (Pointers) and its two criteria.
- `node scripts/design-section.mjs --issue 5417`: Asset: skinned playback in `docs/canvas-primitives.md`, its Pointers
  line and its Semantics (a clip's channels share one local time, its span is its longest channel's, a shorter channel
  holds its last key; pointer channels key material numbers through the material buffer); Material: texture maps, which
  it links. `AGENTS.md`, and the Proof section of `docs/technical-design.md` with `tests/acceptance/1832/README.md` (the
  line form of a twin).
- For surfaces only, at the base: `crates/deep-gpu-layer/src/fed.rs` (`view3d`'s `evaluate` readings),
  `crates/deep-canvas-scene3d/src/skinning.rs` (`items/<id>#<node>/world`), `crates/deep-canvas-scene3d/src/scene.rs`
  (a file's directional light becomes the sun `<item>#light<k>`, its `illuminance` the file's `intensity`),
  `crates/deep-canvas-scene3d/src/gltf/probe.rs` (`animations[k].dropped`, `maps_pointer`),
  `crates/deep-canvas-scene3d/src/gltf/skinned.rs` (clip channels), `crates/deep-canvas-scene3d/src/gltf/walk.rs`
  (an imported material's `base_color` is its `baseColorFactor`, 4 numbers), `crates/deep-gpu-layer/src/textures.rs`
  (`receipt.warnings`, `what: animation_pointer`), and the suites `tests/acceptance/423`, `435/import`,
  `526/evaluation`, `1988` and `1984-redraft-a`, whose helpers this suite imports read only.

## Criteria and tests

| Criterion | ID | Tests | Wrong program |
| --- | --- | --- | --- |
| A clip whose `KHR_animation_pointer` channels key a node's rotation and a material's base color plays both, each within 1e-6 of an f64 reference at 20 sampled times | `#5417.7fc9f544` | `ac1-pointers-play.test.ts`: `#5417.7fc9f544 a clip whose pointers key the lid's rotation and its material's base color plays both, …` | the base, which skips pointer channels (fails at its assertions) |
| A pointer at a light's intensity is listed in the probe's `animations[k].dropped` and warned on the item, and the light is unchanged at every sampled time | `#5417.8a4cd25f` | `ac2-light-dropped.test.ts`: `… the probe lists the light's intensity pointer, and only it, in glow's dropped, and the view warns on the item once, naming it`; `… while glow plays its rotation pointer on the lid, the light keeps the file's intensity at each of 20 sampled times`; `… planted pointer_light_applied plays the light's intensity pointer and fails, naming the light` | twins `light-pointer-mapped` and `pointer-warnings-unsaid` (`twins.json`) for the first test; the base for the other two |

The fixture (`fixtures.ts`), built in code: a .glb with nodes `stand` (at (0, 0.5, 0) m), its children `lid` (a 0.4 m
square at (0.3, 0, 0) m, material 0 `paint`, base color (0.5, 0.5, 0.5, 1) at rest) and `lamp` (one directional
`KHR_lights_punctual` light, intensity 3), and two clips, every channel a `KHR_animation_pointer`, every sampler LINEAR:

- `turn_fade`: `/nodes/1/rotation` keyed at 0, 0.35 and 1.5 s (20°, 140° and the negated 230° about (0.2, 1, 0.1), so
  the last step takes the shorter arc), and `/materials/0/pbrMetallicRoughness/baseColorFactor` keyed at 0, 0.6, 1.25
  and 2 s, so the rotation holds its last key from 1.5 s while the color still moves.
- `glow`: `/nodes/1/rotation` keyed from 0° to 90° over 2 s, and `/extensions/KHR_lights_punctual/lights/0/intensity`
  keyed 12, 40 and 7 at 0, 0.8 and 2 s.

Each item is placed at the origin with its clip from 0 s; `view3d` draws 20 frames at 10 fps, so the sampled times are
0, 0.1 … 1.9 s. The f64 reference reads the file's own keys (f32 as stored) and samples them by glTF's LINEAR rule
(lerp; slerp along the shorter arc for rotations), with `../526/evaluation/rig.ts`'s sampler; the lid's world is
stand × lid(T, R(t), S). Fixture guards assert, before anything runs, that each keyed value differs from its value at
rest by more than 0.01 at every sampled time (more than 1 for the intensity), that a longer-arc slerp moves the lid by
more than 0.01, and that at least 3 sampled times fall after the rotation's last key while the color still moves.

## Twins

Kept in line form (`twins/<twin>/lines.json`), each find matched against the base:

- `light-pointer-mapped` (`crates/deep-canvas-scene3d/src/gltf/probe.rs`): adds the arm
  `["extensions", "KHR_lights_punctual", "lights", _, "intensity"] => true` to `maps_pointer`, so the import claims a
  field for a light's intensity: `glow`'s `dropped` is empty and no warning is given. The first `#5417.8a4cd25f` test
  fails at its `dropped` assertion.
- `pointer-warnings-unsaid` (`crates/deep-gpu-layer/src/textures.rs`): removes the loop that adds an
  `animation_pointer` warning per dropped pointer to the receipt. The probe still lists the pointer; the first
  `#5417.8a4cd25f` test fails at its warnings assertion.

The planted program `pointer_light_applied` can't be written as lines at the base, which plays no pointer channel. It
is reached as `deep-gpu run --planted pointer_light_applied`, as #526's suites reach theirs, and isn't named in
`twins.json`: the third `#5417.8a4cd25f` test runs it itself. What it must do: everything the real program does, except
that a `KHR_animation_pointer` channel at `/extensions/KHR_lights_punctual/lights/<k>/intensity` is sampled and
written to that light's `illuminance` at each evaluated time (it may still list the pointer in `dropped` and warn). Under
it the lid still plays `glow`'s rotation within 1e-6, and the light's reading differs from the file's 3, so the
light-unchanged check fails naming `light lidded#light0`; the test passes only when that check catches it.

## How each test fails on the base

- `#5417.7fc9f544`: the base's clip reader skips every channel without `target.node`, so `turn_fade` plays nothing:
  `items/lidded#lid/world` stays at rest, more than 0.01 from the reference at every sampled time, and
  `items/lidded/materials/0/params/base_color` reads null (or the call is refused); `none(failures)` fails.
- First `#5417.8a4cd25f` test: expected to pass on the base, which already lists unmapped pointers in `dropped` and
  warns on them (#435); it proves itself on its two line twins.
- Second: the lid's rotation pointer doesn't play, and `items/lidded#light0/params/illuminance` reads null; `none` fails.
- Third: the base doesn't know `pointer_light_applied`; if it refuses it, `deep-gpu` exits non-zero or answers
  `ok: false` (an assertion); if it ignores it, the lid's rotation doesn't play and `none(lid)` fails.

No base reading was taken here (no cargo, no binary, no `vitest` run on this machine); the base and head readings go
through the run coordinator.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5417 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/5417/tsconfig.json --noEmit
```

Each file builds `deep-gpu` (`cargo build --locked --bin deep-gpu`, through `../423/helpers.ts`) into the checkout's
target folder, or `$CARGO_TARGET_DIR`. The probe half of the first `#5417.8a4cd25f` test runs anywhere; every `view3d`
run draws on the Metal device and reads INCONCLUSIVE off macOS. The numbers are read on the CPU (`evaluate`), but the
only surface that answers them is `view3d`, which draws.

## Surfaces invented here (mine, beyond the issue and the design)

1. `items/<item>/materials/<k>/params/base_color` in `view3d`'s `evaluate`: the base color of the asset's glTF material
   `k` as evaluated at the frame's time, 4 numbers in the `material@1` form the import gives it (linear RGBA, as
   `baseColorFactor` holds it), the material buffer's value after pointer channels apply.
2. `items/<item>#light<k>/params/illuminance` in `evaluate`: the illuminance of the sun the base already makes of the
   file's directional light `k`, at the frame's time, a number.
3. `items/<item>#<node>/world` (#526's) for a node that no skin lists and that only a pointer channel moves, with the
   item at the origin: the node's world matrix, column-major.
4. The planted name `pointer_light_applied`, as above.
5. The probe's `animations[k]` keep #435's `{name, channels, dropped}` in file order; the warning keeps #435's
   `{item, what: "animation_pointer", animation, pointer}`.

## What the suite does not prove

- Pointers at a node's translation, scale or weights, a mesh's weights, or material numbers other than base color
  (emission strength, metallic, roughness, alpha cutoff, transmission, texture transforms); STEP and CUBICSPLINE
  pointer samplers; pointers at cameras or unread extensions (#435's AC6 covers their `dropped` listing).
- That the base color reaches the pixels: the color is read from `evaluate`, not from the drawn frame, and nothing
  checks that the material recompiles never.
- The light's color or direction under the clip; only its illuminance is read.
- Blending of several placements, wrapping past a clip's span, and seeking.
