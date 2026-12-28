# Acceptance tests for #4858: the soft sun filters (pcf, pcss) still darken flat ground at a grazing sun

Written first and blind, from issue #4858 (its report, probe table and two acceptance criteria) and base commit
`a146ff74e`, by a job that never saw an implementation, any other worktree, branch, stash or pull request. The issue
links no design section (`node scripts/design-section.mjs --issue 4858` says so). The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue: #4808 gave the default tent a per-texel receiver-plane comparison; the soft filters chosen by
  `light_policy: {soft: {method: 'pcf' | 'pcss'}}` still darken the far ground of the probe scene at 2° to 10°, by up to
  9 levels (pcf) and 7 levels (pcss), in rows 178–187 of a 640 × 360 frame, the widest cascade.
- At the base, for surfaces only: `tests/acceptance/4808/` and `tests/acceptance/4808-redraft-ac2/` (helpers copied from
  there and cut to what these tests use; nothing is imported across folders); `tests/acceptance/447/helpers.ts` and
  `ac12-taste.test.ts` (the castle-at-sunset scene the issue's probe comes from: a physical sky linked to the sun, a
  filmic look at exposure 14, a sun of 100 000 lux); `crates/deep-canvas-scene3d/src/sets.rs` and `light/shadowing.rs`
  (`light_policy.soft.method` is `'pcss'` or `'pcf'`, and a `showpiece` budget class keeps it);
  `tests/acceptance/446/redraft/soft.test.ts` (a document that sets it); `crates/deep-gpu-layer/src/main.rs`'s planted
  table and `session3.rs` (which plants reach the cascades). The shadow shader was not read.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4858 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4858/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process, which the second file reuses. Every test draws on macOS's Metal device; off macOS
it fails with a message starting `INCONCLUSIVE:`, never a pass. Each test writes into its own temporary folder and
deletes it. The lane is in `lane.json`. Delete `tests/acceptance/4858/node_modules` after a run if one appears.

## The scenes

Both use the issue's probe camera, at a smaller frame: 320 × 180, a perspective camera at (0, 2, −14) looking at
(0, 1.5, 30), 65° field of view, so the ground runs from about 3 m out to the horizon, its far edge (300 m) in frame,
in the widest cascade. A 600 × 0.2 × 600 m ground box of matte 0.2 (roughness 1, no specular), its top at y = 0. The
key sun, `light.sun@1` with `at.rot` (−e, 0, 0), shines along −Z down at elevation e, toward the camera. Each document
sets `light_policy: {soft: {method}}` with `budget.class: showpiece`.

- **AC1, the open ground** (the issue's probe): a physical sky linked to the sun (`sky@1 {atmosphere: 'physical', sun:
  'sun'}`), the sun at 100 000 lux, the `final` target through a filmic look at exposure 14. Nothing above the ground.
- **AC2, the ground with a box**: an 8 × 4 × 2 m box (x × y × z) of the same matte at (0, 2, 10), 24 m from the camera,
  near enough that its 10° shadow spans many rows.
  A black sky with an ambient of 0.1 from above and below, so the box's shadow is not black and the sun's share can be
  measured by switching the sun off; `tone_map: none`, `linear` target. The sun's illuminance is 0.4π / 0.2 / sin e, so
  it adds the same reading to the ground at every elevation.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. Each test's name starts `AC<n> #4858.<id>`.

| ID | File | Test | What it asserts |
|---|---|---|---|
| AC1 `#4858.4597e157` | `ac1-open-ground.test.ts` | `light_policy.soft.method pcf: the issue's probe … 2°, 4°, 6°, 8° and 10° …` and the same for `pcss` | For each method, each elevation drawn with `shadow: true` and `shadow: false`, `final` 8-bit PNGs. Lit ground is every pixel whose four corners' rays meet y = 0 within the ground's top, 2 m in from its edges (nothing stands on it, so all ground is lit): rows 90–179. Every such pixel, each channel, within one 8-bit level of the `shadow: false` frame; one failure per method and elevation names the worst row and level and lists every row off by more than one. The view must hold at least 60 such rows and lit ground 150 m out or farther, and the lit ground's mean over its channels with `shadow: false` must lie in 4..251, so it is neither black nor clipped and a level's difference can show |
| AC1's planted twin | `ac1-open-ground.test.ts` | `the planted twin sun_shadow_acne, … under pcf …` and `… under pcss …` | The same check fails under `--planted sun_shadow_acne`, naming `<method> <e>°: row <y> differs` |
| AC2 `#4858.d28ba55c` | `ac2-box-shadow.test.ts` | `light_policy.soft.method pcf: an 8 × 4 × 2 m box … under a key sun at 2°, 4° and 10° …` and the same for `pcss` | For each method and elevation, the scene drawn with the sun at its illuminance and at 0, both `shadow: true`, `linear` targets. The ground in the box's shadow is found by geometry: each pixel centre's ray meets y = 0 at a point whose ray to the sun meets the box shrunk 1 m on every side but its foot, which stays on the ground, and lies 1 m or more before the box's front. Lit ground is ground at the same depths 3 m or more beside the box, within 40 m of the centre line. A pixel counts only if it and its four neighbours fall in the region; at least 150 of each. The sun's share is the lit ground's mean with the sun less its mean with the sun off. The shadowed ground keeps 0% of that share within 10%, and the lit ground's mean less the shadowed ground's mean, both with the sun, is 100% of the share within 10% |
| AC2's planted twin | `ac2-box-shadow.test.ts` | `the planted twin sun_shadow_dropped_at_grazing, … under pcf …` and `… under pcss …` | The same check fails under `--planted sun_shadow_dropped_at_grazing`, naming the share the shadow keeps at 2°, 4° and 10° |

