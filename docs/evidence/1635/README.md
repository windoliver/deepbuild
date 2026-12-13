# Evidence for #1635: HDR images in and out

Recorded on 2026-12-07 on a Mac17,10 (Apple M5 Max) on Metal, at a one-minute load of 9. `skies.json` and `exr-layers.json` hold each picture's hashes and readings.

## Files

| File | What it is |
|---|---|
| `skies-main-vs-branch.png` | the same scene lit by each of #1635's four sky fixtures (`tests/acceptance/1635/fixtures/sky.{hdr,exr,jpg,ktx2}`). Main's `deep-gpu` is on the left and this branch's on the right |
| `branch-sky-{hdr,exr,jpg,ktx2}.png` | this branch's four renders at full size |
| `skies.json` | each render's frame hash and PNG SHA-256, main and branch |
| `exr-layers.png` | an `exr` export by this branch's `deep-show run`, read back by the pinned OpenEXR 3.4.4 reader. Each layer is drawn for the eye: color tone-mapped, depth stretched, normal as 0.5 + 0.5 n, and ID as one color per object |
| `exr-layers.json` | that file's channels and types, compression, color peak, depth range, IDs and the GPU readbacks' SHA-256 |
| `shoot.test.mjs` | what took them. Run it with `DEEP_1635_MAIN_BIN=<main's deep-gpu> npx vitest run --root docs/evidence/1635`. Main's binary was built from `git archive 9e0446088`, this branch's merge base |

## The sky scene

- 480 × 270 pixels and a filmic look. A ground, a mirror sphere, a brushed gold sphere and a chalk sphere.
- The `sky@1` environment is the fixture by hash, with `sun_from: {threshold: 10}`. The fixture is a uniform sky of radiance 1 with a 2.5° sun disc of radiance 1,000 at azimuth 40°, elevation 35°.
- The key sun casts shadows. `sun_from` takes its direction and illuminance from the disc. When the environment can't be read, the sun keeps its own rotation and 1 lux.

## What it shows

| Sky | Main | This branch |
|---|---|---|
| `sky.hdr` | lit by the sky; the sun comes from the disc | the same frame: frame hash and PNG bytes equal to main's |
| `sky.exr` | not read: a black sky, and the sun keeps its fallback direction | lit by the sky; at most 1 code value from the `.hdr` render |
| `sky.jpg` (gain map) | not read, as above | at most 1 code value from the `.hdr` render |
| `sky.ktx2` (BC6H) | not read, as above | at most 16 code values from the `.hdr` render, near the disc; the fixture's encoder states a 21.7% error at most |

On the branch, the shadows fall away from the mirror sphere's highlight in all four renders, so each format's `sun_from` found the same disc.

## The EXR layers

The scene is two spheres and a cube that glows at radiance 16, on a ground under a sun with shadows.

- The file is ZIP-compressed, with these channels:
  - `color.{R,G,B,A}` in half float
  - `depth.Z` in 32-bit float
  - `normal.{X,Y,Z}` in half float
  - `id.ID` in 32-bit unsigned
- The color peak reads 16.03, which is 16 within half-float rounding.
- Five IDs: the background at 0, and one for each of the ground, the two spheres and the cube.
- Depth is the renderer's depth target, read back bit for bit as AC9 asks. It is reverse-Z device depth, so near pixels hold the larger values.
