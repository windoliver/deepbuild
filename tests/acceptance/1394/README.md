# Acceptance tests for #1394: one medium, proved

Written blind, before any implementation, from issue #1394, the design sections it links (Volumes and Path-traced finals,
with Volume `volume@1` and Export: path-traced finals in `docs/canvas-primitives.md`) and the base commit `658b8cd641`. No
other branch or worktree was read. The implementer never edits these files; a dispute goes to this job's blind redraft
(AGENTS.md, Proof). `TASTE.json` is the one file anyone adds here, and only to record the taste call.

## The contract: every surface the base doesn't have

### 1. Fields of `volume@1`

- `medium: {sigma_a: [r, g, b], sigma_s: [r, g, b], density: number = 1, phase: "isotropic" | "hg" = "isotropic", g: number = 0}`,
  on fog, cloud and smoke. `sigma_a` and `sigma_s` are linear, in 1/m at density 1. The extinction at a point is
  `field(p) × medium.density × (sigma_a + sigma_s)`. `field` is what the kind already shapes: a fog's edge and noise, a
  cloud's coverage and noise, a smoke's grid. With `medium` set, it replaces a fog's `density` and `albedo`, and a
  cloud's or smoke's `density`.
- `majorant: "exact" | "procedural" | "trilinear"`, beside `medium`.
- A smoke takes a still grid as a data volume does: `grid` (the sha256 of raw voxels, x fastest, then y, then z), `dims`
  and `dtype`. Voxel centers sit at `(i + 0.5) ÷ dims` of the box; between them the density is trilinear, and past the
  outer centers it is the edge voxel's. A majorant cell is a voxel.

### 2. The call `medium` (CPU, f64, on any machine; served with the test seam as `final_lobe` is)

`{call: "medium", mode, volume, assets?: {sha: path}, seed, …}`, where `volume` is a `volume@1`'s `params` object. The
volume is centered on the origin and unrotated, so `origin` and `dir` are in its own meters. A tracking ray may start
outside the volume.

| mode | takes | answers |
| --- | --- | --- |
| `transmittance` | `origin, dir, samples` | `{samples, mean: [r, g, b], se: [r, g, b]}`: ratio tracking of the ray through the whole volume |
| `probe` | `probes` | `{probes, exceeded, majorants}`: `probes` uniform points of the volume's box sampled against their cells' majorants; `majorants` names `<sha>.f32` in `out`, one f32 a cell in the grid's order, in 1/m, of a grid whose three channels are equal |
| `walk` | `origin, dir, samples, roulette: bool` | `{samples, ended, transmitted, scattered, absorbed, total}`, the last four each `{mean: [r, g, b], se: [r, g, b]}` |

A `walk` sends one unit of energy a channel per sample and follows it by delta tracking, with the mean extinction as the
proposal and a weight a channel, until it leaves the volume or roulette ends it. There is no cap on its scatters.
`transmitted` is what leaves without a scatter, `scattered` what leaves after one or more, `absorbed` what the medium
takes, `total` the three summed per sample before its mean and standard error are taken. `ended` counts the walks
roulette ended: 0 with `roulette: false`. With `roulette: true` it may end a walk from its first scatter on. Sample i of
one seed draws the same numbers with roulette on and off, so the two runs are pairs.

`se` is the standard error of the mean. A sampled extinction past its majorant answers `{code: "majorant_exceeded", cell:
[i, j, k], sampled, majorant}` in every mode, and no mean.

### 3. The call `medium_reference` (CPU, f64; production code answers its surface hits)

`{call: "medium_reference", doc, look, size, assets?, samples, seed, scatters?}` renders frame 0 of the document. It
answers `{samples, media, frames: [{frame: 0, linear, se, final}]}`: `linear` and `se` name `<sha>.f32` files of RGBA
pixels, the mean and its standard error in the units of `view3d`'s `linear` target, and `final` names a `<sha>.png` as
`view3d`'s does. `scatters` caps the scatters of a path (1 is single scattering); absent, there is no cap.

### 4. `media`, the medium's identity, in one shape in three places

`media: {<item>: {hash: <sha256 hex>, majorant: "exact" | "procedural" | "trilinear"}}`

- `view3d` with `volumes: true`: each frame's `volumes.media`
- a path-traced final: `receipt.final.media`
- `medium_reference`: `media`

The same document gives one hash per item in all three.

### 5. Kinds drawn

- live: `smoke` with a still grid, marched; a fog, cloud or smoke by its `medium`
- a final: `cloud` as well as fog

### 6. Planted programs (`deep-gpu run --planted <name>`)

| Name | What it does wrong | Criterion |
| --- | --- | --- |
| `majorant_half_height` | builds every cell's majorant at half its height | 2 |
| `medium_removed` | draws live frames and finals without their media | 6 |

