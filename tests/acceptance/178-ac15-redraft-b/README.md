# Blind redraft B of #178's acceptance tests, criterion 15

Written blind from issue #178, the design sections it links (`node scripts/design-section.mjs --issue 178`, chiefly
Export: path-traced finals), its oracle page (no upstream test for this criterion) and the base commit `a98f272d5d`,
plus the first draft's surfaces in `tests/acceptance/178/README.md` ("Assumed surfaces"). No implementation was read.
The test, the fixture, the reading and every value here are this redraft's own, taken from the criterion.

## Criterion, tests and twin

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 15 | `#178.1c504593` | `ac15-delta-albedo.test.ts` | a clear glass slab and a mirror over a checker floor at 16 samples with `denoise: oidn` keep the checker's edge contrast through and in them within 10% of a 4,096-sample undenoised reference | `denoise_albedo_one_at_delta_hit` drops the edge contrast below 90% of the reference's through the glass or in the mirror; the failure names the pane's material |

The criterion's scope line: at a specular or transmissive hit the albedo the denoiser reads is taken from the next
non-delta hit, so textures behind glass and in mirrors keep their detail.

## Surfaces

The first draft's, imported from `tests/acceptance/178/helpers.ts`, so the implementer provides one set:

- A final is a `deep-gpu run` `view3d` call with `class: "export"`, `export: {frames: "path_traced", path: {samples,
  denoise}}`, `store`, `assets` and `receipt: true` (`finalCall`), run with `--ray-verdicts` planting `{"hardware":
  "yes", "emulated": "no"}`. An adapter that grants no `ray_query` reads `BLOCKED:`; off macOS the test reads
  `BLOCKED:`; a build with no grant reads `INCONCLUSIVE:`.
- `linear` is the frame's traced light as f32 RGBA, denoised when `denoise: oidn`, before anything drawn after
  lighting; `ids` is the object-ID pass with its `picks`, the first item a camera ray hits.
- `receipt.final.samples` and `receipt.final.denoise` (`"none"`, or `{tool: "oidn@<version>", weights}`).
- The planted program through `deep-gpu run --planted denoise_albedo_one_at_delta_hit`, the name in
  `tests/acceptance/178/twins.json`.

## Fixture

`checkerDoc` in the test file, 320 × 240, the camera at (0, 1.6, 2.2) looking at (0, 0.1, −0.1) with a 60° field of
view, in the first draft's uniform environment of radiance 1 (an 8 × 4 Radiance HDR) and its plain look (no tone map,
exposure scale 1):

- The checker floor: a 3.2 × 2.4 m plate of matte 0.5 with matte 0.3 tiles on every other 0.2 m cell (both diffuse
  only: `specular_level` 0, `diffuse_roughness` 0).
- `slab`: a clear glass slab (`transmission` 1, `ior` 1.5, `roughness` 0, no absorption), 0.85 × 0.04 × 0.6 m, lying
  0.1 m over the floor's left half.
- `mirror_pane`: a mirror (white, `metallic` 1, `roughness` 0), 0.8 × 0.5 m, standing on the floor's right half and
  facing the camera, so it shows the floor in front of it.

## Reading

For each pane, its pixels are those more than 2 px inside its silhouette in the reference's object-ID pass. An edge is
a pair of horizontal or vertical neighbours there whose luminance in the reference differs by at least a third of the
pane's spread (its 90th minus its 10th percentile of luminance); the edge's contrast is the luminance difference between
the pixels one beyond the pair on either side. A pane's edge contrast is the mean over its edges, and the test holds the
denoised frame's to within 10% of the reference's. The reference must show at least 100 edges and the pane at least
1,000 pixels, or the fixture frames no checker there and the test fails.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178-ac15-redraft-b \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/178-ac15-redraft-b/tsconfig.json
```

`lane.json` runs the folder alone: it builds `deep-gpu` and draws on the GPU. `BASE-FAILURE.txt` is the run at the base.
