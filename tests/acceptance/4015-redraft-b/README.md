# Blind redraft b of #4015's criterion 2

Written blind from issue #4015, the design sections it links (`node scripts/design-section.mjs --issue 4015`: Light: ray
traced, Light probe `light.probe@1`), the design's Dogfooding section and the base commit `450a8106ce` (origin/main).
No other branch, worktree or pull request was read. The implementer never edits these files (AGENTS.md, Proof).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4015-redraft-b \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4015-redraft-b/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease` and runs it as `deep-gpu run --withhold ray_query --ray-verdicts <every class yes>`,
so only #140's withhold keeps ray queries off. Off macOS a test reads `INCONCLUSIVE`; a GPU that reports no `ray_query`
to withhold reads `BLOCKED`. Nothing here passes unrun.

## Criterion to tests

ID `#4015.0c6109ff`: the first 8 hex digits of SHA-256 of the criterion's text.

| File | Surface | Expected value | Wrong programs it fails on |
|---|---|---|---|
| `ac2-corner-darkening.test.ts` | `view3d` export, `targets: ['linear']`, one frame, of the corner with `light_policy.rays: auto` and the same corner with `rays: off`, in one withheld run | the first reply's `receipt.light` is `sdf_fallback`, the second's `without_history`; in nine rings 6 to 96 px round the corner, the mean linear luminance over probe-only shading is never above 1.005, never more than 0.005 above the next ring out, and at most 0.95 in the nearest ring | the base (un-occluded ambient and probes, `without_history`, ratio 1 everywhere); a fallback that brightens, or whose darkening does not grow toward the corner |
| `ac2-seek-and-play.test.ts` | `view3d` render-back of the corner with a lamp passing, frame 25 (2.5 s at 10 fps) played from 0 and sought from frame 50 | both replies' `receipt.light` is `sdf_fallback`; both frames' `pixel_hash` are equal | the base (`without_history`); a fallback that carries cone-traced radiance from earlier frames, which gives the played and the sought frame different hashes |

## The corner

A matte white floor (ρ 0.6) meeting two matte white walls 2.4 m tall at the origin, the other sides and the top open to
a sky whose ambient is 0.8, 0.85, 1 above and 0.3 below. The camera stands inside at (1.6, 1.6, 1.4) looking at the
corner, so the image centre is where the three planes meet and every ring round it lies on them. The look has no ao, no
tone map and no history. The seek test adds a 100 lm point lamp carried from y 0.3 m to 2.6 m over 5 s.

## Assumed surfaces

1. **Probe-only shading** is the same document with `light_policy.rays: off` under the same withheld run: the light the
   design's Light: ray traced names for a class that disallows rays (soft and local shadows, probes, the atmosphere),
   which reports `light: without_history`. The issue names no other way to draw probe-only shading.
2. **The SDF bake** runs by itself for the document's static meshes: the issue gives `mesh.sdf@1`'s fields but no field
   of the document that asks for it, so the fixture names none.
3. `receipt.light` carries `sdf_fallback`, as the issue's Fields write it.