## Criteria

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 1 | `#1394.829cd0d3` | `ac1-slab.test.ts` | 1e6 ratio-tracking samples through a 2 m slab hold exp(−0.8), exp(−1) and exp(−1.2) within 3 standard errors | none named |
| 2 | `#1394.91982d85` | `ac2-grid.test.ts` | 4e6 tracked samples under 0.5% from our stratified comparator of 1e8; every cell's majorant is its hull rounded outward, and none of the program's 1e6 probes or our 1e6 exceeds it | `majorant_half_height`, naming the cell |
| 3 | `#1394.768ab072` | `ac3-roulette.test.ts` | over 1e6 pairs the total energy with roulette is under 0.2% from without, and both hold 1 within 3 standard errors | none named |
| 4 | `#1394.020b0b4b` | `ac4-energy.test.ts` | the three shares, each from its own 1e7 walks, sum to 1 within 1e-3, and each matches our own walk within 4 standard errors | none named |
| 5 | `#1394.f764a020` | `ac5-fog-reference.test.ts` | the reference at one scatter against our quadrature; live against the reference by ΔE2000 and SSIM | none named |
| 6 | `#1394.fa92e9a5` | `ac6-ablation.test.ts` | without the fog at least 10% of surface pixels change by ΔE2000 above 5, live and in a final | `medium_removed` |
| 7 | `#1394.706e6f3e` | `ac7-thick-cloud.test.ts` | the thick cloud's reading, recorded and finite; its value passes or fails nothing | none named |
| 8 | `#1394.80b0b79a` | `ac8-taste.test.ts` | the four pictures and the one recorded taste call | none; INCONCLUSIVE until `TASTE.json` names this run's pictures |

`twins.json` maps a criterion's ID to its planted program.

## Fixtures and expected values

- **The slab (AC1):** a 2 m deep fog box with extinction 0.4, 0.5 and 0.6 per m. The expected value is exp(−τ).
- **The lumps (AC2, `lump.ts`):** a seeded 16 × 12 × 8 f32 grid over 2 × 1.5 × 1 m, 3% of its voxels over three times
  denser than the rest, extinction 1.6 per m at density 1, crossed by one oblique ray of τ 1.4686. The comparator is the
  exponential of −τ, with τ from 1e8 stratified points in f64 (`stratifiedTransmittance`): 0.230251.
- **The sphere (AC3, AC4, `ball.ts`):** radius 1 m, extinction 1, 0.95 and 0.8 per m, Henyey-Greenstein with g 0.5,
  entered 0.3 m off its center. A walk's energy is 1 by conservation. The transmitted share is exp(−σ × 1.9079 m); the
  other two are compared with `analogSphere`, 2e6 analog walks a channel in f64.
- **The hall (AC5, AC6, AC8):** a fog box 8 × 3 × 4 m, extinction 0.15 per m in every channel and greatest optical depth
  under 1, under a sun at 60° whose light four slats above cut into shafts, before a black sky and over a near-black
  floor. Its scattering albedo is about 0.13 and its floor's base color 0.005, so what live fog leaves out, the second
  scatter and the floor's bounce, stays small. The sky's pixels counted are those with no item and fog on their ray.
  The shafts' region is x 8 to 119, y 6 to 53 of the 128 × 72 frame.
- **The plume (AC8):** a still 24 × 32 × 24 f32 grid the fixture writes, over a gray floor.
- **The thick cloud (AC7):** a full 300 m layer of extinction 0.06 per m, optical depth 18, seen from 600 m
  above its sunlit top, past a mast; every pixel but the mast's looks down into it. Redrafted once: the first camera stood
  below, where one scatter leaves exp(−21) or less of the sun, under a half float's smallest step, so a correct live frame
  read 0. From above, one scatter off the top returns about 0.7 (E ω p ÷ (1 + sin 21.8° ÷ sin 50°)). Over 90% of those
  pixels must pass 1e-3, live and in the final, so a cloud that isn't drawn still fails before the black sky.

ΔE2000 and SSIM (an 11 × 11 Gaussian window on sRGB-encoded luminance) are computed here from the `linear` targets, which
hold radiance under this look. `labOf` clips a channel to 0..1.

## The thick cloud's reading

`ac7-thick-cloud.test.ts` writes `docs/evidence/1394/thick-cloud.json`: the sample count, both frames' mean log2 luminance,
their gap in EV, final.match's 0.33 EV limit and how far the gap is past it. The final runs with its match limits wide open,
so the reading is taken whatever it says.

## The taste call

`ac8-taste.test.ts` writes `fog-live.png`, `fog-reference.png`, `smoke-live.png` and `smoke-reference.png` into
`docs/evidence/1394/` and prints their SHA-256s. It stays INCONCLUSIVE until `tests/acceptance/1394/TASTE.json` records
`{issue: 1394, criterion: "#1394.80b0b79a", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {name: sha256}}`
naming exactly this run's four pictures; `looks_wrong` fails.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1394 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1394/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`; a build with no grant reads `INCONCLUSIVE:`. The
statistical files (AC1 to AC4) and the reference's own test in AC5 need no Mac; the rest read `BLOCKED:` off macOS, and AC6
and AC7 also where the adapter grants no `ray_query`. `BASE-FAILURE.txt` holds the run at the base.
