# Acceptance tests for #1934: emission under a coat is dimmed by the coat

Written blind from the issue, the design sections it links and the base commit `0f880034dd`, before any implementation was seen.

## Assumed surfaces

The issue asks for one planted program in each of its first five criteria and names none. They are `deep-gpu run --planted <name>`:

- `emission_outside_coat` (AC1): in raster, a surface's emission is added outside its coat, as at the base. The `emission` target and the final keep the rule.
- `emission_under_full_coat` (AC2): in raster, emission is multiplied by 1 − F instead of 1 − coat × F wherever `coat` is above 0.
- `emission_target_undimmed` (AC3): the core's `emission` target holds emission × emission_strength without the coat's share. The frame's own color keeps the rule.
- `final_emission_outside_coat` (AC4): the path tracer adds a surface's emission outside its coat, as at the base. Raster keeps the rule.
- `emission_dimmed_without_coat` (AC5): in raster, emission is multiplied by 1 − F whatever `coat` is, 0 included.

AC6 names no planted program and has none. The rest is the base's own: `view3d` calls with `emission`, `emission_strength`, `coat` and `coat_roughness` on a material, each frame's `linear`, `final` and `pre_tone` targets, a `gpu.pass@1` item that reads the core's `color` and `emission` targets, and finals through `export: {frames: path_traced}`.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1934/ac1-coated-plate-in-raster.test.ts
```

Run one file at a time, on macOS. Each file builds `deep-gpu` with the test seam through `scripts/lease`. AC1 to AC3 need no hardware rays; AC4, AC5 and AC6 trace finals, and an adapter that grants no `ray_query` reads BLOCKED there. A build without a grant reads INCONCLUSIVE. AC5 also exports the merge base into `target/acceptance-1934-base/<commit>` and builds it there, into that tree's own target folder.

## The fixture

Two plates 1 m across and 2 mm thick stand side by side in one 512 × 512 px frame, seen 2.4 m wide by an orthographic camera under a black sky with no light. Both are black and glow with `emission: [1, 1, 1]`. `lacquered_glow` has the coat, and `bare_glow` is its twin with `coat: 0`. Both turn about the axis through their two centers, so their faces stay in one plane and neither lights the other in a final. Along that view n·v is the cosine of the turn at every pixel. The look has no tone map and an exposure of scale 1.

A reading is the mean of the `linear` target over the middle 80% of a plate's face on each axis, 170 px across and 170, 84 or 28 px down. The plate's edges are left out: a side face has another angle to the camera.

## What each file proves

The expected values are the issue's. They are glTF's coated_emission = emission × (1 − clearcoat × clearcoat_fresnel) with Schlick's F = 0.04 + 0.96 × (1 − n·v)⁵: F is 0.0400 at 0°, 0.0700 at 60° and 0.4099 at 80°.

| Criterion | File | What is read, and why the numbers hold |
| --- | --- | --- |
| AC1 `#1934.cd4cf542` | `ac1-coated-plate-in-raster` | The plate over its twin with `coat: 1`: 1 − F is 0.9600, 0.9300 and 0.5901. Emission outside the coat reads 1.000 at each angle, 4%, 8% and 69% off. |
| AC2 `#1934.658bb043` | `ac2-coat-weight-and-roughness` | The plate at 80° with `coat: 0.5`: 1 − 0.5 × 0.4099 is 0.7950, at `coat_roughness` 0.03 and at 0.5. The Fresnel at full weight reads 0.590. |
| AC3 `#1934.42890278` | `ac3-emission-target` | A pass puts the core's `emission` target in place of the frame's color, and the `pre_tone` target gives it back, as in #431's suite. At 80° with `coat: 1` it reads 0.590 of its twin. The target holds half floats, whose step near 0.59 is 0.0005. |
| AC4 `#1934.3a096386` | `ac4-final-agrees` | The same three frames in raster and as finals at 512² and 4,096 samples, region mean against region mean. Undimmed, the final reads 1 ÷ 0.5901 = 1.69 × raster at 80°. `match` is wide open, as #2773's `finalCall` sets it, so the region mean alone judges the final. The default guard couldn't judge it: it averages the log luminance of the whole frame, where the plate at 80° covers 3%, so the planted tracer moves it by about 0.02 EV of the 0.33 allowed. Its overlap limit of 0.99 could refuse a plate 37 px high for one row of edge pixels. |
| AC5 `#1934.68cd7479` | `ac5-nothing-else-moves` | The hashes of the `linear` and `final` targets of the corpus below, by this build and by the merge base's own. Every document that differs is listed; one that has no material that glows under a coat fails the test. |
| AC6 `#1934.6cd0be51` | `ac6-taste` | Six pictures from this run, the three angles in raster and traced, written to `docs/evidence/1934/`, and the call recorded on exactly those. |