## Planted twins

`twins.json` maps each criterion's tag to its twin.

- `sun_shadow_acne` (AC1) exists at the base (#4808): the key sun's shadow is tested at each lit point's own depth with
  no offset of any kind. Drawn at the base, it reaches both soft filters: under `pcf` and `pcss` its `shadow: true`
  frames differ from the base's, and the open ground is off by up to 15 levels at 4° (`TWINS-RUN.txt`). A fix that
  makes the soft filters hold the ground by an offset alone, rather than by comparing each tap at the receiver's depth
  there, still has to keep this plant failing. The AC1 twin tests must fail naming, for each method, a row at one of
  2°, 4°, 6°, 8° or 10° (`<method> <e>°: row <y> differs by up to <n> levels`). The more specific wrong program, the
  soft filters' taps all compared at the point's one biased depth (the issue's likely cause), is what the base itself
  draws; `BASE-RUN.txt` shows the check failing on it.
- `sun_shadow_dropped_at_grazing` (AC2) exists at the base (#4808's redraft): the key sun's shadow is taken as 1 at
  every receiving point where the sun stands 15° or less above the surface. Drawn at the base, it reaches both soft
  filters: the open ground's `shadow: true` frames equal the `shadow: false` ones at 2° and 4°. A fix that met AC1 by
  dropping the soft filters' shadow at grazing elevations would read as this twin. The AC2 twin tests must fail, under
  each method, naming `<method> <e>°: the ground in the box's shadow keeps` at 2°, 4° and 10°.
- Under either plant, pcf and pcss draw the same frames, so the plants may stand in for the soft filter rather than
  act inside it. They are kept because each is a wrong program the check must fail on, and the base itself, which draws
  the two methods differently, is the issue's own wrong program for AC1.

## Run at the base

`BASE-RUN.txt`: both AC1 tests fail at the base, as the issue reports (pcf off by 3, 7, 9, 10 and 8 levels at 2°, 4°,
6°, 8° and 10°; pcss by 3 and 7 at 2° and 4°, within a level at 6° to 10°). Both AC2 tests pass: the base's soft
filters cast the box's shadow. All four twin tests pass, each twin failing its check as named (`TWINS-RUN.txt`).

## Readings where the issue leaves a choice

- **"Each row of the lit ground … within one 8-bit level"** is read on the `final` PNG, per pixel and per channel, for
  every pixel wholly on the ground; a pixel crossing the ground's far edge or the horizon is not lit ground.
- **Elevations.** "From 2° to 10°" is read as 2°, 4°, 6° (the issue's), 8° and 10° for AC1; 2°, 4° and 10° for AC2.
- **The frame.** The issue's probe at 320 × 180 instead of 640 × 360, to run quickly; the camera, sky, look, ground and
  sun are the probe's.
- **"The sun's share"** is what the sun adds to the lit ground, measured on the same scene with the sun's illuminance 0;
  the shadowed ground keeps only the light it has without the sun. AC2 uses a constant-ambient sky rather than the
  physical one because the physical sky is lit by the sun, so switching the sun off would also take the sky's light
  away. The 10% leaves room for the filtered shadow edge, which the 1 m and 3 m margins keep out of the regions.
- **Scene choices checked against the base.** Two of the scene's numbers were set after a first run at the base showed
  the geometry, not the renderer, at fault: the box first stood 44 m out, where its 10° shadow covered 24 pixels, and
  its core shadow first shrank the box at its foot too, which lifts the 2° core behind the camera. The 4..251 range of
  AC1's guard follows the base's reading of the dark 2° ground (about 7 on average). No expected value was taken from
  the base: one level, and 0% and 100% of the sun's share within 10%, are the issue's and the 4808 suites'.

## Not asserted, because no criterion says so

The default tent (#4808's suites hold it), the atmosphere, the tone map, the cascades' count or reach, the width of
the soft penumbra, and pixels off the ground.
