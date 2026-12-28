# Blind acceptance tests of #6326: finals draw flakes and retroreflection, as the real-time frame does

Written blind from the issue, the design (canvas primitives: Material, Material: slabs, Sky and Export: path-traced
finals), GLOSSARY.md, AGENTS.md, ADR 0001 and the base, commit `b045c52d13` of the branch
`worktree-github-issue-1396-2c5b2d`, on top of main. No implementation of #6326 was read, and no shader or table code.

At the base only surfaces and names were read: the suites 178, 428, 448, 1396, 2773, 4008, 6279, 6284, 6303 and 6306,
`scripts/parity-suite.mjs` and its `.json`, `scripts/truth-lane.mjs`, the documents under `parity/truth`, the field
readers of the scene crate, the arguments of `deep-gpu run`, and parts of three of the crates' own tests
(`materials_in_a_final.rs`, `raster_as_its_final.rs` and `every_light_alike.rs`). The expected values come from #428's
f64 evaluation (`../428/reference.ts`), from the issue's own limits, and from holding one renderer to the other.

## Criteria, tests and wrong programs

Each criterion has two tests in its file: one on the program as built, one on the wrong program.

| AC | ID | File | What is read | Wrong program, and what it must read |
| --- | --- | --- | --- | --- |
| 1 | `#6326.cc7d48b4` | `flake-cells.test.ts` | the center pixel of each of 10,000 cells, bright when above half the brightest: the final of #428's panel against the f64 evaluation, and the final of a one-slab panel against its real-time frame | `final_without_flakes_or_retroreflection`: fails both panels, naming a cell of each |
| 2 | `#6326.10e7d9bc` | `retroreflective-panel.test.ts` | the mean of the four center pixels of #428's panel in a final, at 0°, 20°, 40° and 60°, within 1% of `brdfCos` at those pixels' own rays | `final_without_flakes_or_retroreflection`: under 1% of the reference at 40°, and fails naming `retro_100` |
| 3 | `#6326.7aed1036` | `balls.test.ts` | the linear mean of two balls under three lights, real time within 1% of the final | `final_without_flakes_or_retroreflection`: fails, naming each ball |
| 4 | `#6326.606dbfcb` | `furnace.test.ts` | nine balls in a white furnace in both renderers: no ring above 1.01, no metal ball under 0.99 | `published_flakes_and_retroreflection`: fails, naming the glass |
| 5 | `#6326.3896c531` | `two-tone-sky.test.ts` | the mean of the tilted panel at retroreflection 0 and 1, real time within 2% of the final, and the final at 1 under 0.9 of the final at 0 | `published_flakes_and_retroreflection`: fails, naming `retro_100` |
| 6 | `#6326.3326d844` | `lane.test.ts` | the two rows' requests and verdicts, their lit fraction, linear means and ablation | `lobe_dropped`: both rows `FAIL`, each naming its lobe |

`twins.json` maps each criterion to its wrong program.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 RUSTC_WRAPPER= CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6326 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6326/tsconfig.json
```

Each file builds `deep-gpu` with the test seam under `scripts/lease`, and `lane.test.ts` builds `deep-oracle` too.
Without ray queries a run reads `BLOCKED:`, without a build grant `INCONCLUSIVE:`; neither is a pass. The two lane runs
share one store, so each row's finals are traced once.

The job that wrote these tests ran none of them. Expected at the base: the first tests of criteria 1 to 5 fail on their
readings (criterion 5's on the two finals, which are equally bright), their second tests on an unknown planted name, and
both of criterion 6 because the lane has no such row.

## Readings

- **The cells (1).** Computed in f64: of #428's 10,000 cells, 432 are bright, 9,514 dark and 54 within 0.1° of the edge.
  Of the slab panel's, 452, 9,496 and 52. The slab's cells are 1 mm, the design's default, so its panel is #428's at a
  tenth of the size, seen from a tenth of the distance: about 9 px a cell in both. A simulation of 64 samples a pixel
  under the sun's default disc put no judged cell on the wrong side in 20 trials of each panel.
- **The slab's margin (1).** Which cells lie near the edge is the f64 evaluation's to say, so the real-time frame is held
  to that evaluation first. Were the slab's cells hashed otherwise, that check says so, and not the one on the final.
- **Three lights (3).** Each light alone, so that no light hides another's error. The ball, the camera and the sun's
  direction are the truth lane's. Under the sun and the point light the frame is 1024 px across, because the real-time
  frame widens a highlight where the normal turns within a pixel, and at a small size that alone could take the 1%.
  Pixels at the ball's outline are left out: a final averages the background into them.
- **The furnace (4).** "At most 1.01" is read in eight rings of equal area from the center to the outline, so an excess
  at one angle can't hide behind a loss at another. "At least 0.99" is read over the whole metal ball. The flakes are
  criterion 3's, 1 cm at `coat_roughness` 0.3. The glass has roughness 0 and no thickness.
- **The two-tone sky (5).** `ambient_top` is white, `ambient_low` black, and the sky names no `environment`. Its light is
  mixed evenly by the direction's height: 1 straight up, 0.5 at level height, 0 straight down. #448's
  `ac9-sky-ambient.test.ts` holds the same sky. `top` and `low` make another one, a gradient above the horizon whose
  `low` also fills everything below it, so with `low` black it is black at level height already. The first version of
  this test used that sky; the agent that asked for the suite then said what the fields mean, and nothing else.
- **Seen level (5).** The camera is orthographic, so every ray is level. #428's lobe under this sky, summed in f64, reads
  0.9994 at retroreflection 0, where the panel mirrors the white top, and 0.5002 at 1, where it sends back the level
  light. The 2% is of the final's own reading. At the base both renderers ignore the field under a sky and so agree, so
  the first test also asks that the final at 1 reads under 0.9 of the one at 0.
- **The lane's rows (6).** "As its other lobes' rows do" is read as the row's `PASS`, at least 95% of the sphere under
  ΔE2000 2, linear means within 1% in each channel, and at least 1% of the sphere's pixels changed on both sides with
  the lobe at 0. No expected albedo is added.

## Assumed surfaces

1. `deep-gpu run --planted final_without_flakes_or_retroreflection` draws a final's flakes, the cells of a stack's
   `flake` slab and retroreflection as the base does, and leaves real-time frames alone.
2. `deep-gpu run --planted published_flakes_and_retroreflection` draws a real-time frame's flakes and retroreflection as
   the base does, and leaves finals alone.
3. A stack's flake cells hash seed 0 and are cut in the part's own space from its center, as a `material@1`'s are.
4. The two rows of `scripts/parity-suite.json` state `document`, `lobe`, `samples` and `size` as the lane's other lobe
   rows do, and their documents hold one `ball@1` whose `material@1` carries the lobe in `flakes` or `retroreflection`.
