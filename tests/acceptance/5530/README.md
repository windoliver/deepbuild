# Acceptance tests for #5530: when two suns compete, the visible shadow and the dropped light ID must agree

Written first, blind, at base commit `2f4303fcdd` ("Merge pull request #5637 …"), from issue #5530 as it read on
2026-12-13 (its three acceptance criteria and its Proof paragraph), the design sections it links and the sections they
lean on, by a job that never saw an implementation, another worktree, branch or pull request. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean:
one or two tests per criterion, plus the two planted programs the Proof names.

## What was read

- Issue #5530, live: its links into `scene.rs`, `light.rs`, `deep-scene3d-render/src/lib.rs` and `budget_notices.rs`.
- `node scripts/design-section.mjs --issue 5530`: Light and the light policy (`shadowed: 1 sun`; "each dropped shadow
  is reported by ID"; reported "once per change"), Light policy: cascades, Light policy: soft shadows (`soft` PCSS,
  `angle` the sun's apparent diameter, `contact: none` by default).
- At the base, for how the surfaces are driven: `tests/acceptance/448/helpers.ts` (imported unchanged), `448/ac8`,
  `422/policy.test.ts`, `422/cascade-cache.test.ts`, `1297/convex-sun.test.ts`, `1637/this-frame.test.ts` (a seek's
  frames); `crates/deep-gpu-layer/src/{main.rs, view3d.rs, view3d_reply.rs, view3d/budget_notices.rs,
  view3d/history.rs}`; `crates/deep-canvas-scene3d/src/{scene.rs, light.rs, light/shadowing.rs, sets.rs, sky.rs}`;
  `crates/deep-scene3d-render/src/{lib.rs, shadow.rs, scene3d.wgsl}` (the cascade binding and `cascade_pcss`);
  `crates/deep-canvas-motion/src/curve.rs` (a `hold` key); `scripts/proof-change.mjs` (`criterionId`).

## What the base does, read from source

- The scene's `sun` is the first `light.sun@1` in item order, whether or not it asks for a shadow; the cascades bind
  it, and `cascade_pcss` sizes its penumbra by its `angle`.
- The shadow budget walks the policy's order (score bucket, then ID; a sun's score is its illuminance × 2^priority),
  keeps the first sun asking for a shadow and drops every later one, by ID.
- `lights_over_budget {code, lights, shadows}` comes from the budget, once per change of its lists.

So with `sun_a` first at 100 lx and `sun_b` at 400 lx the base draws `sun_a`'s shadow and reports `sun_a` dropped; with
only `sun_b` asking for a shadow and `sun_a` first it draws no shadow at all. Neither planted name below is known to
`deep-gpu` (`bad_input`).

## Run them

```sh
scripts/lease npm ci --ignore-scripts         # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5530 --testTimeout=1800000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5530/tsconfig.json
```

The first file builds `deep-gpu` through 448's `useGpu` (`scripts/lease cargo build --locked --bin deep-gpu`, into
`$CARGO_TARGET_DIR` or `target/`) and the later files reuse its copy; so the folder runs alone (`lane.json`, `binary`).
Every test draws on macOS's Metal device; off macOS it fails with a message starting `INCONCLUSIVE:`, never passes.

## The surface used

`deep-gpu run [--planted <name>]`, one JSON line `{out, calls}` in and one out, as at the base. `view3d` with `doc`,
`look`, `size`, `frames`, `fps`, `capture`, `targets: ['linear']` and `seeks: [{after, to}]`; each frame's `frame`,
`linear` (an f32 RGBA file named by its SHA-256) and `notices`, where `lights_over_budget` is
`{code, lights, shadows}`. Nothing new is asked of the surface but the two planted names.

## The scene (the issue leaves it open)

| Part | Chosen |
|---|---|
| Document | 448's `sessionDoc` (showpiece class), a black `sky@1` with zero ambient (448's `DARK_SKY`): no ambient, no environment; `light_policy: {soft: {method: pcss, blocker_taps: 16, filter_taps: 32, max_penumbra: 32}, contact: none}` |
| Matte plane | `mark.box@1` 8 × 0.2 × 8 m, top at y = 0, material base color 1, roughness 1, `specular_level` 0 |
| Post | `mark.box@1` 0.25 × 1 × 0.25 m standing on the plane at the origin, the same material |
| Suns | `sun_a`: tint (1, 0.35, 0.2), `angle` 0.5°, `at.rot` (−45, −90, 0), from −X. `sun_b`: tint (0.2, 0.35, 1), `angle` 5°, `at.rot` (−45, 90, 0), from +X. Both 45° high, `priority` 0, `cascades` 1, `shadow_far` 6 m, `shadow` as each case says. Item order: the first named comes first |
| Illuminances | the first configuration `sun_a` 100 lx, `sun_b` 400 lx; exchanged `sun_a` 400 lx, `sun_b` 100 lx |
| View | camera at (0, 2.6, 2.6) looking at the origin, fov 40°, 960 × 600 |
| Exposure | 448's `LUX_LOOK` (tone map none, exposure log2(1000 ÷ 1.2)), so 448's `luxAt` reads lx from the linear target |
| Sampling | one frame per configuration, the look's own sampling, the same in every call |

The two possible shadows lie on opposite sides of the post, x from 0.125 to 1.125 m and z within ±0.125 m, so they
never meet.

