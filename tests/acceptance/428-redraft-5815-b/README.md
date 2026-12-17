# Blind redraft of #428 AC3's first test: thickness and roughness through transmission (job b)

Written by a blind redraft job (design: Dogfooding) that saw only issue #428, the design and the base commit. No
implementation of the design's new sentence was seen, and no other redraft's work.

## What was read

- `AGENTS.md`, its Proof section.
- Issue #428's body, whole.
- The design's Material section (`docs/canvas-primitives.md`, `#### Material`) at the base, the sentences after
  "Transmission refracts by `ior`". `node scripts/design-section.mjs --issue 428` printed `BLOCKED` (#428 isn't among
  the open issues it reads), so the section was read from the file.
- The first draft, `tests/acceptance/428/` (README, `helpers.ts`, `reference.ts`, `transmission.test.ts`), copied from
  and cut down here; nothing is imported from it.
- At the base, `crates/deep-scene3d-render/src/glass.rs` (the copy and its mip chain) and the `transmitted` function of
  `scene3d.wgsl` (how the base reads the copy), to confirm the brief's base facts.

The job started at `334090ad5c`, whose design capped the level at log2(the larger side) − 2. The coordinator moved it
to `13e19d351a` before any run, where only that sentence changed; the reference below is the later one's.

## Why this redraft

The first draft's test 1 ("the 4 cm slab reads [0.5, 0.8, 1] times the 2 cm slab within 1%; panes widen the edge with
roughness, each within 2 code values of the CPU mip blur; planted models that ignore thickness or roughness fail,
naming the material") builds its CPU reference of "the same mip blur" as one trilinear read of the copy's mip chain at
the pane's level. The design now says how a rough part reads the copy: nine reads, not one. This folder's
`transmission.test.ts` replaces that test; the first draft's test 2 (the dispersion line, `dispersion_samples_once`)
stays where it is.

## The criterion

AC3 `#428.1870c341`, its first part: over a white backdrop, seen head-on with tone map none on linear targets, two
slabs with transmission 1, ior 1.5 and attenuation {color [0.5, 0.8, 1], distance 2 cm}, 2 cm and 4 cm thick, show the
4 cm slab's pixels as [0.5, 0.8, 1] times the 2 cm slab's within 1%; panes of roughness 0, 0.3 and 0.6 over a
black-to-white edge widen it in that order, the roughness 0 edge within 1 px of the edge with no pane and each within 2
code values of a CPU reference of the same mip blur. A planted model that ignores thickness shows the two slabs equal,
one that ignores roughness keeps the three edges equal, each failing and naming the material.

One test, titled `AC3 #428.1870c341 the 4 cm slab reads [0.5, 0.8, 1] times the 2 cm slab within 1%; panes of
roughness 0, 0.3 and 0.6 widen a black-to-white edge in that order, roughness 0 within 1 px of the bare edge, each
within 2 code values of the CPU reference of the nine-read mip blur; planted models that ignore thickness or roughness
fail, naming the material`.

## Run it

```sh
scripts/lease npm ci --ignore-scripts
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo build --locked --bin deep-gpu
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/428-redraft-5815-b --testTimeout=1800000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/428-redraft-5815-b/tsconfig.json
```

The test brings `deep-gpu` up to date with `cargo build --locked --bin deep-gpu` in this checkout's target folder, so
the folder runs alone (`lane.json`). It draws on macOS's Metal device; anywhere else it fails `INCONCLUSIVE:`, never
passes. It writes only into its own temporary folders and deletes them.

## The CPU reference of the mip blur, as the design states it

The copy is the opaque scene at the frame's size: the bare document's linear target (the same camera and backdrop, no
panes). Its mips are 2 × 2 box means, a last odd row or column clamped (`mips`), read as the base's sampler reads
them: bilinear between texel centres, clamped to the edge, and linear between two levels (`trilinear`).

For a pane of roughness r, with S = 512 the copy's larger side:

- l = log2(S) × r × clamp(2 · ior − 2, 0, 1), and the level L = max(−log2(2^−l + 2 ÷ S), 0) (`roughLevel`): 0, 2.664
  and 5.180 for roughness 0, 0.3 and 0.6 at ior 1.5.
- At a pixel's centre (x + ½, y + ½), nine reads on a 3 × 3 grid d = (2^L − 1) × 3⁄8 px apart (`tapSpacing`: 0, 2.00
  and 13.22 px), weighted 1, 2, 1 along each axis (÷ 16), each a trilinear read at level max(L − 2, 0) (0, 0.66 and
  3.18) (`roughRead`). At L = 0 the nine fall on one point, one read of level 0, the pixel itself.
- The pane's own transmittance k, per channel, is its linear value ÷ the copy's over its pixels on the white side
  more than 100 px from the edge. The reference pixel is the 8-bit sRGB code of k × the nine-read blur, held to the
  drawn final target's code within 2 at every pixel 3 px inside each pane.

## The fixtures

All three documents are drawn by one `deep-gpu run` per program, with `PLAIN_LOOK` (tone map none at exposure −log2 1.2,
a scale of 1), a black sky with no ambient, and unlit backdrops, so the panes and slabs show transmitted light only.

- The slabs (480 × 320, fov 30°, camera 1.5 m away): `slab_2cm` and `slab_4cm`, boxes 30 cm square and 2 and 4 cm
  deep, of `glass_2cm` and `glass_4cm` (transmission 1, ior 1.5, roughness 0, `absorption.thickness` 0.02 and 0.04,
  attenuation {color [0.5, 0.8, 1], distance 0.02}), over a white backdrop 0.5 m behind. Every pixel 3 px inside the 4 cm
  slab, per channel, ÷ the 2 cm slab's mean is [0.5, 0.8, 1] within 1%.
- The panes (512 × 512, fov 40°, camera 1.5 m away): `pane_frost_000`, `pane_frost_030`, `pane_frost_060`, 60 × 12 cm
  and 2 mm, of `frost_000`, `frost_030` and `frost_060` (roughness 0, 0.3, 0.6; `absorption.thickness` 0, thin
  walls, so no refraction offset), over a backdrop black for x < 0 and white beyond, 0.5 m behind. The edge along
  each pane's five centre rows (green channel) is read for its 50% crossing and its 10–90% width; the bare row 0.3 m
  up in the document with no panes gives the edge with no pane.

## The planted programs

Both exist at the base, through `deep-gpu run --planted <name>` (`twins.json`):

- `absorption_ignores_thickness`: absorption takes a fixed path of 2 cm, so the two slabs read equal and the test's
  check fails naming `glass_4cm`.
- `transmission_ignores_roughness`: the copy is read at level 0 whatever the roughness, so the three edges stay equal
  and the check fails naming `frost_030` and `frost_060` (the widening and the CPU reference both miss).

The test draws the clean program and both planted ones, then judges all three, so one run reports each.

## The base run

At `13e19d351a` the test fails, as it must, only on the rough panes' comparison with this reference: `frost_030` is
57 code values off and `frost_060` 70, since the base still reads the copy once, trilinearly, at level l. The slabs
(0.03% off [0.5, 0.8, 1]), the widening order (10–90% widths 0.80, 5.68 and 32.33 px), the roughness 0 edge (at
256.00 px, as the bare edge, 0 code values off) and both planted programs hold. `BASE-FAILURE.txt` holds the commands
and the run's output. With the binary built, the file ran in 6 s.
