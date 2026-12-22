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
