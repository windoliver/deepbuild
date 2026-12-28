# Acceptance tests for #4808: the key sun's shadow stripes a flat ground at a grazing elevation

Written first and blind, from issue #4808 (its report and two acceptance criteria) and base commit `a7d2b6384`, by a
job that never saw an implementation, any other worktree, branch, stash or pull request. The issue links no design
section (`node scripts/design-section.mjs --issue 4808` says so). The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue: the castle-at-sunset scene of `tests/acceptance/447/ac12-taste.test.ts` (a 600 m ground box, a key sun at
  4° with `shadow: true`, seen from 2 m) draws its far ground in rows that vary from row to row and hold along each row,
  the same in columns 60, 120 and 520: the sun's shadow self-shadowing the lit ground.
- At the base, for surfaces only: `tests/acceptance/447/helpers.ts` and `ac12-taste.test.ts` (how `deep-gpu run` takes
  `view3d` calls, a scene document, an inline look, `targets: ["final", "linear"]`, `<sha>.png` and `<sha>.f32`);
  `crates/deep-canvas-scene3d/src/light.rs` and `scene.rs` (a `light.sun@1` reads `illuminance`, `color` and
  `shadow`, and shines along its local −Z turned by `at.rot`); `sky.rs` (`top`, `low`, `ambient_top`, `ambient_low`);
  `crates/deep-gpu-layer/src/main.rs`'s planted table and `session3.rs` (which plant reaches the scene shader). The
  shadow shader was not read. The helpers here are copied from 447's, cut to what these tests use; nothing is
  imported across folders.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4808 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4808/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process, which the second file reuses. Every test draws on macOS's Metal device; off macOS
it fails with a message starting `INCONCLUSIVE:`, never a pass. Each test writes into its own temporary folder and
deletes it. The lane is in `lane.json`. Delete `tests/acceptance/4808/node_modules` after a run if one appears.

## The scene

One 320 × 180 frame, `tone_map: none` at unit exposure, one frame. A perspective camera at (0, 2, 0) looking at
(0, 1, 40), 50° field of view: the issue's 2 m eye, the ground from about 4 m out to the horizon in the lower half. A
600 × 0.2 × 600 m ground box, its top at y = 0, matte grey (0.5, roughness 1, no specular). A black sky with an
ambient light of 0.1 from above and below, so ground out of the sun is not black. The key sun, `light.sun@1` with
`at.rot` (−e, 0, 0), shines along −Z down at elevation e, toward the camera, as in the issue's scene. Its illuminance is
0.4π / 0.5 / sin e, so the sun adds the same reading to the ground at every elevation and a row's level is comparable
across them.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. Each test's name starts `AC<n> #4808.<id>`.

| ID | File | Test | What it asserts |
|---|---|---|---|
| AC1 `#4808.61aa5fd1` | `ac1-grazing-ground.test.ts` | `a 600 m ground seen from 2 m, nothing above it, under a key sun at 2°, 3°, 4°, 6°, 8° and 10° …` | At each elevation, the scene drawn with `shadow: true` and with `shadow: false`, `final` 8-bit PNGs. The lit ground's rows are those where every pixel of the `shadow: false` frame reads at least 24 in green (the sky is black); at least 60 such rows at each elevation. Every pixel of each such row, each channel, within one 8-bit level of the `shadow: false` frame |
| AC1's planted twin | `ac1-grazing-ground.test.ts` | `the planted twin sun_shadow_acne …` | The same check fails under `--planted sun_shadow_acne`, naming a row at 2°, 3° or 4° |
| AC2 `#4808.d42fc7bf` | `ac2-box-shadow.test.ts` | `a 6 × 4 × 2 m box standing on the ground 40 m out, under a key sun at 4° and at 10° …` | The same ground with a 6 × 4 × 2 m box (x × y × z) standing on it at (0, 2, 40), drawn with the sun at its illuminance and `shadow: true`, and with the sun at illuminance 0, `linear` targets. The ground in the box's shadow is found by geometry: each pixel's ray meets y = 0 at a point whose ray to the sun meets the box shrunk 0.5 m on every side, between the camera and 0.5 m before the box's front; lit ground beside it is ground 1.5 m or more to either side of the box, at the same depths. A pixel counts only if it and its four neighbours fall in the region; at least 150 pixels of each. The sun's share is the lit ground's mean with the sun less its mean with the sun off. The shadowed ground keeps 0% of that share within 10% (its mean with the sun less its mean with the sun off), and the lit ground's mean less the shadowed ground's mean is 100% of that share within 10% |
| AC2's planted twin | `ac2-box-shadow.test.ts` | `the planted twin loop_shadow_one …` | The same check fails under `--planted loop_shadow_one`, naming the share the shadow keeps at 4° and at 10° |

## Planted twins

- `sun_shadow_acne` (AC1) does not exist at the base; the implementer adds it to `deep-gpu`'s planted table. What it
  does wrong: the key sun's shadow is tested at each lit point's own depth with no offset of any kind (no constant,
  slope or normal offset), so a flat ground lit at a grazing angle shadows itself in rows that follow its depth. The
  AC1 twin test must fail naming at least one row at 2°, 3° or 4° (`<e>°: row <y> differs by up to <n> levels`).
  Until it exists, `deep-gpu run --planted sun_shadow_acne` is refused and the twin test fails at its refusal.
- `loop_shadow_one` (AC2) exists at the base (#485): the scene shader's light loop hands each light a shadow of 1, so
  nothing is shadowed. A fix that met AC1 by dropping the grazing sun's shadow would read as this twin. The AC2 twin
  test must fail naming the share the box's shadow keeps at 4° and at 10°.

`twins.json` maps each criterion's tag to these names, as `tests/acceptance/447/twins.json` does.

## Not yet run

The run at the base is `BLOCKED`: `deep-gpu` could not be built because the machine's disk was full
(`BASE-FAILURE.txt`). So none of the scene's numbers above has been seen drawn: the sun's direction from `at.rot`,
the ambient's and the exposure's units, the field of view as vertical, the 24-level ground floor, the pixel counts of
the box's regions, and whether `loop_shadow_one` reaches a plain material's light loop. The first run, at the base and
under each twin, checks them. If one is wrong, the fix goes to a blind redraft of this job, not to an edit.

## Readings where the issue leaves a choice

- **"Within one 8-bit level"** is read on the `final` PNG, per pixel and per channel, of every row of lit ground; rows
  that cross the horizon or the ground's far edge are not lit ground in every column and aren't counted.
- **Elevations.** "From 2° to 10°" is read as 2°, 3°, 4° (the issue's), 6°, 8° and 10°.
- **"The sun's share"** is read as what the sun adds to the lit ground, measured on the same scene with the sun's
  illuminance 0: the shadowed ground keeps only the light it has without the sun. The 10% tolerance leaves room for the
  sun's filtered shadow edge, which the 0.5 m and 1.5 m margins keep out of the regions.
- **The sun's direction.** The issue's scene lights the ground toward the camera; so do these. The box's shadow falls
  toward the camera, over the ground between it and the box.

## Not asserted, because no criterion says so

The atmosphere, the tone map, the cascades' count or reach, the shadow's edge, and the issue's own scene's pixels.
