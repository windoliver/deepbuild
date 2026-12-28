# Blind redraft a of #428 AC3's first test: thickness and roughness through transmission

Written blind, from issue #428, its design sections and base commit `13e19d351a` ("Design, Material: the blur's level
eases toward log2(the larger side) − 1 instead of stopping at a cap (#5815)"), by a job that saw no implementation of
those sentences, no other redraft and no other branch. The job began on `334090ad5c`, the commit before, whose level
was held at a cap; it moved to `13e19d351a` on the coordinator's word before committing, and the reference follows the
newer sentence. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

## What was read

- AGENTS.md (Proof). Issue #428, whole.
- `docs/canvas-primitives.md`: Builders, recipes, looks and cameras, and The cost model, the sections #428 links; in
  them Material, the sentences from "Transmission refracts by `ior`" to "thick glass shows a deeper color than thin".
- At the base: `tests/acceptance/428/` (README, `helpers.ts`, `reference.ts`, `transmission.test.ts`), the first draft,
  copied and cut down here, never imported; `tests/acceptance/2217/` (`lane.json`, README);
  `crates/deep-scene3d-render/src/glass.rs` (the copy at the linear target's size, its mips 2 × 2 box means, the last
  row or column clamped); `scene3d.wgsl`'s `transmitted` (the copy read at the pixel's own frame position for a part of
  thickness 0); `crates/deep-gpu-layer/src/main.rs` (the planted names).

## Why this redraft

The first draft's test 1 held each pane to "a CPU reference of the same mip blur" taken as one trilinear read of the
copy's mip chain at the pane's level. The design at this base now says how a rough part reads the copy:

