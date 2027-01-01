# Blind redraft c of #4015's AC2

Written blind from issue #4015, the design sections it links (`node scripts/design-section.mjs --issue 4015`: Light: ray
traced, Light probe `light.probe@1`) and the base commit `450a8106ce`. No other branch, worktree, pull request or draft
was read; main holds no other #4015 suite. The implementer never edits these files (AGENTS.md, Proof).

Criterion `#4015.0c6109ff`: "With hardware ray queries withheld via #140's feature-withhold test mode, an interior corner
fixture darkens occluded corners monotonically compared to probe-only shading, reports `light: sdf_fallback` in its
receipt, and gives byte-identical pixel hashes on seek vs play."

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4015-redraft-c \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4015-redraft-c/tsconfig.json
```

The file builds `deep-gpu` with the test seam through `scripts/lease` and runs `deep-gpu run --withhold ray_query
--ray-verdicts <hardware yes>`, so only the withheld feature keeps rays off. It draws on macOS's Metal device and reads
`INCONCLUSIVE` elsewhere; a build with no grant reads `INCONCLUSIVE` too. Nothing passes unrun.

## Surfaces

- #140's withhold mode: `--withhold ray_query` (the seam's table row `ray_query`); the adapter reply lists it under
  `withheld` and not under `granted`.
- `view3d`, class `render_back`, with `receipt: true`; `receipt.light`; each frame's `pixel_hash`, `linear` (RGBA f32)
  and `normal` (3 or 4 f32 a pixel) targets.
- **Assumed:** probe-only shading is the same corner with `light_policy.rays: off`, which the design's Light: ray traced
  draws with "the light above" (probes and the environment) and no SDF stand-in; its receipt must not read
  `sdf_fallback`. The fallback frame asks `rays: auto` with all four effects.

## The corner

Two white walls (ρ 0.7, 2.4 m) on the planes x = 0 and z = 0 over a white floor at y = 0, meeting at the origin, all
matte and static `mark.box@1` meshes. A uniform sky ambient of 0.5 with a black sky is the light. The camera stands at
(2.6, 1.5, 2.6) looking at the corner, so the image's middle column runs along the floor's diagonal from the corner
toward the camera. The look has no screen-space occlusion, no tone map and 4 export samples. For seek vs play a 100 lm
point lamp passes along x from 0.4 to 2.6 m over 5 s.

## Tests, expected values and wrong programs

| Test | Expected | Fails on |
|---|---|---|
| floor darkens toward the corner, `sdf_fallback` receipt | floor rows of the middle three columns (normal y > 0.8), the two at the edge left out, in 8 bands from the corner outward: fallback ÷ probe-only luminance ≤ 1.01 in every band, never falling more than 0.01 from one band to the next, ≤ 0.95 at the corner, and at least 0.05 below the farthest band; probe-only luminance ≥ 0.01; `receipt.light` `sdf_fallback` | the base (un-occluded probes and ambient: ratio 1, receipt `without_history`); a uniform dimming; occlusion not falling off with distance from the corner; a fallback that omits `light: sdf_fallback` |
| one hash at 2.5 s played and sought | frame 25 played from 0 and frame 25 after a seek from frame 50 have one `pixel_hash`; frame 25 differs from frame 0; both receipts `sdf_fallback` | SDF radiance amortized across frames; the base and a fallback that omits the receipt's light |

No planted program is named for this criterion, so the folder has no `twins.json`: the merge base is its wrong program.
