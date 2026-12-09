# Blind redraft of #1635's AC9 test: EXR export layers

AC9, `#1635.b61db971`: an `exr` export of a 3D still with an emissive patch of radiance 16 reads back, through the
independent reader, every color pixel equal to the linear target within half-float rounding (relative 2⁻¹¹) and the
patch at 16, depth as 32-bit float equal bit for bit to the GPU readback, and normal and ID layers equal to theirs. A
planted writer that writes the tone-mapped color, or depth as half floats, fails, naming the layer.

Written by a fresh blind job from issue #1635's body, `node scripts/design-section.mjs --issue 1635` (Export:
`export.target@1`, the `exr` target) and the base commit `974eb6fc0` with the first blind suite
`tests/acceptance/1635/` on it. No implementation was seen. The implementing agent doesn't edit these files
(AGENTS.md, Proof).

## The dispute

The first draft (`tests/acceptance/1635/ac9-exr-export.test.ts`) paints a backdrop box with the role `dot` in suite
418's `dot()` document, which carries no look, so `deep-show run` refuses it with `ref_unresolved` before anything
renders and no right program can pass. This redraft draws its own scene, painted only with roles a document without a
look already has (`ink` and `muted`), and asserts that the scene is presented before it reads the export.

At the base, a probe of this scene through `deep-show run` (not committed) answered `presented`, and a `png_seq` still
export of it answered `exported` on the Metal adapter, the patch white and the backdrop black; the `exr` export
answered `outcome: "blocked"` with `no_encode_tool` for the codec `exr`.

## The scene

256 × 256, an orthographic camera 8 m wide (32 px a metre) looking down −Z, a sky with no ambient light and no sun:

- `patch`, a 2 m box at the origin, role `ink`, under the material `m-glow` (base color black, emission 1, 1, 1 at
  strength 16), so its face reads 16 in scene-linear color; the test holds the central 32 × 32 pixels to it.
- `backdrop`, a 6 m box 2 m behind it, role `muted`, so depth and ID tell the patch from the backdrop and both from the
  empty frame.

## What it runs

`exr-export.test.ts`, through `deep-show run` (`cargo build --locked --bin deep-show --no-default-features --features
full`, `buildShow` from `../1635/helpers.ts`) with suite 501's scenario and `present`:

`{call: "export", doc, out: "<dir>/still.exr", range: {still: {t: "0s"}}, size: [256, 256], video: {codec: "exr"},
readback: true}` answers `outcome: "exported"`, writes exactly `out`, and `readback.layers: {color, depth, normal, id}`
names each GPU readback in the evidence store by its SHA-256 (as the first draft's README sets out: color f32 RGBA,
depth f32, normal f32 x, y, z, id u32). The file is read by the pinned OpenEXR 3.4.4 Python binding
(`../1635/tool/exr_read.py`, `readExr`), which the writer never calls:

| Layer | Holds |
| --- | --- |
| `color` | channels R, G, B in half float, each within 2⁻¹¹ relative of the readback, and 16 at the patch |
| `depth` | one channel, 32-bit float, bit for bit the readback; patch and backdrop differ |
| `normal` | X, Y, Z (or R, G, B) in half float, each within half rounding of the readback |
| `id` | one 32-bit channel (unsigned, or float holding the same values), equal to the readback; patch and backdrop differ |

The part is compressed ZIP or PIZ. Each failure names its layer, so `--planted exr_writes_tone_mapped` fails naming
`layer color` and `--planted exr_depth_half` fails naming `layer depth`.

A machine that is not a reference Mac (`onReferenceMac`) makes each test INCONCLUSIVE, and an export answering
`unsupported_platform` does too.

## How it runs

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1635-redraft-ac9 --testTimeout=7200000
```

It runs alone (`lane.json`): it builds deep-show full and renders on the Metal GPU. The base run is in
`BASE-FAILURE.txt`.