> With l = log2(the copy's larger side) × roughness × clamp(2 · ior − 2, 0, 1), that level L is
> max(−log2(2^−l + 2 ÷ the larger side), 0), so it eases toward log2(the larger side) − 1 and never reaches it, and the
> copy's mips are 2 × 2 box means; a part reads the copy at nine points of a 3 × 3 grid (2^L − 1) × 3⁄8 px apart,
> weighted 1, 2, 1 along each axis, each read trilinearly at level max(L − 2, 0), so at L = 0 the nine are one fetch.

This redraft writes the CPU reference as that sentence states it. The slabs, the panes, the edge readings and the
planted names are the first draft's.

## The criterion and the test it replaces

AC3 `#428.1870c341`, its first part: over a white backdrop, seen head-on with tone map none on linear targets, two
slabs with transmission 1, ior 1.5 and attenuation {color [0.5, 0.8, 1], distance 2 cm}, 2 cm and 4 cm thick, show the
4 cm slab's pixels as [0.5, 0.8, 1] times the 2 cm slab's within 1%; panes of roughness 0, 0.3 and 0.6 over a
black-to-white edge widen it in that order, the roughness 0 edge within 1 px of the edge with no pane and each within 2
code values of a CPU reference of the same mip blur; a planted model that ignores thickness shows the two slabs equal,
one that ignores roughness keeps the three edges equal, each failing and naming the material. The dispersion part stays
in the first draft.

It replaces test 1 of `tests/acceptance/428/transmission.test.ts` ("the 4 cm slab reads [0.5, 0.8, 1] times the 2 cm
slab within 1%; panes widen the edge with roughness, each within 2 code values of the CPU mip blur; …"). Here it is two
tests in `transmission.test.ts`:

1. `AC3 #428.1870c341 the 4 cm slab reads [0.5, 0.8, 1] times the 2 cm slab within 1%; panes of roughness 0, 0.3 and
   0.6 widen a black-to-white edge in that order, the roughness 0 edge within 1 px of the edge with no pane, each pane
   within 2 code values of the CPU reference of the nine-tap mip blur`
2. `AC3 #428.1870c341 a planted model that ignores thickness fails naming glass_4cm, and one that ignores roughness
   fails naming frost_030 and frost_060`

## Run it

The file builds `deep-gpu` (`cargo build --locked --bin deep-gpu` into this checkout's `target/`, or
`CARGO_TARGET_DIR`), copies the binary out and draws on the Metal device, so the folder runs alone (`lane.json`). Off
macOS it fails with a message starting `INCONCLUSIVE:`, never passes.

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
scripts/lease npm ci --ignore-scripts      # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/428-redraft-5815-a --testTimeout=1800000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/428-redraft-5815-a/tsconfig.json
```

## The CPU reference of the mip blur, as read from the design

In `reference.ts`, for a pane pixel (x, y) of a W × H frame (512 × 512 here):

- The copy is the opaque scene as drawn: the linear target of the same document without the panes.
- Its mip chain: each level the 2 × 2 box mean of the one above (`mipChainOf2x2Means`), read by a linear min, mag and
  mip filter clamped to the edge (`trilinear`).
- l = log2(max(W, H)) × roughness × clamp(2 · ior − 2, 0, 1) and L = max(−log2(2^−l + 2 ÷ max(W, H)), 0)
  (`roughLevel`): l is 0, 2.7 and 5.4 for the three panes at ior 1.5, and L 0, 2.664 and 5.180.
- The nine points sit on a 3 × 3 grid centred on the point the part reads, (x + 0.5, y + 0.5) for a part of thickness 0,
  neighbours d = (2^L − 1) × 3⁄8 px apart along the frame's x and y, px being the copy's own (level 0) pixels: 0, 2.00
  and 13.22 px. Each is read trilinearly at level max(L − 2, 0): 0, 0.664 and 3.180. Their weights are (1, 2, 1) ⊗
  (1, 2, 1) ÷ 16 (`nineTapRoughRead`). At L = 0 the nine coincide: one fetch.
- The pane's pixel is that read times the pane's own transmittance per channel (its pixels on the white side, more than
  100 px from the edge, ÷ the copy's there), encoded to sRGB code values (`code`), and compared with the final target
  within 2 code values at every pixel 3 px inside the pane.

A CPU probe of a 512 px black-to-white step puts the nine-tap read up to 55 code values (roughness 0.3) and 46 code
values (roughness 0.6) from one trilinear read at the same level, the first draft's form of the reference, so the two
can't both hold within 2.

## The fixtures

- **The slabs:** `glass_2cm` and `glass_4cm` (transmission 1, ior 1.5, roughness 0, white base, `absorption` thickness
  0.02 and 0.04 with attenuation {color [0.5, 0.8, 1], distance 0.02}) on boxes 30 cm square, 2 and 4 cm deep, their
  backs at z = 0, 1.5 m from a camera on +Z (fov 30° across 480 × 320), over a white unlit backdrop at z = −0.5. Every
  pixel 3 px inside the 4 cm slab, per channel, ÷ the 2 cm slab's mean = [0.5, 0.8, 1] within 1%.
- **The panes:** `frost_000`, `frost_030`, `frost_060` (the same glass at roughness 0, 0.3 and 0.6, `absorption`
  thickness 0) on boxes 60 × 12 cm, 2 mm deep, at y = 0.15, 0 and −0.15, 1.5 m from the camera (fov 40° across
  512 × 512), over unlit backdrops black for x < 0 and white beyond, 0.5 m behind them, with the edge bare at y = 0.3.
  Along each pane's 5 centre rows, the green channel's 10–90% width of the edge strictly grows from `frost_000` to
  `frost_030` to `frost_060`, and `frost_000`'s 50% crossing is within 1 px of the bare row's.
- A tone map none look at exposure scale 1 and a black sky with no ambient and no environment, so the backdrops' unlit
  colors are the only light.

## The planted programs

Both exist at the base (`crates/deep-gpu-layer/src/main.rs`), reached by `deep-gpu run --planted <name>`:

| Name | The wrong program | The test's failure |
|---|---|---|
| `absorption_ignores_thickness` | Absorption takes one fixed path length, whatever the thickness | names `glass_4cm` |
| `transmission_ignores_roughness` | The copy is read at level 0 whatever the roughness | names `frost_030` and `frost_060` |

`twins.json` lists them under `#428.1870c341`.

## The base run

At the base the renderer reads a rough part's copy once, trilinearly, at level l, so test 1 fails there on the CPU
reference for `frost_030` and `frost_060`, while its other checks and test 2 hold. The one run at `13e19d351a`
(`BASE-FAILURE.txt`) found exactly that: `frost_030` 57 and `frost_060` 70 code values off the nine-tap reference,
`frost_000` 0; 4 cm ÷ 2 cm within 0.03% of [0.5, 0.8, 1]; edge widths 0.80, 5.68 and 32.33 px; `frost_000`'s edge on
the bare edge's (256.00 px); and test 2 passing, each planted program failing and naming its material.
