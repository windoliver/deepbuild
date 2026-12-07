# Blind redraft of #4808's AC2: a box on the grazing-lit ground still casts its shadow there

Written blind, from issue #4808, base commit `2d3d772a4` and the first draft's conventions, by a job that never saw
an implementation, another branch, a later commit, a worktree, a stash or a pull request. The issue links no design
section (`node scripts/design-section.mjs --issue 4808` says so). The implementing agent doesn't edit these files
(AGENTS.md, Proof).

## Why a redraft

The first draft's AC2 test (`tests/acceptance/4808/ac2-box-shadow.test.ts` at `7d259314b`) passed on the
implementation, and its planted twin `loop_shadow_one` (#485's) did not fail. At the base, in
`crates/deep-scene3d-render/src/scene3d.wgsl`, `P_SHADOW_ONE` is read only in `answer_light`, the loop that serves a
material operator's own `light` response (`if HAS_LIGHT && !catches`). A plain `material@1`, as the ground and the box
are, takes the key sun's cascade shadow in `direct`'s other branch (`lit = lit_share(...) * contact_at(...)` where
`lights.count.y == i + 1u`), which never reads that bit. So `--planted loop_shadow_one` left the box's shadow as it
was, and the twin could not fail. This redraft keeps the criterion's check and names a twin that reaches that branch.

## What was read

- The issue: the castle-at-sunset ground under a key sun at 4°, `shadow: true`, striped by the cascades' self-shadowing
  (acne); AC1 asks the lit ground at 2° to 10° to read as with `shadow: false`, AC2 asks a box still to shadow it.
- The first draft at `7d259314b`: its README, `ac2-box-shadow.test.ts`, `helpers.ts`, `lane.json`, `tsconfig.json`,
  `twins.json`, for conventions and the scene. Nothing else from any other commit.
- At the base: `crates/deep-scene3d-render/src/scene3d.wgsl` (`answer_light`, `direct`, the `P_*` bits);
  `crates/deep-gpu-layer/src/main.rs`'s planted table and `session3.rs` (which plant sets which shader bit);
  `crates/deep-scene3d-render/src/planted.rs` and `local.rs` (the renderer's and the cascades' plants);
  `scripts/lease`.

## The criterion and its test

| ID | File | Test | What it asserts |
|---|---|---|---|
| AC2 `#4808.d42fc7bf` | `ac2-box-shadow.test.ts` | `a 6 × 4 × 2 m plain-material box standing on the plain-material ground 40 m out, under a key sun at 4° and at 10° …` | Each elevation drawn twice, the sun at its illuminance and at 0, both `shadow: true`, `linear` targets. The ground in the box's shadow is found by geometry: each pixel's ray meets y = 0 at a point whose ray to the sun meets the box shrunk 0.5 m on every side, and lies 0.5 m or more before the box's front. Lit ground is ground at the same depths 1.5 m or more beside the box. A pixel counts only if it and its four neighbours fall in the region; at least 150 of each. The sun's share is the lit ground's mean with the sun less its mean with the sun off. The shadowed ground keeps 0% of that share within 10%, and the lit ground's mean less the shadowed ground's mean, both with the sun, is 100% of the share within 10% |
| AC2's planted twin | `ac2-box-shadow.test.ts` | `the planted twin sun_shadow_dropped_at_grazing …` | The same check fails under `--planted sun_shadow_dropped_at_grazing`, naming the share the shadow keeps at 4° and at 10° |

The ID is the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space collapsed.

## The scene

The first draft's, which drew the box's shadow on the implementation: one 320 × 180 frame, `tone_map: none` at unit
exposure. A perspective camera at (0, 2, 0) looking at (0, 1, 40), 50° field of view. A 600 × 0.2 × 600 m ground box,
its top at y = 0, and a 6 × 4 × 2 m box at (0, 2, 40), both a plain `material@1` (base_color 0.5 grey, roughness 1,
specular_level 0), with no material operator, so both take the key sun in `direct`'s plain branch. A black sky with an
ambient of 0.1 from above and below. The key sun, `light.sun@1` with `at.rot` (−e, 0, 0), shines toward the camera
down at elevation e; its illuminance 0.4π / 0.5 / sin e. The box's shadow falls toward the camera.

## The planted twin

`sun_shadow_dropped_at_grazing` does not exist at the base; the implementer adds it to `deep-gpu`'s planted table.
What it does wrong: in the scene shader, the key sun's shadow factor (the light at `lights.count.y`: the cascades'
`lit_share` times `contact_at`) is taken as 1 at every receiving point where the sun stands 15° or less above the
surface, that is where `dot(n, toward the sun) <= sin 15°`, in both `direct`'s plain branch and `answer_light`. Every
other light's shadow, and the key sun's above 15°, is left as it is. This is a fix that met AC1 by dropping the sun's
shadow at grazing elevations: a flat ground under a sun at 2° to 10° draws as with `shadow: false`, and the box's shadow
on it is gone. The 15° keeps the 10° case clear of the comparison's rounding. Under it the ground in the box's shadow
keeps about 100% of the sun's share at both elevations, so the twin test must fail naming
`4°: the ground in the box's shadow keeps` and `10°: the ground in the box's shadow keeps`.

Until it exists, `deep-gpu run --planted sun_shadow_dropped_at_grazing` is refused and the twin test fails at the
refusal. No plant at the base drops the key sun's shadow for a plain material: `loop_shadow_one` reaches only the
operator loop, `shadow_brightens` inverts the shadow (`2 − lit`) rather than dropping it, and the cascades' plants
(`cascade_unsnapped`, `cascade_no_penumbra_reach`, `cascade_filter_in_texels`, `cascade_cache_keeps_stale`) keep it.

`twins.json` maps the criterion's tag to the twin.

## Run it

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked --bin deep-gpu
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4808-redraft-ac2 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4808-redraft-ac2/tsconfig.json
```

The file brings `deep-gpu` up to date through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process. It draws on macOS's Metal device; off macOS each test fails with a message starting
`INCONCLUSIVE:`, never a pass. Each test writes into its own temporary folder and deletes it. The lane is in
`lane.json`. Delete `tests/acceptance/4808-redraft-ac2/node_modules` if one appears.

## Readings where the issue leaves a choice

- **"The sun's share"** is what the sun adds to the lit ground, measured on the same scene with the sun's illuminance 0;
  the shadowed ground keeps only the light it has without the sun. The 10% leaves room for the filtered shadow edge,
  which the 0.5 m and 1.5 m margins keep out of the regions.
- **"That ground"** is AC1's: the flat ground under a grazing key sun with `shadow: true`; 4° (the issue's) and 10° (the
  top of AC1's range) are drawn.

## Not run

What the base run saw is in `BASE-RUN.txt` (or `BASE-FAILURE.txt` if it was blocked). The twin cannot fail on its wrong
program until the implementer adds `sun_shadow_dropped_at_grazing`; at the base it fails at the refusal.