## How each quantity is read

All from the linear target, through 448's `luxAt` (the 3 × 3 pixels about a world point's pixel, × π ÷ (ρ × 1/1000)):

- **The core** of each side: (±0.6, 0, 0), inside the shadow's umbra. **The unoccluded plane**: (±0.6, 0, 0.7).
- **Who owns the shadow** (AC1, AC2): the darker core (by luminance) reads the other sun's light alone, E × tint ×
  sin 45° per channel, and the brighter core and both unoccluded points read both suns', each channel within 2%.
- **The side of the post** (AC3): a side holds a shadow when some channel of its core reads at least 25% under the
  unoccluded point beside it.
- **The attenuated color channel** (AC3): on that side, the channel whose core loses the largest share.
- **The shadow edge width** (AC3): along z at x = ±0.6 from 0 to 0.4 m in 2.5 mm steps, that channel over the
  unoccluded point's, through 448's `penumbraWidth` (10% to 90% of the rise from the deepest point toward +z).
- **Agrees with the control**: the same one side, the same channel, and a width within the larger of 25% of the
  control's and 5 mm. **The two controls differ**: their sides differ, their channels differ, and their widths don't
  agree by that rule.

The expected values: with 100 and 400 lx, `sun_b`'s shadow leaves `sun_a`'s (70.7, 24.7, 14.1) lx where both give
(127.3, 123.7, 297.0); exchanged, `sun_a`'s leaves `sun_b`'s (14.1, 24.7, 70.7) where both give (297.0, 123.7, 127.3);
with only `sun_b` casting at the exchanged values, `sun_a`'s (282.8, 99.0, 56.6). By the tints, a shadow of `sun_b`
attenuates blue most and one of `sun_a` red; by the angles, `sun_b`'s edge at the core's x is about 59 mm wide and
`sun_a`'s about 6 mm (a texel's floor or the 3 × 3 read may widen it).

## The report

`lights_over_budget` on frame 0: exactly one, `shadows` exactly the loser's ID and `lights` empty. A frame with none
where a dropped shadow is due reads `BLOCKED:`. Repeating the unchanged view: frames 1 and 2 of the same call carry no
`lights_over_budget`. Neither dropped: no `lights_over_budget` names `sun_a` or `sun_b`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed,
white space collapsed. Each test's title starts `AC<n> #5530.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#5530.b4408776` | `ac1-brighter-owns.test.ts` (1 + twin) | 100 and 400 lx, both casting, `sun_a` first and then `sun_b` first: `sun_b` owns the shadow, the notice names `["sun_a"]`, both suns light the unoccluded plane. `notice_swaps_shadow_ids` fails naming `names ["sun_b"] as losing its shadow` |
| AC2 `#5530.67e836f9` | `ac2-exchanged.test.ts` (2) | Exchanged, `sun_a` first: `sun_a` owns the shadow, the notice names `["sun_b"]`, frames 1 and 2 carry no budget notice. Only `sun_b` casting, `sun_a` first, exchanged values: `sun_b`'s shadow is drawn, no notice names either sun |
| AC3 `#5530.efa40e14` | `ac3-controls.test.ts` (2 + twin) | The controls, `sun_b` first casting alone at 100/400 lx and `sun_a` first casting alone at 400/100 lx, differ in side, channel and width; the three competing scenes agree with their winner's control. A run of the first configuration with both illuminances exchanged by a `hold` key at frame 1 (10 fps) and a seek back to frame 0: its linear target equals a fresh process's cold frame 0 byte for byte (and frame 1's doesn't), and it reports the same `lights_over_budget`. `shadow_binds_first_sun` fails naming `sun_a first, sun_a at 100 lx and sun_b at 400 lx: the side of the post` |

The planted twins are mapped in `twins.json`.

## Planted programs

Each is reached only by `deep-gpu run --planted <name>`; the implementer adds exactly these two names.

| Name | The wrong program | Caught by |
|---|---|---|
| `shadow_binds_first_sun` | The key sun's cascades, and the shadow its receivers read, bind the first `light.sun@1` in item order, as the base does, whatever the shadow budget kept; the `lights_over_budget` notice is the shipped one | AC3: with `sun_a` first at 100 lx its shadow lies on the other side of the post from the control's |
| `notice_swaps_shadow_ids` | The picture is the shipped one; the `lights_over_budget` notice names, in `shadows`, the sun that kept its shadow in place of the one that lost it | AC1: the notice names `["sun_b"]` |

## Failures and what they name

Each failure starts with the configuration (`<first> first, sun_a at <lx> lx and sun_b at <lx> lx[, only <id>
casting]`) and names what disagrees: the core or unoccluded point with its channel, reading and expected lx; `the side
of the post`, `the attenuated color channel` or `the shadow edge width` with both readings; or the notice's names. A
missing frame or linear target, or a missing notice where one is due, reads `BLOCKED:`.

## Expected at the base

From source (see `BASE-FAILURE.txt`): AC1 fails with `sun_a` first (the darker core reads `sun_b`'s light alone); AC2's
first test passes (a guard: `sun_a` is first and wins); AC2's second fails (no shadow drawn); AC3's comparison fails
on `the side of the post` for `sun_a` first at 100 lx; AC3's seek may pass (a guard); both twins fail with `bad_input`.