## The corpus of AC5

| Document | What it is | Frames |
| --- | --- | --- |
| `castle` | `packs/examples/castle.json` in its look, with bloom | raster |
| `storybook_castle` | `packs/examples/storybook-castle.json` in its look: five glowing materials | raster |
| `surfaces` | `packs/examples/surfaces.json` in the castle's look, which holds the roles it names | raster |
| `oracle_emissive_blocker` | `parity/oracle/emissive-blocker.json`: a glowing block at strength 40 | raster and final |
| `oracle_metal_rough_grid` | `parity/oracle/metal-rough-grid.json` | raster |
| `bare_glow_gallery` | Drawn here: five balls that must not move. One glows bare, one glows through sheen, a lacquer and a car paint have a coat and no glow, and a coated lamp has `emission_strength: 0` | raster and final |
| `lacquered_glow_gallery` | The same with a sixth ball that glows under a coat | raster and final |

No scene document in the repository has emission and a coat on one material, so the gallery's sixth ball is there to be the one that changes. The run prints the list and writes it to `target/acceptance-1934/changed-documents.json`, each document by ID with its old and new hashes.

The merge base is `git merge-base HEAD origin/main`, found when the test runs. Once this change is on main the two builds are the same and the list is empty; the test doesn't ask for an entry, so it stays green.

## The taste call

`ac6-taste` reads INCONCLUSIVE until `TASTE.json` stands in this folder. It must hold `issue: 1934`, `criterion: "#1934.6cd0be51"`, `verdict: "looks_right"` or `"looks_wrong"`, `who` made the call, `when` in ISO 8601, and `screenshots`: the six file names, each with the SHA-256 of the picture that was judged. The run prints the names and hashes. Other pictures than the judged ones read INCONCLUSIVE again.

## What never ran

No test in this folder ever ran, at the base or anywhere else. One run of AC1's file was asked for at the base under the throttle; no grant came in about 15 minutes and it was given up. No `deep-gpu` built from the base was at hand either, so no document here was ever given to the renderer, and the merge base was not built.

Checked without the test runner:

- `tsc -p tests/acceptance/1934/tsconfig.json` is clean, and `alone-lint`, `twins-lint`, `repo-rules` and `public-text` name no file of this suite.
- The expected values and the 1.69 come from f64 arithmetic on the issue's formula.
- The pass that shows the `emission` target has the steps #431's own pass has, without the sum. The castle and the surfaces are drawn in the looks and packs that #422's and #2215's suites give them, the storybook castle as #6093's suite draws it.

Expected at the base: the first tests of AC1, AC2 and AC3 fail with 1.000. AC4's first test passes there, since raster and the final both leave emission undimmed: it holds the two together, and AC1 holds raster to the rule. AC5's first test passes and AC6 reads INCONCLUSIVE. Every planted test fails on an unknown name.

## Not covered

The issue's scope also asks that an imported glTF with an emissive factor and the clearcoat extension draws by the same rule, and that a coat normal map turns the coat's Fresnel. No criterion asks for either, so no test reads them.
